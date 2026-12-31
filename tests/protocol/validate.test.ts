import { describe, expect, it } from 'vitest';
import { parseClientMsg } from '../../src/protocol/validate';
import { cmd } from '../helpers';

const input = (over: object) => JSON.stringify({ t: 'input', cmds: [{ ...cmd(), ...over }] });
const parsedCmd = (over: object) => {
  const m = parseClientMsg(input(over));
  return m?.t === 'input' ? m.cmds[0]! : null;
};

describe('parseClientMsg', () => {
  it.each([
    ['bad JSON', '{'],
    ['unknown type', '{"t":"boom"}'],
    ['null', 'null'],
    ['missing numbers', '{"t":"input","cmds":[{"seq":1}]}'],
    ['NaN', input({ yaw: 'NaN' })],
    ['infinite', '{"t":"input","cmds":[{"seq":1,"moveX":1e999}]}'],
    ['too many cmds', JSON.stringify({ t: 'input', cmds: Array(9).fill(cmd()) })],
    ['over 2 KB', JSON.stringify({ t: 'hello', name: 'x'.repeat(3000) })],
  ])('rejects %s', (_n, raw) => expect(parseClientMsg(raw)).toBeNull());

  it('clamps movement and pitch, and wraps yaw', () => {
    const c = parsedCmd({ moveX: 50, moveZ: -50, pitch: 9, yaw: 1000 })!;
    expect([c.moveX, c.moveZ, c.pitch]).toEqual([1, -1, 1.55]);
    expect(Math.abs(c.yaw)).toBeLessThanOrEqual(Math.PI);
  });
  it('accepts any weapon slot or the throwables hand, and nothing else', () => {
    const slots = [0, 1, 2, 3, 4, -1, 1.5, '2'].map((slot) => parsedCmd({ slot })!.slot);
    expect(slots).toEqual([0, 1, 2, 3, 0, 0, 0, 0]);
  });
  it('accepts only known throwables, thrown by a plain yes', () => {
    expect(['duck', 'anvil', 7].map((item) => parsedCmd({ item })!.item)).toEqual(['duck', '', '']);
    expect([true, 'true', 1].map((toss) => parsedCmd({ toss })!.toss)).toEqual([true, false, false]);
  });
  it('reads aiming as yes or no, and nothing else', () => {
    expect([true, 'yes', 1, undefined].map((aim) => parsedCmd({ aim })!.aim)).toEqual([true, false, false, false]);
  });
  it('keeps lying down, and reads a missing one as no', () => {
    expect([true, undefined].map((prone) => parsedCmd({ prone })!.prone)).toEqual([true, false]);
  });
  it('trims names and supplies a default', () => {
    expect(parseClientMsg('{"t":"hello","name":"  abcdefghijklmnopqrstu "}')).toEqual({ t: 'hello', name: 'abcdefghijklmnop', primary: 'rifle' });
    expect(parseClientMsg('{"t":"hello","name":"   "}')).toEqual({ t: 'hello', name: 'Player', primary: 'rifle' });
  });
});
