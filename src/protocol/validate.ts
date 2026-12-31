import { GRENADE_IDS } from '../content/grenades';
import { THROWABLE_IDS } from '../content/throwables';
import { PRIMARY_IDS, weapons } from '../content/weapons';
import type { InputCmd } from '../core/types';
import { MAX_CMDS_PER_MSG, MAX_MSG_BYTES, NAME_MAX, type ClientMsg } from './messages';

const MAX_PITCH = 1.55;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const clamp = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v));

/** a gun's place in the arsenal, or one past the last: the throwables */
const isSlot = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= weapons.all().length;

function parseCmd(v: unknown): InputCmd | null {
  if (!isRecord(v)) return null;
  const { seq, moveX, moveZ, yaw, pitch, viewTimeMs, sprint, crouch, prone, fire, aim, reload, slot, item, toss, grenade, use, jump } = v;
  const numbers = [seq, moveX, moveZ, yaw, pitch, viewTimeMs];
  if (!numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  return {
    seq: seq as number,
    moveX: clamp(moveX as number, 1),
    moveZ: clamp(moveZ as number, 1),
    yaw: Math.atan2(Math.sin(yaw as number), Math.cos(yaw as number)),
    pitch: clamp(pitch as number, MAX_PITCH),
    viewTimeMs: viewTimeMs as number,
    sprint: sprint === true,
    crouch: crouch === true,
    prone: prone === true,
    fire: fire === true,
    aim: aim === true,
    reload: reload === true,
    use: use === true,
    jump: jump === true,
    slot: isSlot(slot) ? slot : 0,
    item: THROWABLE_IDS.includes(item as string) || GRENADE_IDS.includes(item as string) ? (item as string) : '',
    toss: toss === true,
    grenade: GRENADE_IDS.includes(grenade as string) ? (grenade as string) : '',
  };
}

/** Never throws. Returns null for anything that is not a well formed message. */
export function parseClientMsg(raw: string): ClientMsg | null {
  if (raw.length > MAX_MSG_BYTES) return null;
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(msg)) return null;
  if (msg.t === 'hello' && typeof msg.name === 'string') {
    return {
      t: 'hello',
      name: msg.name.trim().slice(0, NAME_MAX) || 'Player',
      primary: PRIMARY_IDS.includes(msg.primary as string) ? (msg.primary as string) : PRIMARY_IDS[0]!,
    };
  }
  if (msg.t !== 'input' || !Array.isArray(msg.cmds) || msg.cmds.length > MAX_CMDS_PER_MSG) return null;
  const cmds = msg.cmds.map(parseCmd);
  return cmds.every((c) => c !== null) ? { t: 'input', cmds } : null;
}
