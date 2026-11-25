export type Category =
  'dynamics' | 'filter' | 'drive' | 'amp' | 'modulation' | 'sfx' | 'delay' | 'reverb' | 'other';

export interface ParamDef {
  name: string;
  /** Highest raw value; raw values run 0..max. */
  max: number;
  default: number;
  /** Display value of raw 0 for plain numeric ranges (raw r shows as min + r). */
  min?: number;
  /** Display labels for each raw value when the range is not a plain integer sequence. */
  values?: string[];
}

export interface EffectDef {
  id: number;
  /** Short name as stored in zoom-explorer's map. */
  name: string;
  screenName: string;
  category: Category;
  params: ParamDef[];
}

export interface EffectInfo {
  /** Display name as printed in Zoom's FX list. */
  title: string;
  /** Zoom's own one-line description (FX list PDF). */
  zoomText: string;
  /** The real hardware (or technique) the algorithm is modelled on. */
  modeledAfter: string;
  /** True when Zoom does not name the model and it is our inference. */
  inferred?: boolean;
  character: string;
  bestFor: string;
  /** Why pick this one over similar algorithms on the pedal. */
  vsSiblings: string;
}

export interface FactoryBank {
  firmware: string;
  presetVersion: string;
  /** How the bank was verified against the hardware. */
  verified: string;
  /** 8-bit patch data per memory, index 0 = memory 001. */
  slots: Uint8Array[];
}

export interface DeviceProfile {
  key: string;
  name: string;
  familyId: number;
  modelId: number;
  patchCount: number;
  perBank: number;
  patchLength: number;
  maxEffects: number;
  nameLength: number;
  tempoRange: [number, number];
  /** Effects allowed at most once per patch. */
  singletonEffects: number[];
  effects: Map<number, EffectDef>;
  info: Record<string, EffectInfo>;
  /** Effects whose footswitch is special (see devices/footswitch.ts). */
  footswitch?: { hold: number[]; tap: number[] };
  /** Factory presets for every memory (lazy-loaded; large). */
  loadFactoryBank?: () => Promise<FactoryBank>;
}
