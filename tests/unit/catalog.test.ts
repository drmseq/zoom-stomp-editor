import { describe, expect, it } from 'vitest';
import { MS70CDRP } from '../../src/devices/ms70cdrp/profile';
import { categoryOf, formatValue, idHex } from '../../src/devices/catalog';
import { findProfile } from '../../src/devices/registry';
import { parsePatch } from '../../src/patch/ptcf';
import { allFixtures } from '../helpers/fixtures';

const effects = [...MS70CDRP.effects.values()];

describe('MS-70CDR+ effect catalog', () => {
  it('has all 150 effects in the expected categories', () => {
    expect(effects).toHaveLength(150);
    const count = (c: string) => effects.filter((e) => e.category === c).length;
    expect({
      dyn: count('dynamics'),
      flt: count('filter'),
      mod: count('modulation'),
      sfx: count('sfx'),
      dly: count('delay'),
      rev: count('reverb'),
    }).toEqual({ dyn: 13, flt: 23, mod: 43, sfx: 9, dly: 29, rev: 33 });
  });

  it.each(effects.map((e) => [e.name, e]))('%s has consistent parameter definitions', (_, e) => {
    for (const p of e.params) {
      expect(p.max).toBeGreaterThanOrEqual(0);
      expect(p.default).toBeGreaterThanOrEqual(0);
      expect(p.default).toBeLessThanOrEqual(p.max);
      if (p.values) expect(p.values).toHaveLength(p.max + 1);
      expect(p.max).toBeLessThan(4096); // fits the widest EDTB slot
    }
    expect(e.params.length).toBeLessThanOrEqual(12);
  });

  it('knows every effect used by the 100 factory/user patches on the pedal', () => {
    for (const { data } of allFixtures())
      for (const e of parsePatch(data).effects) if (e.id !== 0) expect(MS70CDRP.effects.has(e.id)).toBe(true);
  });

  it('formats values from ranges and label lists', () => {
    const delay = MS70CDRP.effects.get(0x08000011)!;
    expect(formatValue(delay.params[0], 0)).toBe('1');
    expect(formatValue(delay.params[1], 2)).toBe('BPM SYNC');
    expect(formatValue(delay.params[0], 962)).toBe('1/4×16');
    const labels = delay.params[0].values!.map((_, i) => formatValue(delay.params[0], i));
    expect(labels).toContain('1/8.');
    expect(labels).toContain('1/4T');
    expect(labels).toContain('1/16');
    expect(labels.every((l) => /^[\x20-\x7e×]+$/.test(l))).toBe(true);
    expect(categoryOf(0x090000c1)).toBe('reverb');
    expect(idHex(0x06000011)).toBe('06000011');
  });

  it('is found by identity', () => {
    expect(findProfile(0x6e, 0x26)).toBe(MS70CDRP);
    expect(findProfile(0x6e, 0x23)).toBeUndefined();
  });
});

describe('effect descriptions (tooltips)', () => {
  it('cover all 150 effect IDs with no extras', () => {
    const catalogIds = effects.map((e) => idHex(e.id)).sort();
    expect(Object.keys(MS70CDRP.info).sort()).toEqual(catalogIds);
  });

  it.each(effects.map((e) => [e.name, idHex(e.id)]))('%s has all five fields filled in', (_, hex) => {
    const i = MS70CDRP.info[hex];
    for (const field of [
      'zoomText',
      'modeledAfter',
      'character',
      'bestFor',
      'vsSiblings',
      'title',
    ] as const) {
      expect(i?.[field], `${hex}.${field}`).toBeTruthy();
      expect(i[field].trim().length, `${hex}.${field}`).toBeGreaterThan(field === 'title' ? 1 : 3);
    }
  });

  it('names the real pedal Zoom says each chorus models', () => {
    const byName = (n: string) => MS70CDRP.info[idHex(effects.find((e) => e.name === n)!.id)];
    expect(byName('VintageCE').modeledAfter).toMatch(/CE-1/);
    expect(byName('CE_Cho5').modeledAfter).toMatch(/CE-5/);
    expect(byName('ChorusOne').modeledAfter).toMatch(/CH-1/);
    expect(byName('CloneCho').modeledAfter).toMatch(/Small Clone/);
    expect(byName('CoronaCho').modeledAfter).toMatch(/Corona/);
    expect(byName('CloneCho').inferred).toBeUndefined();
    expect(byName('Chorus').inferred).toBe(true);
  });
});
