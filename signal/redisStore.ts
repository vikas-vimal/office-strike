import { createClient } from 'redis';
import { HOST_GRACE_S, HOST_TTL_S, LIMIT_WINDOW_S, MAX_PEERS, PEER_TTL_S, type RoomStore, UNUSED_ROOM_S } from './store.js';

/** `space` goes before every key and channel name, so that a preview never sees the live site's rooms */
export async function redisStore(url: string, now: () => number = Date.now, space = ''): Promise<RoomStore & { quit(): Promise<void> }> {
  const key = (code: string, part: 'token' | 'host' | 'peers') => `${space}room:${code}:${part}`;
  const db = createClient({ url });
  // a subscribed connection cannot run other commands
  const sub = db.duplicate();
  for (const client of [db, sub]) client.on('error', (e: Error) => process.stderr.write(`redis: ${e.message}\n`));
  await Promise.all([db.connect(), sub.connect()]);

  const expireRoom = async (code: string, seconds: number) => {
    await db.multi().expire(key(code, 'token'), seconds).expire(key(code, 'peers'), seconds).exec();
  };

  return {
    claim: async (code, token) =>
      (await db.set(key(code, 'token'), token, { condition: 'NX', expiration: { type: 'EX', value: UNUSED_ROOM_S } })) !== null,
    token: (code) => db.get(key(code, 'token')),
    async takeHost(code, owner) {
      await db.set(key(code, 'host'), owner, { expiration: { type: 'EX', value: HOST_TTL_S } });
      await expireRoom(code, HOST_TTL_S);
    },
    hasHost: async (code) => (await db.exists(key(code, 'host'))) === 1,
    async keepAlive(code) {
      await db.expire(key(code, 'host'), HOST_TTL_S);
      await expireRoom(code, HOST_TTL_S);
    },
    async releaseHost(code, owner) {
      // compare and delete in one step, so an old socket cannot remove the new host
      const released = await db.eval("if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0", {
        keys: [key(code, 'host')],
        arguments: [owner],
      });
      if (released === 1) await expireRoom(code, HOST_GRACE_S);
    },
    async addPeer(code, id) {
      const peers = key(code, 'peers');
      // a sorted set by join time, so entries whose cleanup never ran can be dropped
      await db
        .multi()
        .zRemRangeByScore(peers, 0, now() - PEER_TTL_S * 1000)
        .zAdd(peers, { score: now(), value: id })
        .expire(peers, HOST_TTL_S)
        .exec();
      if ((await db.zCard(peers)) <= MAX_PEERS) return 'ok';
      await db.zRem(peers, id);
      return 'full';
    },
    removePeer: async (code, id) => void (await db.zRem(key(code, 'peers'), id)),
    publish: async (channel, text) => void (await db.publish(space + channel, text)),
    async subscribe(channel, listener) {
      await sub.subscribe(space + channel, listener);
      return () => sub.unsubscribe(space + channel, listener);
    },
    async take(name, limit) {
      const counter = `${space}limit:${name}`;
      const count = await db.incr(counter);
      if (count === 1) await db.expire(counter, LIMIT_WINDOW_S);
      if (count <= limit) return true;
      await db.decr(counter);
      return false;
    },
    giveBack: async (name) => void (await db.decr(`${space}limit:${name}`)),
    quit: async () => void (await Promise.all([db.quit(), sub.quit()])),
  };
}
