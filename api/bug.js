// POST /api/bug — saves a bug report for the admin panel.
import { redis, K, send, body, wrap, clean, oneOf, newId, limited } from './_lib.js';

const DEVICES = ['PC', 'Celular', 'Tablet', 'Consola', 'Otro'];
const KINDS = ['El juego se cierra', 'Error visual', 'Problema con un código', 'Perdí progreso', 'Lag o rendimiento', 'Otro'];
const SEVERITY = ['Baja', 'Media', 'Alta'];

export default wrap(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const b = body(req);
  if (b.website) return send(res, 201, { ok: true }); // spam trap

  const report = {
    id: newId(),
    user: clean(b.user, 40),
    device: oneOf(b.device, DEVICES),
    kind: oneOf(b.kind, KINDS),
    severity: oneOf(b.severity, SEVERITY),
    desc: clean(b.desc, 2000),
    steps: clean(b.steps, 2000),
    status: 'nuevo',
    createdAt: Date.now(),
  };
  if (!report.user || !report.device || !report.kind || !report.severity) {
    return send(res, 400, { error: 'invalid', message: 'Completa tu usuario, dispositivo, tipo y gravedad.' });
  }
  if (report.desc.length < 10) return send(res, 400, { error: 'invalid', message: 'Cuéntanos un poco más sobre lo que pasó.' });

  const db = redis();
  if (await limited('bug', req, 5, 3600)) return send(res, 429, { error: 'rate' });
  if ((await db.hlen(K.bugs)) >= 3000) return send(res, 503, { error: 'full', message: 'La lista de reportes está llena. Intenta más tarde.' });
  await db.hset(K.bugs, { [report.id]: JSON.stringify(report) });
  send(res, 201, { ok: true });
});
