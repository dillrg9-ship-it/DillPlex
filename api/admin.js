// /api/admin — owner only. Send the admin password in the "x-admin-password" header.
// First visit (no password yet): POST { action: 'setup', password } creates it.
// GET  → everything (status, codes, poll with results, bug reports, creator applications)
// POST → { action: 'status' | 'update' | 'codes' | 'poll' | 'closePoll' | 'peek' | 'delPeek' | 'bug' | 'app', ... }
import { redis, K, STATES, send, body, wrap, clean, oneOf, newId, ipHash, hashPassword, checkPassword, readHash, publicData } from './_lib.js';

const BUG_STATUS = ['nuevo', 'revisando', 'arreglado'];
const APP_STATUS = ['pendiente', 'aceptado', 'rechazado'];
const IMAGE_TYPES = ['image/webp', 'image/jpeg', 'image/png', 'image/gif'];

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
    case 'update': {
      // Countdown to the next update. Only shown on the site when `on` is true.
      const u = b.update || {};
      const on = !!u.on;
      const at = Number(u.at) || null;
      const now = Date.now();
      if (on && (!at || at < now - 86400e3 || at > now + 3 * 365 * 86400e3)) {
        return send(res, 400, { error: 'invalid', message: 'Elige una fecha y hora válidas.' });
      }
      await db.set(K.update, { on, at, title: clean(u.title, 80) });
      break;
    }
    case 'peek': {
      // Sneak peek post: a title, text and/or one image (sent as base64, already shrunk by the admin page).
      const title = clean(b.title, 80);
      const text = clean(b.text, 1000);
      const img = b.image;
      if (!title && !text && !img) return send(res, 400, { error: 'invalid', message: 'Escribe algo o elige una imagen.' });
      if ((await db.hlen(K.peeks)) >= 40) return send(res, 400, { error: 'invalid', message: 'Máximo 40 adelantos. Borra alguno viejo.' });
      const peek = { id: newId(), title, text, img: null, w: 0, h: 0, createdAt: Date.now() };
      if (img) {
        const type = String(img.type || '');
        const data = String(img.data || '');
        if (!IMAGE_TYPES.includes(type) || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
          return send(res, 400, { error: 'invalid', message: 'Ese tipo de imagen no sirve. Usa PNG, JPG, WEBP o GIF.' });
        }
        if (Buffer.byteLength(data, 'base64') > 2.2e6) return send(res, 400, { error: 'invalid', message: 'La imagen es muy grande.' });
        peek.img = newId();
        peek.w = Math.min(10000, Math.max(0, Math.round(Number(img.w) || 0)));
        peek.h = Math.min(10000, Math.max(0, Math.round(Number(img.h) || 0)));
        await db.set(`dp:img:${peek.img}`, { type, data });
      }
      await db.hset(K.peeks, { [peek.id]: JSON.stringify(peek) });
      break;
    }
    case 'delPeek': {
      const id = clean(b.id, 40);
      let peek = await db.hget(K.peeks, id);
      if (typeof peek === 'string') peek = JSON.parse(peek);
      await db.hdel(K.peeks, id);
      if (peek && peek.img) await db.del(`dp:img:${peek.img}`);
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
