import { describe, expect, it } from 'vitest';
import {
  buildPatch,
  createEmptyPatch,
  decodeEffect,
  editSlotBits,
  encodeEffect,
  getEditSlot,
  getName,
  getTempo,
  getVolume,
  isEmptyPatch,
  parsePatch,
  PatchFormatError,
  serializePatch,
  setName,
  setTempo,
  setVolume,
  EDTB_PARAM_WIDTHS,
  activeEffects,
} from '../../src/patch/ptcf';
import { toHex } from '../../src/midi/sysex';
import { allFixtures, fixture, fixtureIndex } from '../helpers/fixtures';

const ptcfLength = (d: Uint8Array) => d[4] | (d[5] << 8);

describe('PTCF parse → build', () => {
  const all = allFixtures();

  it('has all 101 captured fixtures (100 slots + current patch)', () => {
    expect(all).toHaveLength(101);
  });

  it.each(all.map((f) => [f.name, f.data]))('round-trips %s byte for byte', (_, data) => {
    const d = data as Uint8Array;
    const p = parsePatch(d);
    // The PTCF chunk is rebuilt from the parsed fields …
    expect(toHex(buildPatch(p))).toBe(toHex(d.subarray(0, ptcfLength(d))));
    // … and the full 848-byte buffer is reproduced, including stale bytes after it.
    expect(toHex(serializePatch(p, 848))).toBe(toHex(d));
  });

  it('reads names, tempo, volume and edit slot', () => {
    const p = parsePatch(fixture('slots/001.bin'));
    expect(getName(p)).toBe('C-D-R+');
    expect(getTempo(p)).toBe(120);
    expect(getVolume(p)).toBe(100);
    expect(getEditSlot(p)).toBe(1);
    expect(p.effects.map((e) => e.id.toString(16))).toEqual(['7000f00', '6000061', '800007a', '9000081']);
  });

  it('matches the names the pedal reports for every slot', () => {
    fixtureIndex.slots.forEach((s) => expect(getName(parsePatch(fixture(s.file)))).toBe(s.name));
  });

  it('stores edit-slot bits consistent with the edit slot in every fixture', () => {
    for (const { data } of all) {
      const p = parsePatch(data);
      expect(p.prm2[11] | (p.prm2[12] << 8)).toBe(editSlotBits(getEditSlot(p), p.effects.length));
    }
  });

  it('rejects data that is not PTCF', () => {
    expect(() => parsePatch(new Uint8Array(848))).toThrow(PatchFormatError);
    const bad = fixture('slots/001.bin').slice();
    bad[12] = 9; // 9 effects
    expect(() => parsePatch(bad)).toThrow(PatchFormatError);
  });
});

describe('EDTB effect entries', () => {
  it('round-trips random entries', () => {
    for (let n = 0; n < 200; n++) {
      const e = {
        enabled: Math.random() < 0.5,
        id: Math.floor(Math.random() * 2 ** 29),
        params: EDTB_PARAM_WIDTHS.map((w) => Math.floor(Math.random() * 2 ** w)),
        tail: Math.floor(Math.random() * 8),
      };
      expect(decodeEffect(encodeEffect(e))).toEqual(e);
    }
  });

  it('truncates values wider than their slot like the pedal does', () => {
    const e = decodeEffect(encodeEffect({ enabled: true, id: 1, params: [4096 + 5], tail: 0 }));
    expect(e.params[0]).toBe(5);
  });
});

describe('patch fields', () => {
  it('renames, updating NAME and the 10-char short name', () => {
    const p = parsePatch(fixture('slots/001.bin'));
    setName(p, 'My Ambient Wash ünïcode that is way too long');
    expect(getName(p)).toBe('My Ambient Wash ?n?code that');
    expect(getName(p).length).toBeLessThanOrEqual(28);
    expect(p.shortName).toBe('My Ambient');
    expect(getName(parsePatch(buildPatch(p)))).toBe(getName(p));
  });

  it('sets tempo and volume without disturbing neighbouring bits', () => {
    const p = parsePatch(fixture('slots/020.bin'));
    const routingBefore = p.prm2[p.prm2.length - 1] & 0xf0;
    const editBefore = getEditSlot(p);
    setTempo(p, 187);
    setVolume(p, 77);
    const q = parsePatch(buildPatch(p));
    expect(getTempo(q)).toBe(187);
    expect(getVolume(q)).toBe(77);
    expect(getEditSlot(q)).toBe(editBefore);
    expect(q.prm2[q.prm2.length - 1] & 0xf0).toBe(routingBefore);
  });

  it('creates an empty patch identical to the pedal’s own empty memory', () => {
    const pedalEmpty = fixture('slots/081.bin');
    const ours = buildPatch(createEmptyPatch('Empty'));
    expect(toHex(ours)).toBe(toHex(pedalEmpty.subarray(0, ptcfLength(pedalEmpty))));
    expect(isEmptyPatch(parsePatch(pedalEmpty))).toBe(true);
    expect(activeEffects(parsePatch(pedalEmpty))).toHaveLength(0);
  });
});
