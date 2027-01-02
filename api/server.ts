/** Vercel Function for /api/rooms (see vercel.json). Needs REDIS_URL. */
import { createSignalServer } from '../signal/http.js';
import { redisStore } from '../signal/redisStore.js';
import { createService } from '../signal/service.js';

async function start() {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error('REDIS_URL is not set');
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
  // a preview may be given the live site's Redis: its rooms must stay its own
  const space = process.env.VERCEL_ENV === 'preview' ? 'preview:' : '';
  return createService(await redisStore(url, Date.now, space), () => crypto.randomUUID(), random);
}

let service: ReturnType<typeof start> | undefined;

export default createSignalServer(() =>
  (service ??= start().catch((e) => {
    service = undefined;
    throw e;
  })),
);
