import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { MS70CDRP } from '../../src/devices/ms70cdrp/profile';
import { idHex } from '../../src/devices/catalog';

const DIR = 'src/devices/ms70cdrp/art';

describe('pedal art files', () => {
  const pngs = readdirSync(DIR).filter((f) => f.endsWith('.png'));
  const known = new Set([...MS70CDRP.effects.keys()].map(idHex));

  it('are named after an effect id and are 512 × 256', () => {
    for (const f of pngs) {
      expect(known, f).toContain(f.slice(0, -4));
      const png = readFileSync(`${DIR}/${f}`);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], f).toEqual([512, 256]);
    }
  });

  it('effects.csv lists every effect once', () => {
    const files = readFileSync(`${DIR}/effects.csv`, 'utf8')
      .trim()
      .split('\n')
      .slice(1)
      .map((l) => l.split(',')[0]);
    expect(files.sort()).toEqual([...known].map((k) => `${k}.png`).sort());
  });
});
