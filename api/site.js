// GET /api/site — public data: game status, codes and the current poll with its results.
import { send, wrap, publicData } from './_lib.js';

export default wrap(async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'method' });
  // Vercel's CDN keeps this for 15 s, so busy days don't use up the free database quota.
  send(res, 200, await publicData(), 'public, max-age=0, s-maxage=15, stale-while-revalidate=60');
});
