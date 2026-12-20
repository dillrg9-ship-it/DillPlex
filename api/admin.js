// /api/admin — owner only. Send the admin password in the "x-admin-password" header.
// First visit (no password yet): POST { action: 'setup', password } creates it.
// GET  → everything (status, codes, poll with results, bug reports, creator applications)
// POST → { action: 'status' | 'codes' | 'poll' | 'closePoll' | 'bug' | 'app', ... }
import { redis, K, STATES, send, body, wrap, clean, oneOf, newId, ipHash, hashPassword, checkPassword, readHash, publicData } from './_lib.js';

const BUG_STATUS = ['nuevo', 'revisando', 'arreglado'];
const APP_STATUS = ['pendiente', 'aceptado', 'rechazado'];

async function everything() {
  const [pub, bugs, apps] = await Promise.all([publicData(), readHash(K.bugs), readHash(K.apps)]);
  return { ...pub, bugs, apps };
}

export default wrap(async (req, res) => {
  const db = redis();
  const failKey = `dp:rl:adminfail:${ipHash(req)}`;
  if (Number((await db.get(failKey)) || 0) >= 20) return send(res, 429, { error: 'rate' });

  const envPw = process.env.ADMIN_PASSWORD || '';
  const stored = envPw.length >= 8 ? null : await db.get(K.adminHash);
  if (envPw.length < 8 && !stored) {
    // No password yet: the first visit to /admin creates it.
    const b = req.method === 'POST' ? body(req) : {};
    if (b.action !== 'setup') return send(res, 403, { error: 'setup' });
    const pw = String(b.password || '');
    if (pw.length < 8 || pw.length > 200) {
      return send(res, 400, { error: 'invalid', message: 'La contraseña debe tener 8 caracteres o más.' });
    }
    const ok = await db.set(K.adminHash, hashPassword(pw), { nx: true });
    if (!ok) return send(res, 409, { error: 'taken' });
    return send(res, 200, await everything());
  }

  if (!checkPassword(req.headers['x-admin-password'], envPw, stored)) {
    const n = await db.incr(failKey);
    if (n === 1) await db.expire(failKey, 900);
    return send(res, 401, { error: 'unauthorized' });
  }

  if (req.method === 'GET') return send(res, 200, await everything());
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });

  const b = body(req);
  switch (b.action) {
    case 'status': {
      const s = b.status || {};
      const state = oneOf(s.state, STATES);
      if (!state) return send(res, 400, { error: 'invalid', message: 'Estado no válido.' });
      await db.set(K.status, {
        state,
        version: clean(s.version, 20),
        next: clean(s.next, 80),
        message: clean(s.message, 300),
        updatedAt: Date.now(),
      });
      break;
    }
    case 'codes': {
      if (!Array.isArray(b.codes) || b.codes.length > 50) return send(res, 400, { error: 'invalid', message: 'Máximo 50 códigos.' });
      const codes = b.codes
        .map(c => ({ code: clean(c && c.code, 40), reward: clean(c && c.reward, 80), active: !!(c && c.active) }))
        .filter(c => c.code);
      await db.set(K.codes, codes);
      break;
    }
    case 'poll': {
      const question = clean(b.question, 160);
      const options = (Array.isArray(b.options) ? b.options : []).map(o => clean(o, 60)).filter(Boolean);
      if (!question || options.length < 2 || options.length > 6) {
        return send(res, 400, { error: 'invalid', message: 'Escribe una pregunta y de 2 a 6 respuestas.' });
      }
      const old = await db.get(K.poll);
      await db.set(K.poll, { id: newId(), question, options, createdAt: Date.now() });
      if (old && old.id) await db.del(`dp:poll:${old.id}:counts`, `dp:poll:${old.id}:voters`, `dp:poll:${old.id}:ip`);
      break;
    }
    case 'closePoll': {
      const old = await db.get(K.poll);
      await db.del(K.poll);
      if (old && old.id) await db.del(`dp:poll:${old.id}:counts`, `dp:poll:${old.id}:voters`, `dp:poll:${old.id}:ip`);
      break;
    }
    case 'bug':
    case 'app': {
      const key = b.action === 'bug' ? K.bugs : K.apps;
      const id = clean(b.id, 40);
      if (!id) return send(res, 400, { error: 'invalid' });
      if (b.delete) {
        await db.hdel(key, id);
        break;
      }
      const status = oneOf(b.status, b.action === 'bug' ? BUG_STATUS : APP_STATUS);
      let item = await db.hget(key, id);
      if (typeof item === 'string') item = JSON.parse(item);
      if (!item || !status) return send(res, 400, { error: 'invalid' });
      await db.hset(key, { [id]: JSON.stringify({ ...item, status }) });
      break;
    }
    default:
      return send(res, 400, { error: 'action' });
  }
  send(res, 200, await everything());
});
