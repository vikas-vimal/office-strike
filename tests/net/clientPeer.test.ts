import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connectToHost, JoinError } from '../../src/net/clientPeer';
import type { ServerSignal, Signaling } from '../../src/net/signaling';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  let deliver: (m: ServerSignal) => void = () => {};
  const signaling: Signaling = { send: vi.fn(), onMessage: (fn) => { deliver = fn; }, close: vi.fn() };
  const configs: RTCConfiguration[] = [];
  const createPeer = (config: RTCConfiguration) => {
    configs.push(config);
    return { close: vi.fn() } as unknown as RTCPeerConnection;
  };
  const result = connectToHost({ timeoutMs: 10_000, createPeer, signaling }).catch((e: JoinError) => e);
  return { deliver: (m: ServerSignal) => deliver(m), configs, result, signaling };
}

it('reports another network after 10 s, using no relay servers', async () => {
  const s = setup();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await s.result).toMatchObject({ code: 'other_network', message: 'Could not reach the host. Use the same Wi-Fi, and allow local network access if asked.' });
  expect(s.configs[0]).toEqual({ iceServers: [] });
  expect(s.signaling.close).toHaveBeenCalled();
});
it.each([
  ['not_found', 'No room with that code.'],
  ['full', 'This room is full.'],
  ['closed', 'The host closed this room.'],
  ['busy', 'Too many tries. Wait one minute.'],
  ['unreachable', 'Could not reach the game service. Please try again.'],
] as const)('maps %s to its message', async (reason, message) => {
  const s = setup();
  s.deliver({ t: 'error', reason });
  expect(await s.result).toMatchObject({ code: reason, message });
});

const address = (ip: string) => `candidate:1 1 udp 1 ${ip} 5000 typ host`;
/** a join in which the host's offer arrives and is answered, but the link never comes up */
async function unreached(own: string[], host: string[], iceConnectionState: RTCIceConnectionState) {
  let deliver: (m: ServerSignal) => void = () => {};
  const signaling: Signaling = { send: vi.fn(), onMessage: (fn) => { deliver = fn; }, close: vi.fn() };
  const peer = {
    iceConnectionState, close: vi.fn(), onicecandidate: null as ((e: { candidate: unknown }) => void) | null,
    setRemoteDescription: async () => {}, createAnswer: async () => ({}), setLocalDescription: async () => {}, addIceCandidate: async () => {},
    localDescription: { toJSON: () => ({ type: 'answer', sdp: '' }) },
  };
  const result = connectToHost({ timeoutMs: 10_000, createPeer: () => peer as unknown as RTCPeerConnection, signaling }).catch((e: JoinError) => e);
  deliver({ t: 'signal', from: 'host', data: { sdp: { type: 'offer', sdp: '' } } });
  for (const ip of host) deliver({ t: 'signal', from: 'host', data: { candidate: { candidate: address(ip) } } });
  for (const ip of own) peer.onicecandidate!({ candidate: { candidate: address(ip), toJSON: () => ({}) } });
  await vi.advanceTimersByTimeAsync(10_000);
  return result;
}

it('says this browser is hiding its address when it gave the host none on the local network', async () => {
  expect(await unreached([], ['192.168.1.9'], 'new')).toMatchObject({ code: 'hidden_address' });
});
it('says the host is hiding its address when the host gave none', async () => {
  expect(await unreached(['192.168.1.20'], [], 'new')).toMatchObject({ code: 'host_hidden' });
});
it('says the host was not found when no check ever left, and keeps the plain message once checks were tried', async () => {
  expect(await unreached(['192.168.1.20'], ['192.168.1.9'], 'new')).toMatchObject({ code: 'host_not_found' });
  expect(await unreached(['192.168.1.20'], ['192.168.1.9'], 'failed')).toMatchObject({ code: 'other_network' });
});
