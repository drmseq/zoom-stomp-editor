import type { Category, EffectDef, ParamDef } from './types';

/** Category from the effect ID's top byte (Zoom effect group). */
export function categoryOf(id: number): Category {
  switch (id >>> 24) {
    case 1:
      return 'dynamics';
    case 2:
      return 'filter';
    case 3:
      return 'drive';
    case 4:
      return 'amp';
    case 6:
      return 'modulation';
    case 7:
      return 'sfx';
    case 8:
      return 'delay';
    case 9:
      return 'reverb';
    default:
      return 'other';
  }
}

export const CATEGORY_ORDER: Category[] = [
  'dynamics',
  'filter',
  'drive',
  'amp',
  'modulation',
  'sfx',
  'delay',
  'reverb',
  'other',
];

export const CATEGORY_LABEL: Record<Category, string> = {
  dynamics: 'Dynamics',
  filter: 'Filter / EQ',
  drive: 'Drive',
  amp: 'Amp',
  modulation: 'Modulation',
  sfx: 'SFX / Utility',
  delay: 'Delay',
  reverb: 'Reverb',
  other: 'Other',
};

/** Pedal-face colours per category (similar spirit to the pedal's own colour coding). */
export const CATEGORY_COLOR: Record<Category, string> = {
  dynamics: '#8e44ec',
  filter: '#3fae49',
  drive: '#e0532b',
  amp: '#c0392b',
  modulation: '#14b5d9',
  sfx: '#f2c21b',
  delay: '#1f5fd1',
  reverb: '#2fd06a',
  other: '#888888',
};

type RawCatalog = Record<string, { name: string; screenName: string; params: ParamDef[] }>;

export function buildCatalog(raw: RawCatalog): Map<number, EffectDef> {
  const map = new Map<number, EffectDef>();
  for (const [hex, e] of Object.entries(raw)) {
    const id = parseInt(hex, 16);
    map.set(id, { id, name: e.name, screenName: e.screenName, category: categoryOf(id), params: e.params });
  }
  return map;
}

export function idHex(id: number): string {
  return id.toString(16).padStart(8, '0');
}

const NOTES: [string, string][] = [
  ['\u{1D162}', '1/32'],
  ['\u{1D161}', '1/16'],
  ['\u{1D160}', '1/8'],
  ['\u{1D15F}', '1/4'],
  ['\u2669', '1/4'],
  ['\u{1D15E}', '1/2'],
];

/**
 * Tempo-sync labels use musical-note glyphs most fonts lack; show them as fractions:
 * "♩" → "1/4", "♪." → "1/8.", "♩ 3" → "1/4T" (triplet), "♩x4" → "1/4×4".
 */
export function noteLabel(s: string): string {
  let out = s;
  for (const [glyph, text] of NOTES) out = out.split(glyph).join(text);
  if (out === s) return s;
  return out.replace(/ 3$/, 'T').replace(/x(\d+)/, '×$1');
}

/** Human-readable value for a raw parameter value. */
export function formatValue(p: ParamDef | undefined, raw: number): string {
  if (!p) return String(raw);
  if (p.values) return noteLabel(p.values[raw] ?? String(raw));
  return String((p.min ?? 0) + raw);
}

/** Parameters the pedal stores but does not show (named "Hidden-…" in the map). */
export function isHiddenParam(p: ParamDef): boolean {
  return /^hidden/i.test(p.name);
}

export function clampRaw(p: ParamDef, raw: number): number {
  return Math.max(0, Math.min(p.max, Math.round(raw)));
}
