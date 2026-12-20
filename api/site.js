// GET /api/site — public data: game status, codes and the current poll with its results.
import { send, wrap, publicData } from './_lib.js';

export default wrap(async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'method' });
  send(res, 200, await publicData());
});
