import { expect, it, vi } from 'vitest';
import { createHostNetwork } from '../../src/net/hostPeer';
import { unpack } from '../../src/net/codec';
import type { ServerSignal, Signaling } from '../../src/net/signaling';

function setup() {
  let deliver: (m: ServerSignal) => void = () => {};
  const signaling: Signaling = { send: vi.fn(), onMessage: (fn) => { deliver = fn; }, close: vi.fn() };
  const sent: Record<'fast' | 'safe', (string | ArrayBuffer)[]> = { fast: [], safe: [] };
  const channel = (label: 'fast' | 'safe') => ({ readyState: 'open', send: (d: string | ArrayBuffer) => sent[label].push(d) });
  const createPeer = () => ({ createDataChannel: channel, createOffer: () => new Promise(() => {}), close: vi.fn() }) as unknown as RTCPeerConnection;
  const net = createHostNetwork({ signaling, createPeer, onMessage: vi.fn(), onLeave: vi.fn() });
  deliver({ t: 'peer', peerId: 'g' });
  return { net, sent };
}

it('sends snapshots compressed on the fast channel and the rest as text', async () => {
  const s = setup();
  s.net.send('all', { t: 'snap', snap: { timeMs: 1, remainingSec: 1, players: [], grenades: [], thrown: [], bags: [], smokes: [] } });
  s.net.send('g', { t: 'full' });
  await vi.waitFor(() => expect(s.sent.fast).toHaveLength(1));
  expect(s.sent.safe).toEqual(['{"t":"full"}']);
  expect(typeof s.sent.fast[0]).not.toBe('string');
  expect((await unpack(s.sent.fast[0]!)).t).toBe('snap');
});
