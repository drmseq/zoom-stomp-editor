/**
 * PTCF patch format used by Zoom MS Plus pedals (MS-50G+, MS-60B+, MS-70CDR+ …).
 *
 * Layout (all integers little-endian):
 *   "PTCF" u32 totalLength u32 version u32 numEffects u32 target u8[6] unknown
 *   char[10] shortName  u32[numEffects] effectIds
 *   chunks: "TXJ1" (Japanese description), "TXE1" (English description),
 *           "EDTB" (24 bytes per effect, bit-packed), "PRM2" (patch-level settings),
 *           "NAME" (32 bytes: 28 ASCII + 4 × 0x00)
 *
 * EDTB entry, read as a little-endian bit stream:
 *   bit 0: on/off, bits 1–29: effect ID, then 19 parameter positions with widths
 *   [12,12,12,12,12,8,8,8,12,8,8,8,12,8,8,8,1,1,1], then 3 unused bits.
 *
 * Format knowledge from zoom-explorer (MIT, © Thomas Hammer); see THIRD_PARTY_NOTICES.md.
 *
 * Design: `parsePatch` keeps every byte it does not interpret (unknown header bytes,
 * the TXJ1 chunk, the raw PRM2 buffer, unknown chunks) so that `buildPatch(parsePatch(x))`
 * reproduces `x` byte for byte. Semantic edits go through the helpers below and in
 * `ops.ts`, which keep the PRM2 bitfields consistent with the effect list.
 */

export const EDTB_ENTRY_SIZE = 24;
export const EDTB_PARAM_WIDTHS: readonly number[] = [
  12, 12, 12, 12, 12, 8, 8, 8, 12, 8, 8, 8, 12, 8, 8, 8, 1, 1, 1,
];
export const MAX_EFFECTS = 6;
export const NAME_CHARS = 28;
export const NAME_CHUNK_LENGTH = 32;
export const SHORT_NAME_LENGTH = 10;
export const EMPTY_EFFECT_ID = 0;
export const BPM_EFFECT_ID = 0x07000ff0;
export const LINE_SEL_EFFECT_IDS: readonly number[] = [0x07000f00, 0x09000f00];
const PREAMP_GROUP = 4;
/** Default target bitfield for MS-50G+ / MS-70CDR+ patches. */
export const TARGET_MS_PLUS = 0x00040000;

export interface EffectSlot {
  enabled: boolean;
  /** 29-bit effect type ID; 0 = empty placeholder. */
  id: number;
  /** All 19 stored parameter positions (knobs are 0..n-1, the rest are kept as-is). */
  params: number[];
  /** The 3 trailing bits of the entry (always 0 in pedal-made patches). */
  tail: number;
}

export interface RawChunk {
  id: string;
  data: Uint8Array;
}

export interface Patch {
  version: number;
  target: number;
  headerUnknown: Uint8Array; // 6 bytes
  shortName: string; // exactly 10 chars
  /** Effect chain, first = input side. An empty patch holds one placeholder with id 0. */
  effects: EffectSlot[];
  /** Chunks in original order. EDTB / NAME / TXE1 are regenerated from the fields below on build. */
  chunkOrder: string[];
  otherChunks: RawChunk[];
  /** TXE1 description bytes (length multiple of 4, NUL padded). */
  descriptionBytes: Uint8Array;
  /** Raw PRM2 buffer — use the prm2 accessors below. */
  prm2: Uint8Array;
  /** Raw NAME chunk bytes (32). */
  nameBytes: Uint8Array;
  /**
   * The full buffer this patch was parsed from (PTCF + whatever stale bytes the pedal left
   * after it). Used by {@link serializePatch} so unmodified patches are written back
   * byte-identically. Never mutated.
   */
  origin: Uint8Array | null;
}

// ------------------------------------------------------------------ helpers

const ascii = (bytes: Uint8Array) => String.fromCharCode(...bytes);
const u32 = (d: Uint8Array, o: number) =>
  (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;

function writeU32(d: Uint8Array, o: number, v: number) {
  d[o] = v & 0xff;
  d[o + 1] = (v >>> 8) & 0xff;
  d[o + 2] = (v >>> 16) & 0xff;
  d[o + 3] = (v >>> 24) & 0xff;
}

function writeAscii(d: Uint8Array, o: number, s: string) {
  for (let i = 0; i < s.length; i++) d[o + i] = s.charCodeAt(i) & 0xff;
}

export function readBits(bytes: Uint8Array, offset: number, width: number): number {
  let v = 0;
  for (let j = 0; j < width; j++) {
    const bit = (bytes[(offset + j) >> 3] >> ((offset + j) & 7)) & 1;
    v += bit * 2 ** j;
  }
  return v;
}

export function writeBits(bytes: Uint8Array, offset: number, width: number, value: number) {
  for (let j = 0; j < width; j++) {
    const idx = (offset + j) >> 3;
    const mask = 1 << ((offset + j) & 7);
    if (Math.floor(value / 2 ** j) % 2) bytes[idx] |= mask;
    else bytes[idx] &= ~mask & 0xff;
  }
}

export function decodeEffect(entry: Uint8Array): EffectSlot {
  let pos = 0;
  const enabled = readBits(entry, pos, 1) === 1;
  pos += 1;
  const id = readBits(entry, pos, 29);
  pos += 29;
  const params: number[] = [];
  for (const w of EDTB_PARAM_WIDTHS) {
    params.push(readBits(entry, pos, w));
    pos += w;
  }
  const tail = readBits(entry, pos, EDTB_ENTRY_SIZE * 8 - pos);
  return { enabled, id, params, tail };
}

export function encodeEffect(e: EffectSlot): Uint8Array {
  const entry = new Uint8Array(EDTB_ENTRY_SIZE);
  let pos = 0;
  writeBits(entry, pos, 1, e.enabled ? 1 : 0);
  pos += 1;
  writeBits(entry, pos, 29, e.id);
  pos += 29;
  EDTB_PARAM_WIDTHS.forEach((w, i) => {
    const v = e.params[i] ?? 0;
    writeBits(entry, pos, w, v & (2 ** w - 1));
    pos += w;
  });
  writeBits(entry, pos, EDTB_ENTRY_SIZE * 8 - pos, e.tail);
  return entry;
}

export function maxParamValue(position: number): number {
  return 2 ** (EDTB_PARAM_WIDTHS[position] ?? 0) - 1;
}

// ------------------------------------------------------------------ parse / build

export class PatchFormatError extends Error {}

export function isPtcf(data: Uint8Array): boolean {
  return data.length >= 8 && ascii(data.subarray(0, 4)) === 'PTCF';
}

export function parsePatch(data: Uint8Array): Patch {
  if (!isPtcf(data)) throw new PatchFormatError('Not a PTCF patch');
  const total = u32(data, 4);
  if (total > data.length || total < 36) throw new PatchFormatError(`Bad PTCF length ${total}`);
  let o = 8;
  const version = u32(data, o);
  const numEffects = u32(data, o + 4);
  const target = u32(data, o + 8);
  o += 12;
  if (numEffects < 1 || numEffects > MAX_EFFECTS)
    throw new PatchFormatError(`Bad effect count ${numEffects}`);
  const headerUnknown = data.slice(o, o + 6);
  o += 6;
  const shortName = ascii(data.subarray(o, o + SHORT_NAME_LENGTH));
  o += SHORT_NAME_LENGTH;
  const ids: number[] = [];
  for (let i = 0; i < numEffects; i++, o += 4) ids.push(u32(data, o));

  const chunkOrder: string[] = [];
  const otherChunks: RawChunk[] = [];
  let effects: EffectSlot[] | null = null;
  let descriptionBytes = new Uint8Array(0);
  let prm2: Uint8Array | null = null;
  let nameBytes: Uint8Array | null = null;

  while (o + 8 <= total) {
    const id = ascii(data.subarray(o, o + 4));
    const len = u32(data, o + 4);
    o += 8;
    if (o + len > total) throw new PatchFormatError(`Chunk ${id} overruns patch`);
    const body = data.slice(o, o + len);
    o += len;
    chunkOrder.push(id);
    switch (id) {
      case 'EDTB':
        if (len !== numEffects * EDTB_ENTRY_SIZE)
          throw new PatchFormatError(`EDTB length ${len} ≠ ${numEffects}×24`);
        effects = [];
        for (let i = 0; i < numEffects; i++)
          effects.push(decodeEffect(body.subarray(i * EDTB_ENTRY_SIZE, (i + 1) * EDTB_ENTRY_SIZE)));
        break;
      case 'TXE1':
        descriptionBytes = body;
        break;
      case 'PRM2':
        prm2 = body;
        break;
      case 'NAME':
        nameBytes = body;
        break;
      default:
        otherChunks.push({ id, data: body });
    }
  }
  if (!effects) throw new PatchFormatError('Missing EDTB chunk');
  if (!prm2) throw new PatchFormatError('Missing PRM2 chunk');
  if (!nameBytes) {
    nameBytes = new Uint8Array(NAME_CHUNK_LENGTH);
    writeAscii(nameBytes, 0, shortName.padEnd(NAME_CHARS, ' '));
    chunkOrder.push('NAME');
  }
  effects.forEach((e, i) => {
    if (e.id !== ids[i]) throw new PatchFormatError(`Header ID ${ids[i]} ≠ EDTB ID ${e.id} in slot ${i}`);
  });
  return {
    version,
    target,
    headerUnknown,
    shortName,
    effects,
    chunkOrder,
    otherChunks,
    descriptionBytes,
    prm2,
    nameBytes,
    origin: data.slice(),
  };
}

export function buildPatch(p: Patch): Uint8Array {
  const n = p.effects.length;
  if (n < 1 || n > MAX_EFFECTS) throw new PatchFormatError(`Patch must hold 1–${MAX_EFFECTS} effect entries`);
  const chunks: RawChunk[] = p.chunkOrder.map((id) => {
    switch (id) {
      case 'EDTB': {
        const body = new Uint8Array(n * EDTB_ENTRY_SIZE);
        p.effects.forEach((e, i) => body.set(encodeEffect(e), i * EDTB_ENTRY_SIZE));
        return { id, data: body };
      }
      case 'TXE1':
        return { id, data: p.descriptionBytes };
      case 'PRM2':
        return { id, data: p.prm2 };
      case 'NAME':
        return { id, data: p.nameBytes };
      default: {
        const c = p.otherChunks.find((x) => x.id === id);
        if (!c) throw new PatchFormatError(`Missing data for chunk ${id}`);
        return c;
      }
    }
  });
  const headerLen = 8 + 12 + 6 + SHORT_NAME_LENGTH + 4 * n;
  const total = headerLen + chunks.reduce((s, c) => s + 8 + c.data.length, 0);
  const out = new Uint8Array(total);
  writeAscii(out, 0, 'PTCF');
  writeU32(out, 4, total);
  writeU32(out, 8, p.version);
  writeU32(out, 12, n);
  writeU32(out, 16, p.target);
  out.set(p.headerUnknown.subarray(0, 6), 20);
  writeAscii(out, 26, p.shortName.padEnd(SHORT_NAME_LENGTH, ' ').slice(0, SHORT_NAME_LENGTH));
  let o = 36;
  for (const e of p.effects) {
    writeU32(out, o, e.id);
    o += 4;
  }
  for (const c of chunks) {
    writeAscii(out, o, c.id);
    writeU32(out, o + 4, c.data.length);
    out.set(c.data, o + 8);
    o += 8 + c.data.length;
  }
  return out;
}

/**
 * Patch data as stored on the pedal: the PTCF chunk, laid over the original buffer
 * (if any) and zero-padded to `length`.
 */
export function serializePatch(p: Patch, length: number): Uint8Array {
  const built = buildPatch(p);
  if (built.length > length)
    throw new PatchFormatError(`Patch is ${built.length} bytes; the pedal holds ${length}`);
  const out = new Uint8Array(length);
  if (p.origin) out.set(p.origin.subarray(0, length));
  out.set(built);
  return out;
}

export function clonePatch(p: Patch): Patch {
  return {
    ...p,
    headerUnknown: p.headerUnknown.slice(),
    effects: p.effects.map((e) => ({ ...e, params: [...e.params] })),
    chunkOrder: [...p.chunkOrder],
    otherChunks: p.otherChunks.map((c) => ({ id: c.id, data: c.data.slice() })),
    descriptionBytes: p.descriptionBytes.slice(),
    prm2: p.prm2.slice(),
    nameBytes: p.nameBytes.slice(),
  };
}

// ------------------------------------------------------------------ name / description

export function getName(p: Patch): string {
  return ascii(p.nameBytes.subarray(0, NAME_CHARS)).replace(/\0/g, '').trimEnd();
}

/** Printable ASCII the pedal's character set supports. */
export function sanitizeName(name: string): string {
  return name.replace(/[^\x20-\x7e]/g, '?').slice(0, NAME_CHARS);
}

export function setName(p: Patch, name: string): void {
  const clean = sanitizeName(name);
  const bytes = new Uint8Array(p.nameBytes.length || NAME_CHUNK_LENGTH);
  writeAscii(bytes, 0, clean.padEnd(Math.min(NAME_CHARS, bytes.length), ' '));
  p.nameBytes = bytes;
  p.shortName = clean.slice(0, SHORT_NAME_LENGTH).padEnd(SHORT_NAME_LENGTH, ' ');
}

export function getDescription(p: Patch): string {
  return ascii(p.descriptionBytes).replace(/\0/g, '').trim();
}

// ------------------------------------------------------------------ PRM2 fields

function prm2Field(p: Patch, get: (b: Uint8Array) => number, minLength: number): number {
  return p.prm2.length > minLength ? get(p.prm2) : 0;
}

export function getTempo(p: Patch): number {
  const b = p.prm2;
  if (b.length < 3) return 120;
  return ((b[b.length - 2] & 0xf0) >> 4) + ((b[b.length - 1] & 0x0f) << 4);
}

export function setTempo(p: Patch, bpm: number): void {
  const b = p.prm2;
  if (b.length < 3) return;
  const v = Math.max(0, Math.min(255, Math.round(bpm)));
  b[b.length - 2] = (b[b.length - 2] & 0x0f) | ((v & 0x0f) << 4);
  b[b.length - 1] = (b[b.length - 1] & 0xf0) | ((v & 0xf0) >> 4);
}

/** Patch level (PATCH LEVEL on the pedal). */
export function getVolume(p: Patch): number {
  return prm2Field(p, (b) => ((b[9] & 0xe0) >> 5) + ((b[10] & 0x0f) << 3), 10);
}

export function setVolume(p: Patch, volume: number): void {
  const b = p.prm2;
  if (b.length <= 10) return;
  const v = Math.max(0, Math.min(127, Math.round(volume)));
  b[9] = (b[9] & 0x1f) | ((v & 0x07) << 5);
  b[10] = (b[10] & 0xf0) | ((v & 0x78) >> 3);
}

export function getEditSlot(p: Patch): number {
  return prm2Field(p, (b) => (b[10] & 0xe0) >> 5, 10);
}

const PRM2_EDIT_PATTERN = 0b101010000110010000100000;

export function editSlotBits(slot: number, total: number): number {
  const masked = PRM2_EDIT_PATTERN & (0xffffff >> (4 * (6 - total)));
  return (masked >> ((slot + 1) * 4)) & 0xffff;
}

export function setEditSlot(p: Patch, slot: number): void {
  const b = p.prm2;
  if (b.length <= 12) return;
  const s = Math.max(0, Math.min(p.effects.length - 1, slot));
  b[10] = (b[10] & 0x1f) | ((s & 0x07) << 5);
  const bits = editSlotBits(s, p.effects.length);
  b[11] = bits & 0xff;
  b[12] = (bits >> 8) & 0xff;
}

/** Bitfield of slots the pedal flagged as holding an unknown effect. */
export function getInvalidSlotBits(p: Patch): number {
  return prm2Field(p, (b) => ((b[2] & 0xc0) >> 6) + ((b[3] & 0x0f) << 2), 3);
}

export function setInvalidSlotBits(p: Patch, bits: number): void {
  const b = p.prm2;
  if (b.length <= 3) return;
  b[2] = (b[2] & 0x3f) | ((bits & 0x03) << 6);
  b[3] = (b[3] & 0xf0) | ((bits & 0x3c) >> 2);
}

export function getRouting(p: Patch): number {
  return p.prm2.length >= 1 ? (p.prm2[p.prm2.length - 1] & 0xf0) >> 4 : 0;
}

/** Recompute the slot bitfields derived from effect IDs (preamp, BPM, line selector). */
export function updateDerivedSlotBits(p: Patch): void {
  const b = p.prm2;
  let preamp = 0;
  let bpm = 0;
  let lineSel = 0;
  p.effects.forEach((e, i) => {
    if (e.id >>> 24 === PREAMP_GROUP) preamp |= 1 << i;
    if (e.id === BPM_EFFECT_ID) bpm |= 1 << i;
    if (LINE_SEL_EFFECT_IDS.includes(e.id)) lineSel |= 1 << i;
  });
  if (b.length > 20) b[20] = ((preamp & 0x3f) << 1) | (b[20] & 0x81);
  if (b.length > 22) {
    b[21] = ((bpm & 0x0f) << 4) | (b[21] & 0x0f);
    b[22] = ((bpm & 0x30) >> 4) | (b[22] & 0x7c) | ((lineSel & 0x01) << 7);
  }
  if (b.length > 23) b[23] = ((lineSel & 0x3e) >> 1) | (b[23] & 0xe0);
}

// ------------------------------------------------------------------ empty patch

/** A patch with no effects, equivalent to what the pedal stores for an empty memory. */
export function createEmptyPatch(name = 'Empty', tempo = 120, volume = 100): Patch {
  const p: Patch = {
    version: 2,
    target: TARGET_MS_PLUS,
    headerUnknown: new Uint8Array(6),
    shortName: ''.padEnd(SHORT_NAME_LENGTH, ' '),
    effects: [
      { enabled: true, id: EMPTY_EFFECT_ID, params: new Array(EDTB_PARAM_WIDTHS.length).fill(0), tail: 0 },
    ],
    chunkOrder: ['TXJ1', 'TXE1', 'EDTB', 'PRM2', 'NAME'],
    otherChunks: [{ id: 'TXJ1', data: new Uint8Array(0) }],
    descriptionBytes: new Uint8Array(0),
    prm2: new Uint8Array(32),
    nameBytes: new Uint8Array(NAME_CHUNK_LENGTH),
    origin: null,
  };
  setName(p, name);
  setTempo(p, tempo);
  setVolume(p, volume);
  setEditSlot(p, 0);
  return p;
}

/** Effects that are real (not the id-0 placeholder of an empty patch). */
export function activeEffects(p: Patch): EffectSlot[] {
  return p.effects.filter((e) => e.id !== EMPTY_EFFECT_ID);
}

export function isEmptyPatch(p: Patch): boolean {
  return activeEffects(p).length === 0;
}
