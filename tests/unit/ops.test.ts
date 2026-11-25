import { describe, expect, it } from 'vitest';
import { MS70CDRP } from '../../src/devices/ms70cdrp/profile';
import {
  addEffect,
  canAddEffect,
  moveEffect,
  PatchOpError,
  removeEffect,
  rename,
  replaceEffect,
  setEnabled,
  setParam,
  withTempo,
} from '../../src/patch/ops';
import {
  BPM_EFFECT_ID,
  buildPatch,
  createEmptyPatch,
  editSlotBits,
  getEditSlot,
  getInvalidSlotBits,
  getName,
  getTempo,
  isEmptyPatch,
  parsePatch,
  setInvalidSlotBits,
  type Patch,
} from '../../src/patch/ptcf';
import { toHex } from '../../src/midi/sysex';
import { fixture } from '../helpers/fixtures';

const CHORUS = 0x06000011;
const STEREO_CHO = [...MS70CDRP.effects.values()].find((e) => e.name === 'CloneCho')!.id;
const DELAY = 0x08000011;
const HALL = [...MS70CDRP.effects.values()].find((e) => e.name === 'Hall REV')!.id;
const LINE_SEL = 0x07000f00;

const ids = (p: Patch) => p.effects.map((e) => e.id);
const lineSelBits = (p: Patch) => ((p.prm2[22] & 0x80) >> 7) | ((p.prm2[23] & 0x1f) << 1);
const bpmBits = (p: Patch) => ((p.prm2[21] & 0xf0) >> 4) | ((p.prm2[22] & 0x03) << 4);
const consistentEditBits = (p: Patch) =>
  expect(p.prm2[11] | (p.prm2[12] << 8)).toBe(editSlotBits(getEditSlot(p), p.effects.length));

describe('addEffect', () => {
  it('turns an empty patch into a one-effect patch with default parameters', () => {
    const p = addEffect(createEmptyPatch(), MS70CDRP, 0, CHORUS);
    expect(ids(p)).toEqual([CHORUS]);
    const def = MS70CDRP.effects.get(CHORUS)!;
    expect(p.effects[0].params.slice(0, def.params.length)).toEqual(def.params.map((x) => x.default));
    expect(p.effects[0].enabled).toBe(true);
    consistentEditBits(p);
  });

  it('inserts at a position and selects the new effect', () => {
    let p = addEffect(createEmptyPatch(), MS70CDRP, 0, CHORUS);
    p = addEffect(p, MS70CDRP, 1, HALL);
    p = addEffect(p, MS70CDRP, 1, DELAY);
    expect(ids(p)).toEqual([CHORUS, DELAY, HALL]);
    expect(getEditSlot(p)).toBe(1);
    consistentEditBits(p);
  });

  it('refuses a 7th effect', () => {
    let p = createEmptyPatch();
    for (let i = 0; i < 6; i++) p = addEffect(p, MS70CDRP, i, i % 2 ? CHORUS : DELAY);
    expect(p.effects).toHaveLength(6);
    expect(canAddEffect(p, MS70CDRP, HALL)).toMatch(/at most 6/);
    expect(() => addEffect(p, MS70CDRP, 0, HALL)).toThrow(PatchOpError);
  });

  it('allows only one BPM and one Line Selector module', () => {
    let p = addEffect(createEmptyPatch(), MS70CDRP, 0, BPM_EFFECT_ID);
    expect(canAddEffect(p, MS70CDRP, BPM_EFFECT_ID)).toMatch(/Only one/);
    p = addEffect(p, MS70CDRP, 0, LINE_SEL);
    expect(() => addEffect(p, MS70CDRP, 0, LINE_SEL)).toThrow(/Only one/);
    expect(lineSelBits(p)).toBe(0b01);
    expect(bpmBits(p)).toBe(0b10);
  });

  it('does not mutate its input', () => {
    const p = parsePatch(fixture('slots/001.bin'));
    const before = toHex(buildPatch(p));
    addEffect(p, MS70CDRP, 2, CHORUS);
    expect(toHex(buildPatch(p))).toBe(before);
  });
});

describe('removeEffect', () => {
  it('removes and keeps bitfields consistent', () => {
    const p = parsePatch(fixture('slots/001.bin')); // LineSel, chorus, delay, reverb
    const q = removeEffect(p, 0);
    expect(ids(q)).toEqual(ids(p).slice(1));
    expect(lineSelBits(q)).toBe(0);
    consistentEditBits(q);
  });

  it('leaves the empty placeholder when the last effect goes', () => {
    const p = removeEffect(addEffect(createEmptyPatch(), MS70CDRP, 0, CHORUS), 0);
    expect(isEmptyPatch(p)).toBe(true);
    expect(toHex(buildPatch(p))).toBe(toHex(buildPatch(createEmptyPatch())));
  });
});

describe('moveEffect', () => {
  it('reorders effects, follows line-selector and invalid bits, selects the moved effect', () => {
    let p = parsePatch(fixture('slots/001.bin'));
    setInvalidSlotBits(p, 0b0100); // pretend slot 2 (delay) is flagged
    p = moveEffect(p, 0, 3); // LineSel to the end
    expect(ids(p)).toEqual([0x06000061, 0x0800007a, 0x09000081, LINE_SEL]);
    expect(lineSelBits(p)).toBe(0b1000);
    expect(getInvalidSlotBits(p)).toBe(0b0010);
    expect(getEditSlot(p)).toBe(3);
    consistentEditBits(p);
    // parameter values travel with their effect
    expect(p.effects[3].params.slice(0, 2)).toEqual([80, 100]);
  });

  it('is a no-op for the same index and rejects out-of-range moves', () => {
    const p = parsePatch(fixture('slots/001.bin'));
    expect(moveEffect(p, 1, 1)).toBe(p);
    expect(() => moveEffect(p, 0, 9)).toThrow(PatchOpError);
  });
});

describe('replaceEffect', () => {
  it('swaps the type, resets parameters to defaults, keeps on/off state', () => {
    let p = parsePatch(fixture('slots/001.bin'));
    p = setEnabled(p, 1, false);
    const q = replaceEffect(p, MS70CDRP, 1, STEREO_CHO);
    expect(q.effects[1].id).toBe(STEREO_CHO);
    expect(q.effects[1].enabled).toBe(false);
    const def = MS70CDRP.effects.get(STEREO_CHO)!;
    expect(q.effects[1].params.slice(0, def.params.length)).toEqual(def.params.map((x) => x.default));
  });

  it('refuses a second line selector', () => {
    const p = parsePatch(fixture('slots/001.bin'));
    expect(() => replaceEffect(p, MS70CDRP, 2, LINE_SEL)).toThrow(/Only one/);
  });
});

describe('parameter, name and tempo edits', () => {
  it('clamps to the stored bit width and skips no-op changes', () => {
    const p = parsePatch(fixture('slots/001.bin'));
    expect(setParam(p, 1, 0, 9999).effects[1].params[0]).toBe(4095);
    expect(setParam(p, 1, 5, 300).effects[1].params[5]).toBe(255);
    expect(setParam(p, 1, 0, p.effects[1].params[0])).toBe(p);
  });

  it('renames and sets tempo', () => {
    const p = withTempo(rename(createEmptyPatch(), 'Wash'), 96);
    expect(getName(p)).toBe('Wash');
    expect(getTempo(p)).toBe(96);
  });
});
