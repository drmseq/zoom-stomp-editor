import type { DeviceProfile, EffectDef } from './types';

/**
 * What the pedal's footswitch does for an effect, when it is more than plain on/off.
 * Sources: Zoom's FX list ("Sets the foot switch function", Hold Delay/Reverb) and the
 * manual ("Footswitch special functions", BPM module tap tempo).
 */
export interface FootswitchRole {
  kind: 'hold' | 'latch' | 'momentary' | 'trigger' | 'pick' | 'tap';
  /** Short name, shown in the parameter panel. */
  label: string;
  /** One sentence for tooltips. */
  hint: string;
  /** Parameter position that selects the function (the pedal highlights it), if any. */
  param?: number;
}

const isLatchParam = (p: EffectDef['params'][number]) =>
  /^on\/off$/i.test(p.name) && !!p.values?.some((v) => /latch/i.test(v));
const isTriggerParam = (p: EffectDef['params'][number]) =>
  /^tr(i)?gg?e?r$/i.test(p.name) && !!p.values?.some((v) => /foot/i.test(v));

export function footswitchRole(
  profile: Pick<DeviceProfile, 'footswitch'>,
  def: EffectDef | undefined,
  params: number[] = [],
): FootswitchRole | null {
  if (!def) return null;
  if (profile.footswitch?.tap.includes(def.id))
    return { kind: 'tap', label: 'Tap tempo', hint: 'Tap the footswitch repeatedly to set the patch tempo.' };
  if (profile.footswitch?.hold.includes(def.id))
    return {
      kind: 'hold',
      label: 'Hold',
      hint: 'Press the footswitch: the effect turns on. Release it: the effect sound is held.',
    };
  const latch = def.params.findIndex(isLatchParam);
  if (latch >= 0) {
    const raw = params[latch] ?? def.params[latch].default;
    return raw === 0
      ? {
          kind: 'latch',
          label: 'Latch',
          hint: 'Footswitch toggles the effect on/off. Set ON/OFF to UNLATCH to hear it only while pressed.',
          param: latch,
        }
      : {
          kind: 'momentary',
          label: 'Momentary',
          hint: 'The effect is on only while the footswitch is pressed (ON/OFF = UNLATCH).',
          param: latch,
        };
  }
  const trig = def.params.findIndex(isTriggerParam);
  if (trig >= 0) {
    const raw = params[trig] ?? def.params[trig].default;
    const foot = /foot/i.test(def.params[trig].values?.[raw] ?? '');
    return foot
      ? {
          kind: 'trigger',
          label: 'Foot trigger',
          hint: 'Pressing the footswitch fires the effect.',
          param: trig,
        }
      : {
          kind: 'pick',
          label: 'Pick trigger',
          hint: 'Picking fires the effect (TRGGR = INPUT).',
          param: trig,
        };
  }
  return null;
}
