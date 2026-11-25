import { describe, expect, it } from 'vitest';
import { MS70CDRP } from '../../src/devices/ms70cdrp/profile';
import { getName, parsePatch } from '../../src/patch/ptcf';
import { toHex } from '../../src/midi/sysex';
import { fixture, fixtureIndex } from '../helpers/fixtures';

const ptcf = (d: Uint8Array) => toHex(d.subarray(0, d[4] | (d[5] << 8)));

describe('MS-70CDR+ factory bank', () => {
  it('holds all 100 memories for firmware 1.00 / preset version 1.00', async () => {
    const bank = await MS70CDRP.loadFactoryBank!();
    expect(bank.slots).toHaveLength(100);
    expect(bank.firmware).toBe('1.00');
    expect(bank.presetVersion).toBe('1.00');
    expect(bank.verified).toMatch(/FACTORY RESET/);
  });

  it('is identical to the pedal state verified after FACTORY RESET (the fixtures)', async () => {
    const bank = await MS70CDRP.loadFactoryBank!();
    fixtureIndex.slots.forEach((s, i) => expect(ptcf(bank.slots[i])).toBe(ptcf(fixture(s.file))));
  });

  it('has the published factory preset names, empty 081–099 and USER-001 in 100', async () => {
    const names = (await MS70CDRP.loadFactoryBank!()).slots.map((d) => getName(parsePatch(d)));
    expect(names[0]).toBe('C-D-R+');
    expect(names[79]).toBe('Bomber+');
    expect(names.slice(80, 99).every((n) => n === 'Empty')).toBe(true);
    expect(names[99]).toBe('USER-001');
  });
});
