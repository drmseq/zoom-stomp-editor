import type { EffectInfo } from '../types';
import { DYNAMICS } from './info/dynamics';
import { FILTER } from './info/filter';
import { MODULATION } from './info/modulation';
import { SFX } from './info/sfx';
import { DELAY } from './info/delay';
import { REVERB } from './info/reverb';

/**
 * Tooltip content for every MS-70CDR+ algorithm, keyed by 8-digit hex effect ID.
 * Sources: Zoom's MS-70CDR+ FX list and manual (zoomText), plus our own descriptions.
 * Entries flagged `inferred` name a likely inspiration that Zoom does not state.
 */
export const EFFECT_INFO: Record<string, EffectInfo> = {
  ...DYNAMICS,
  ...FILTER,
  ...MODULATION,
  ...SFX,
  ...DELAY,
  ...REVERB,
};
