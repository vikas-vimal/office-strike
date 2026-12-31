import { isLocalCandidate, localSdp } from './lan';
import type { SignalData, Signaling } from './signaling';

export const PEER_CONFIG: RTCConfiguration = { iceServers: [] };
export const FAST = 'fast'; // inputs and snapshots: may lose packets
export const SAFE = 'safe'; // everything else

/** `sent` hears each local address that goes to the other side */
export function sendCandidates(peer: RTCPeerConnection, to: string, signaling: Signaling, sent?: () => void): void {
  peer.onicecandidate = ({ candidate }) => {
    if (candidate && isLocalCandidate(candidate.candidate)) {
      signaling.send({ t: 'signal', to, data: { candidate: candidate.toJSON() } });
      sent?.();
    }
  };
}

/** Applies offers, answers and candidates in order. Returns an answer when given an offer. */
export async function applySignal(peer: RTCPeerConnection, to: string, data: SignalData, signaling: Signaling): Promise<void> {
  if ('candidate' in data) {
    if (isLocalCandidate(data.candidate.candidate ?? '')) await peer.addIceCandidate(data.candidate);
    return;
  }
  await peer.setRemoteDescription({ type: data.sdp.type, sdp: localSdp(data.sdp.sdp ?? '') });
  if (data.sdp.type !== 'offer') return;
  await peer.setLocalDescription(await peer.createAnswer());
  signaling.send({ t: 'signal', to, data: { sdp: peer.localDescription!.toJSON() } });
}

/** Runs tasks one after another, so candidates never overtake the description. */
export function createQueue() {
  let tail = Promise.resolve();
  return (task: () => Promise<void>): void => {
    tail = tail.then(task).catch((error) => console.warn('connection step failed', error));
  };
}
