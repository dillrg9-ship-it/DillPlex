// POST /api/apply — saves a TikTok / YouTube creator application for the admin panel.
import { redis, K, send, body, wrap, clean, oneOf, newId, limited } from './_lib.js';

const PLATFORMS = ['TikTok', 'YouTube', 'Ambas'];
const FOLLOWERS = ['Menos de 1 mil', '1 mil a 10 mil', '10 mil a 100 mil', 'Más de 100 mil'];

export default wrap(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const b = body(req);
  if (b.website) return send(res, 201, { ok: true }); // spam trap

  const app = {
    id: newId(),
    name: clean(b.name, 60),
    user: clean(b.user, 40),
    platform: oneOf(b.platform, PLATFORMS),
    link: clean(b.link, 200),
    followers: oneOf(b.followers, FOLLOWERS),
    contact: clean(b.contact, 100),
    why: clean(b.why, 1500),
    status: 'pendiente',
    createdAt: Date.now(),
  };
  if (!app.name || !app.user || !app.platform || !app.followers || !app.contact) {
    return send(res, 400, { error: 'invalid', message: 'Completa todos los campos.' });
  }
  if (!/^https:\/\/[^\s]+\.[^\s]+$/i.test(app.link)) {
    return send(res, 400, { error: 'invalid', message: 'El link del canal debe empezar con https://' });
  }
  if (app.why.length < 10) return send(res, 400, { error: 'invalid', message: 'Cuéntanos un poco más sobre por qué quieres ser creador.' });
  if (b.age !== 'si') return send(res, 400, { error: 'invalid', message: 'Debes tener 13 años o más para aplicar.' });

  const db = redis();
  if (await limited('apply', req, 3, 3600)) return send(res, 429, { error: 'rate' });
  if ((await db.hlen(K.apps)) >= 3000) return send(res, 503, { error: 'full', message: 'Las aplicaciones están llenas. Intenta más tarde.' });
  await db.hset(K.apps, { [app.id]: JSON.stringify(app) });
  send(res, 201, { ok: true });
});
