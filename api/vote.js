// POST /api/vote — { pollId, option, voter }. One vote per browser, at most 5 per network per poll.
import { redis, K, send, body, wrap, limited, ipHash, pollWithCounts } from './_lib.js';

export default wrap(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const b = body(req);
  const voter = String(b.voter || '');
  const option = Number(b.option);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(voter)) return send(res, 400, { error: 'voter' });

  const db = redis();
  const poll = await db.get(K.poll);
  if (!poll || poll.id !== b.pollId) return send(res, 409, { error: 'poll_changed' });
  if (!Number.isInteger(option) || option < 0 || option >= poll.options.length) return send(res, 400, { error: 'option' });
  if (await limited('vote', req, 60, 3600)) return send(res, 429, { error: 'rate' });

  const votersKey = `dp:poll:${poll.id}:voters`;
  const previous = await db.hget(votersKey, voter);
  if (previous !== null && previous !== undefined) {
    return send(res, 200, { already: true, mine: Number(previous), poll: await pollWithCounts() });
  }

  const ipKey = `dp:poll:${poll.id}:ip`;
  const fromIp = Number((await db.hget(ipKey, ipHash(req))) || 0);
  if (fromIp >= 5) return send(res, 429, { error: 'rate' });

  const isNew = await db.hsetnx(votersKey, voter, option);
  if (!isNew) {
    return send(res, 200, { already: true, mine: Number(await db.hget(votersKey, voter)), poll: await pollWithCounts() });
  }
  await db.hincrby(ipKey, ipHash(req), 1);
  await db.hincrby(`dp:poll:${poll.id}:counts`, String(option), 1);
  send(res, 200, { ok: true, mine: option, poll: await pollWithCounts() });
});
