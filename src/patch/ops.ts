/**
 * Pure patch operations. Each returns a new Patch (inputs are never mutated) and
 * keeps the PRM2 bitfields (edit slot, invalid-slot bits, BPM / line-selector bits)
 * consistent with the effect list, the same way the pedal does.
 */
import type { DeviceProfile, EffectDef } from '../devices/types';
import {
  EDTB_PARAM_WIDTHS,
  EMPTY_EFFECT_ID,
  activeEffects,
  clonePatch,
  getEditSlot,
  getInvalidSlotBits,
  isEmptyPatch,
  setEditSlot,
  setInvalidSlotBits,
  setName,
  setTempo as setTempoField,
  updateDerivedSlotBits,
  type EffectSlot,
  type Patch,
} from './ptcf';

export class PatchOpError extends Error {}

export function defaultSlot(def: EffectDef, enabled = true): EffectSlot {
  const params = new Array(EDTB_PARAM_WIDTHS.length).fill(0);
  def.params.forEach((p, i) => (params[i] = p.default));
  return { enabled, id: def.id, params, tail: 0 };
}

function placeholder(): EffectSlot {
  return { enabled: true, id: EMPTY_EFFECT_ID, params: new Array(EDTB_PARAM_WIDTHS.length).fill(0), tail: 0 };
}

function lookup(profile: DeviceProfile, id: number): EffectDef {
  const def = profile.effects.get(id);
  if (!def) throw new PatchOpError(`Unknown effect 0x${id.toString(16)}`);
  return def;
}

/** Reorder bit i of `bits` so that new position i takes old position order[i]. */
function permuteBits(bits: number, order: number[]): number {
  let out = 0;
  order.forEach((oldIndex, newIndex) => {
    if (oldIndex >= 0 && bits & (1 << oldIndex)) out |= 1 << newIndex;
  });
  return out;
}

/** Apply a new effect list given as old indices (-1 = newly inserted). */
function reorder(p: Patch, effects: EffectSlot[], order: number[], editSlot: number): Patch {
  const next = clonePatch(p);
  const invalid = getInvalidSlotBits(p);
  next.effects = effects.length ? effects : [placeholder()];
  setInvalidSlotBits(next, effects.length ? permuteBits(invalid, order) : 0);
  updateDerivedSlotBits(next);
  setEditSlot(next, Math.max(0, Math.min(editSlot, next.effects.length - 1)));
  return next;
}

export function canAddEffect(p: Patch, profile: DeviceProfile, id: number): string | null {
  const active = activeEffects(p);
  if (active.length >= profile.maxEffects) return `A patch holds at most ${profile.maxEffects} effects`;
  if (profile.singletonEffects.includes(id) && active.some((e) => e.id === id)) {
    const def = profile.effects.get(id);
    return `Only one ${def?.name ?? 'such'} module is allowed per patch`;
  }
  if (!profile.effects.has(id)) return 'Unknown effect';
  return null;
}

/** Insert a new effect (with default parameters) at `index` (0 = first in chain). */
export function addEffect(p: Patch, profile: DeviceProfile, index: number, id: number): Patch {
  const err = canAddEffect(p, profile, id);
  if (err) throw new PatchOpError(err);
  const def = lookup(profile, id);
  if (isEmptyPatch(p)) return reorder(p, [defaultSlot(def)], [-1], 0);
  const old = p.effects.map((e) => ({ ...e, params: [...e.params] }));
  const at = Math.max(0, Math.min(index, old.length));
  const order = old.map((_, i) => i);
  old.splice(at, 0, defaultSlot(def));
  order.splice(at, 0, -1);
  return reorder(p, old, order, at);
}

export function removeEffect(p: Patch, index: number): Patch {
  if (index < 0 || index >= p.effects.length) throw new PatchOpError(`No effect in slot ${index}`);
  if (isEmptyPatch(p)) return p;
  const effects = p.effects.map((e) => ({ ...e, params: [...e.params] }));
  const order = effects.map((_, i) => i);
  effects.splice(index, 1);
  order.splice(index, 1);
  const edit = getEditSlot(p);
  return reorder(p, effects, order, edit > index ? edit - 1 : Math.min(edit, effects.length - 1));
}

export function moveEffect(p: Patch, from: number, to: number): Patch {
  const n = p.effects.length;
  if (from < 0 || from >= n || to < 0 || to >= n) throw new PatchOpError('Move out of range');
  if (from === to) return p;
  const effects = p.effects.map((e) => ({ ...e, params: [...e.params] }));
  const order = effects.map((_, i) => i);
  const [e] = effects.splice(from, 1);
  const [o] = order.splice(from, 1);
  effects.splice(to, 0, e);
  order.splice(to, 0, o);
  return reorder(p, effects, order, to);
}

/** Change the effect type in a slot; parameters reset to the new type's defaults. */
export function replaceEffect(p: Patch, profile: DeviceProfile, index: number, id: number): Patch {
  if (index < 0 || index >= p.effects.length) throw new PatchOpError(`No effect in slot ${index}`);
  const current = p.effects[index];
  if (current.id === id) return p;
  if (profile.singletonEffects.includes(id) && p.effects.some((e, i) => i !== index && e.id === id))
    throw new PatchOpError(`Only one ${profile.effects.get(id)?.name ?? 'such'} module is allowed per patch`);
  const def = lookup(profile, id);
  const next = clonePatch(p);
  next.effects[index] = defaultSlot(def, current.id === EMPTY_EFFECT_ID ? true : current.enabled);
  setInvalidSlotBits(next, getInvalidSlotBits(next) & ~(1 << index));
  updateDerivedSlotBits(next);
  return next;
}

export function setParam(p: Patch, index: number, position: number, value: number): Patch {
  const e = p.effects[index];
  if (!e) throw new PatchOpError(`No effect in slot ${index}`);
  if (position < 0 || position >= EDTB_PARAM_WIDTHS.length) throw new PatchOpError('Bad parameter position');
  const max = 2 ** EDTB_PARAM_WIDTHS[position] - 1;
  const v = Math.max(0, Math.min(max, Math.round(value)));
  if (e.params[position] === v) return p;
  const next = clonePatch(p);
  next.effects[index].params[position] = v;
  return next;
}

export function setEnabled(p: Patch, index: number, enabled: boolean): Patch {
  const e = p.effects[index];
  if (!e) throw new PatchOpError(`No effect in slot ${index}`);
  if (e.enabled === enabled) return p;
  const next = clonePatch(p);
  next.effects[index].enabled = enabled;
  return next;
}

export function rename(p: Patch, name: string): Patch {
  const next = clonePatch(p);
  setName(next, name);
  return next;
}

export function withTempo(p: Patch, bpm: number): Patch {
  const next = clonePatch(p);
  setTempoField(next, bpm);
  return next;
}

export function withEditSlot(p: Patch, slot: number): Patch {
  const next = clonePatch(p);
  setEditSlot(next, slot);
  return next;
}
