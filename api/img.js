// GET /api/img?id=… — serves a sneak peek image. Vercel's CDN caches it, so the database is read once per image.
import { redis, send, wrap } from './_lib.js';

export default wrap(async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'method' });
  const id = new URL(req.url, 'http://x').searchParams.get('id') || '';
  if (!/^[a-z0-9]{8,40}$/.test(id)) return send(res, 400, { error: 'id' });
  const img = await redis().get(`dp:img:${id}`);
  if (!img || !img.data) return send(res, 404, { error: 'not_found' });
  const buf = Buffer.from(img.data, 'base64');
  res.statusCode = 200;
  res.setHeader('Content-Type', img.type);
  res.setHeader('Content-Length', buf.length);
  res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(buf);
});
