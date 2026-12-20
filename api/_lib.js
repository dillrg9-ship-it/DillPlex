// Shared helpers for the Dillplex API. Files that start with "_" are not deployed as routes.
import { Redis } from '@upstash/redis';
import crypto from 'node:crypto';

let client;
export function redis() {
  if (!client) {
    // Vercel's Upstash integration sets KV_REST_API_*; a direct Upstash setup uses UPSTASH_REDIS_REST_*.
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error('NO_DB');
    client = new Redis({ url, token });
  }
  return client;
}

export const K = {
  status: 'dp:status',
  codes: 'dp:codes',
  poll: 'dp:poll',
  bugs: 'dp:bugs',
  apps: 'dp:apps',
  adminHash: 'dp:adminhash',
  update: 'dp:update',
  peeks: 'dp:peeks',
};

export const STATES = ['online', 'mantenimiento', 'actualizando', 'caido', 'nodisponible'];

export function send(res, code, obj, cache = 'no-store') {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.end(JSON.stringify(obj));
}

export function body(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  return b && typeof b === 'object' && !Array.isArray(b) ? b : {};
}

// Trim, strip control characters and cap the length of a text field.
export function clean(v, max) {
  return String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

export function oneOf(v, list) {
  const s = clean(v, 60);
  return list.includes(s) ? s : null;
}

export function newId() {
  return Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
}

// Visitors' IP addresses are never stored, only a salted hash used for rate limits.
export function ipHash(req) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
  return crypto.createHash('sha256').update(ip + '|' + (process.env.ADMIN_PASSWORD || 'dillplex')).digest('hex').slice(0, 24);
}

// Returns true when this IP went over `max` requests of this kind in the last `secs` seconds.
export async function limited(kind, req, max, secs) {
  const key = `dp:rl:${kind}:${ipHash(req)}`;
  const n = await redis().incr(key);
  if (n === 1) await redis().expire(key, secs);
  return n > max;
}

// Admin password: either the ADMIN_PASSWORD env var (if set, it always wins),
// or a password the owner creates on the first visit to /admin (stored only as a scrypt hash).
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
}

export function checkPassword(got, envPw, stored) {
  got = String(got || '');
  if (envPw && envPw.length >= 8) {
    const a = crypto.createHash('sha256').update(got).digest();
    const b = crypto.createHash('sha256').update(envPw).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (typeof stored === 'string' && stored.includes(':')) {
    const [salt, hex] = stored.split(':');
    const want = Buffer.from(hex, 'hex');
    const have = crypto.scryptSync(got, salt, 32);
    return want.length === have.length && crypto.timingSafeEqual(want, have);
  }
  return false;
}

const parse = v => (typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch { return null; } })() : v);

export async function readHash(key) {
  const h = (await redis().hgetall(key)) || {};
  return Object.values(h).map(parse).filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
}

export async function pollWithCounts() {
  const db = redis();
  const poll = parse(await db.get(K.poll));
  if (!poll) return null;
  const h = (await db.hgetall(`dp:poll:${poll.id}:counts`)) || {};
  const counts = poll.options.map((_, i) => Number(h[i] || 0));
  return { ...poll, counts, total: counts.reduce((a, b) => a + b, 0) };
}

export async function publicData() {
  const db = redis();
  const [status, codes, poll, update, peeks] = await Promise.all([
    db.get(K.status), db.get(K.codes), pollWithCounts(), db.get(K.update), readHash(K.peeks),
  ]);
  return { status: parse(status) || null, codes: parse(codes) || [], poll, update: parse(update) || null, peeks };
}

export function wrap(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      if (e && e.message === 'NO_DB') return send(res, 503, { error: 'no_db' });
      console.error(e);
      send(res, 500, { error: 'server' });
    }
  };
}
