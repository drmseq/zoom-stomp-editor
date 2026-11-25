import { describe, expect, it } from 'vitest';
import { MS70CDRP } from '../../src/devices/ms70cdrp/profile';
import { footswitchRole } from '../../src/devices/footswitch';
import { idHex } from '../../src/devices/catalog';

const role = (id: number, params?: number[]) => footswitchRole(MS70CDRP, MS70CDRP.effects.get(id), params);

describe('footswitch roles (FX list "foot switch" effects + BPM tap tempo)', () => {
  it('finds exactly the effects with a special footswitch function', () => {
    const found = [...MS70CDRP.effects.values()]
      .filter((d) => role(d.id))
      .map((d) => `${idHex(d.id)} ${d.name} ${role(d.id)!.kind}`);
    expect(found.sort()).toEqual(
      [
        '020000e0 Exciter latch',
        '06000100 Kick FLNG momentary',
        '07000020 LoopRoll momentary',
        '07000040 Bomber trigger',
        '07000ff0 BPM tap',
        '08000110 HoldDelay hold',
        '090000f0 HoldRevrb hold',
      ].sort(),
    );
  });

  it('follows the selecting parameter: UNLATCH = momentary, FOOT SW = foot trigger', () => {
    const loop = MS70CDRP.effects.get(0x07000020)!;
    const p = loop.params.map((x) => x.default);
    const at = role(0x07000020, p)!.param!;
    p[at] = 0;
    expect(role(0x07000020, p)).toMatchObject({ kind: 'latch', param: at });
    p[at] = 1;
    expect(role(0x07000020, p)).toMatchObject({ kind: 'momentary', param: at });
    const bomber = MS70CDRP.effects.get(0x07000040)!;
    const q = bomber.params.map((x) => x.default);
    const t = role(0x07000040, q)!.param!;
    q[t] = 0;
    expect(role(0x07000040, q)).toMatchObject({ kind: 'pick', label: 'Pick trigger' });
    q[t] = 1;
    expect(role(0x07000040, q)).toMatchObject({ kind: 'trigger', label: 'Foot trigger' });
  });
});
