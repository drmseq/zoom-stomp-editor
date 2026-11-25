import type { DeviceProfile } from '../types';
import { buildCatalog } from '../catalog';
import raw from './effects.json';
import { EFFECT_INFO } from './effect-info';
import { BPM_EFFECT_ID, LINE_SEL_EFFECT_IDS } from '../../patch/ptcf';
import { fromBase64 } from '../../util/base64';

export const MS70CDRP: DeviceProfile = {
  key: 'ms70cdrp',
  name: 'MS-70CDR+',
  familyId: 0x6e,
  modelId: 0x26,
  patchCount: 100,
  perBank: 10,
  patchLength: 848,
  maxEffects: 6,
  nameLength: 28,
  tempoRange: [40, 250],
  singletonEffects: [BPM_EFFECT_ID, ...LINE_SEL_EFFECT_IDS],
  // Hold Delay, Hold Reverb; the BPM module's footswitch is tap tempo.
  footswitch: { hold: [0x08000110, 0x090000f0], tap: [BPM_EFFECT_ID] },
  effects: buildCatalog(raw),
  info: EFFECT_INFO,
  loadFactoryBank: async () => {
    const bank = (await import('./factory-bank.json')).default as {
      firmware: string;
      presetVersion: string;
      verified: string;
      slots: string[];
    };
    return { ...bank, slots: bank.slots.map(fromBase64) };
  },
};
