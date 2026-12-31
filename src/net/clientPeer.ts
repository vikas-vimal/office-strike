import type { ClientMsg, HostMsg } from '../protocol/messages';
import { unpack } from './codec';
import { isLocalCandidate } from './lan';
import { applySignal, createQueue, FAST, PEER_CONFIG, SAFE, sendCandidates } from './peer';
import type { ErrorReason, Signaling } from './signaling';

/** the last four are a host that never linked up: `other_network` when nothing more is known */
export type JoinCode = ErrorReason | 'other_network' | 'hidden_address' | 'host_hidden' | 'host_not_found';
const TEXT: Record<JoinCode, string> = {
  not_found: 'No room with that code.',
  full: 'This room is full.',
  closed: 'The host closed this room.',
  busy: 'Too many tries. Wait one minute.',
  unreachable: 'Could not reach the game service. Please try again.',
  other_network: 'Could not reach the host. Use the same Wi-Fi, and allow local network access if asked.',
  hidden_address: 'This browser is not sharing this device\'s local address, so the host cannot reach it. In Brave: Settings > Privacy and security > WebRTC IP handling policy > Default. Turn off any VPN, then try again.',
  host_hidden: 'The host\'s browser is not sharing its local address, so nobody can join. Ask the host to set, in Brave, Settings > Privacy and security > WebRTC IP handling policy to Default, turn off any VPN, and make the room again.',
  host_not_found: 'This browser could not find the host on your network. Let it use the local network (Mac: System Settings > Privacy & Security > Local Network. Windows: allow it through the firewall on private networks), turn off any VPN, then try again.',
};
export class JoinError extends Error {
  constructor(readonly code: JoinCode) {
    super(TEXT[code]);
  }
}

export interface Link {
  send(msg: ClientMsg): void;
  onMessage(fn: (msg: HostMsg) => void): void;
  onClose(fn: () => void): void;
  close(): void;
}

export interface ConnectOptions {
  timeoutMs: number;
  createPeer: (config: RTCConfiguration) => RTCPeerConnection;
  signaling: Signaling;
}

export function connectToHost({ timeoutMs, createPeer, signaling }: ConnectOptions): Promise<Link> {
  return new Promise((resolve, reject) => {
    const peer = createPeer(PEER_CONFIG);
    const enqueue = createQueue();
    const channels = new Map<string, RTCDataChannel>();
    let onMessage: (msg: HostMsg) => void = () => {};
    let onClose: () => void = () => {};
    let connected = false;
    // what is known when the link never comes up, so the player is told what to change
    let offered = false; // the host's offer has arrived
    let ownAddresses = 0; // local addresses this browser has given the host
    let hostAddresses = 0; // and those the host has given
    const whyUnreached = (): JoinCode => {
      if (!offered) return 'other_network';
      if (ownAddresses === 0) return 'hidden_address';
      if (hostAddresses === 0) return 'host_hidden';
      // the host's address is a name only the local network can resolve: unresolved, no check is ever sent
      return peer.iceConnectionState === 'new' ? 'host_not_found' : 'other_network';
    };

    const fail = (code: JoinCode) => {
      clearTimeout(timer);
      signaling.close();
      peer.close();
      reject(new JoinError(code));
    };
    const timer = setTimeout(() => fail(whyUnreached()), timeoutMs);

    const link: Link = {
      send(msg) {
        const channel = channels.get(msg.t === 'input' ? FAST : SAFE);
        if (channel?.readyState === 'open') channel.send(JSON.stringify(msg));
      },
      onMessage: (fn) => { onMessage = fn; },
      onClose: (fn) => { onClose = fn; },
      close() {
        signaling.close();
        peer.close();
      },
    };

    peer.ondatachannel = ({ channel }) => {
      channels.set(channel.label, channel);
      channel.binaryType = 'arraybuffer';
      // text is read at once, so messages on the ordered channel stay in order
      channel.onmessage = ({ data }) => {
        if (typeof data === 'string') onMessage(JSON.parse(data) as HostMsg);
        else void unpack(data as ArrayBuffer).then((msg) => onMessage(msg), (error: unknown) => console.warn('unreadable snapshot', error));
      };
      channel.onclose = () => onClose();
      channel.onopen = () => {
        const open = [FAST, SAFE].every((label) => channels.get(label)?.readyState === 'open');
        if (!open || connected) return;
        connected = true;
        clearTimeout(timer);
        resolve(link);
      };
    };

    signaling.onMessage((msg) => {
      if (msg.t === 'error') {
        if (!connected) fail(msg.reason); // once connected, only the peer link matters
      } else if (msg.t === 'signal') {
        if ('sdp' in msg.data) {
          if (msg.data.sdp.type === 'offer') offered = true;
          hostAddresses += (msg.data.sdp.sdp ?? '').split('\r\n').filter((line) => line.startsWith('a=candidate:') && isLocalCandidate(line.slice(2))).length;
        } else if (isLocalCandidate(msg.data.candidate.candidate ?? '')) hostAddresses++;
        sendCandidates(peer, msg.from, signaling, () => { ownAddresses++; });
        enqueue(() => applySignal(peer, msg.from, msg.data, signaling));
      }
    });
  });
}
