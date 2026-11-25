/**
 * Builders and parsers for every MIDI message this editor exchanges with a Zoom
 * MS Plus pedal, plus the outgoing-message allowlist.
 *
 * Protocol knowledge from zoom-explorer (MIT, © Thomas Hammer) and verified on an
 * MS-70CDR+ (fw 1.00). See THIRD_PARTY_NOTICES.md.
 *
 * Outgoing SysEx that is not produced by a builder in this file is refused by
 * {@link isAllowedOutgoing}. In particular the editor never sends:
 *   01        firmware update mode
 *   5B        factory reset (wipes all patches)
 *   60 xx     file API
 *   64 20 00 64 09/6E/46/...  undocumented structural commands (some freeze the pedal)
 */
import { eight2seven, fromSevenBitBytes, seven2eight, toSevenBitBytes, zoomCrc5 } from './sysex';

export const ZOOM_MANUFACTURER_ID = 0x52;
/** Pseudo effect slot used for patch-global settings in `64 20 00` messages. */
export const GLOBAL_SLOT = 0x64;
export const GLOBAL_PARAM_CURRENT_EFFECT = 0x01;
export const GLOBAL_PARAM_TEMPO = 0x02;
export const NAME_CHAR_SLOT = 0x5f;
/** The number of effect slots that may appear in a `64 20 00` parameter message. */
export const MAX_EFFECT_SLOTS = 6;

const header = (deviceId: number) => [0xf0, ZOOM_MANUFACTURER_ID, 0x00, deviceId];
const sx = (deviceId: number, ...body: number[]) => new Uint8Array([...header(deviceId), ...body, 0xf7]);

// ---------------------------------------------------------------- builders

export const identityRequest = () => new Uint8Array([0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7]);
export const editModeOn = (d: number) => sx(d, 0x50);
export const editModeOff = (d: number) => sx(d, 0x51);
export const requestBankInfo = (d: number) => sx(d, 0x44);
export const requestCurrentPatch = (d: number) => sx(d, 0x64, 0x13);
/** Pedal answers with bank select CC0/CC32 + program change for the active memory slot. */
export const requestCurrentProgram = (d: number) => sx(d, 0x33);

export function requestSlot(d: number, slot: number, perBank: number): Uint8Array {
  const [bank, program] = slotToBankProgram(slot, perBank);
  return sx(d, 0x46, 0x00, 0x00, ...toSevenBitBytes(bank, 2), ...toSevenBitBytes(program, 2));
}

/**
 * Upload 8-bit patch data (padded to patchLength) to the pedal's edit buffer:
 *   F0 52 00 6E 28 <7-bit packed patch> F7
 * (no length, no CRC). MS Plus firmware 1.00 silently ignores the `64 12 01 …` form that
 * it uses for its own dumps; `28` is what zoom-explorer sends to MS Plus pedals.
 */
export function uploadCurrentPatch(d: number, data: Uint8Array, patchLength: number): Uint8Array {
  return sx(d, 0x28, ...eight2seven(pad(data, patchLength)));
}

/** Length of a patch of `length8` bytes after 7-bit packing. */
export const packedLength = (length8: number) => length8 + Math.ceil(length8 / 7);

/** Store 8-bit patch data (padded to patchLength) into a memory slot. */
export function writeSlot(
  d: number,
  slot: number,
  perBank: number,
  data: Uint8Array,
  patchLength: number,
): Uint8Array {
  const [bank, program] = slotToBankProgram(slot, perBank);
  const padded = pad(data, patchLength);
  return sx(
    d,
    0x45,
    0x00,
    0x00,
    ...toSevenBitBytes(bank, 2),
    ...toSevenBitBytes(program, 2),
    ...toSevenBitBytes(padded.length, 2),
    ...eight2seven(padded),
    ...zoomCrc5(padded),
  );
}

/**
 * Change one parameter of the effect in `slot` of the edit buffer.
 * param 0 = on/off, param 1 = effect type ID, param 2.. = knobs.
 */
export function paramChange(d: number, slot: number, param: number, value: number): Uint8Array {
  return sx(d, 0x64, 0x20, 0x00, slot, param, ...toSevenBitBytes(value, 5));
}

export const setTempo = (d: number, bpm: number) => paramChange(d, GLOBAL_SLOT, GLOBAL_PARAM_TEMPO, bpm);
export const selectEffectSlot = (d: number, slot: number) =>
  paramChange(d, GLOBAL_SLOT, GLOBAL_PARAM_CURRENT_EFFECT, slot);

/** Bank select (CC0 = 0, CC32 = bank) followed by program change, on channel 1. */
export function selectSlotMessages(slot: number, perBank: number): Uint8Array[] {
  const [bank, program] = slotToBankProgram(slot, perBank);
  return [
    new Uint8Array([0xb0, 0x00, 0x00]),
    new Uint8Array([0xb0, 0x20, bank & 0x7f]),
    new Uint8Array([0xc0, program & 0x7f]),
  ];
}

export function slotToBankProgram(slot: number, perBank: number): [bank: number, program: number] {
  return [Math.floor(slot / perBank), slot % perBank];
}

function pad(data: Uint8Array, length: number): Uint8Array {
  if (data.length > length)
    throw new Error(`Patch data (${data.length} bytes) exceeds patch length ${length}`);
  const out = new Uint8Array(length);
  out.set(data);
  return out;
}

// ---------------------------------------------------------------- parsers

export type Incoming =
  | { kind: 'identity'; familyId: number; modelId: number; firmware: string }
  | { kind: 'bankInfo'; patchCount: number; patchLength: number; perBank: number }
  | { kind: 'currentPatch'; data: Uint8Array; crcOk: boolean }
  | { kind: 'slotDump'; slot: number; bank: number; program: number; data: Uint8Array; crcOk: boolean }
  | { kind: 'param'; slot: number; param: number; value: number; accepted: boolean }
  | { kind: 'tempo'; bpm: number }
  | { kind: 'effectSelected'; slot: number }
  | { kind: 'nameChar'; index: number; char: number }
  | { kind: 'bankProgram'; bank: number; program: number }
  | { kind: 'ack' }
  | { kind: 'bankSelect'; msb: boolean; value: number }
  | { kind: 'programChange'; program: number }
  | { kind: 'unknown'; data: Uint8Array };

function isZoom(data: Uint8Array, d: number) {
  return (
    data.length >= 6 &&
    data[0] === 0xf0 &&
    data[1] === ZOOM_MANUFACTURER_ID &&
    data[2] === 0x00 &&
    data[3] === d
  );
}

function match(data: Uint8Array, offset: number, bytes: number[]) {
  if (data.length < offset + bytes.length) return false;
  return bytes.every((b, i) => data[offset + i] === b);
}

/**
 * Decode the payload of a patch dump: 7-bit data followed by a 5-byte CRC.
 * `start` is the index of the first 7-bit data byte, `length8` the unpacked length.
 */
function decodeDump(data: Uint8Array, start: number, length8: number): { data: Uint8Array; crcOk: boolean } {
  const len7 = length8 + Math.ceil(length8 / 7);
  const seven = data.subarray(start, start + len7);
  const eight = seven2eight(seven).subarray(0, length8);
  const crc = data.subarray(start + len7, start + len7 + 5);
  const expected = zoomCrc5(eight);
  const crcOk = crc.length === 5 && crc.every((b, i) => b === expected[i]);
  return { data: new Uint8Array(eight), crcOk };
}

export function parseIncoming(data: Uint8Array, d: number): Incoming {
  const status = data[0];
  if ((status & 0xf0) === 0xb0 && (data[1] === 0x00 || data[1] === 0x20))
    return { kind: 'bankSelect', msb: data[1] === 0x00, value: data[2] };
  if ((status & 0xf0) === 0xc0) return { kind: 'programChange', program: data[1] };

  if (
    match(data, 0, [0xf0, 0x7e]) &&
    data[3] === 0x06 &&
    data[4] === 0x02 &&
    data[5] === ZOOM_MANUFACTURER_ID
  ) {
    const firmware = String.fromCharCode(...data.subarray(10, data.length - 1)).replace(/\0/g, '');
    return { kind: 'identity', familyId: data[6], modelId: data[8], firmware };
  }
  if (!isZoom(data, d)) return { kind: 'unknown', data };

  const body = 4;
  if (match(data, body, [0x00, 0x00]) && data.length === 7) return { kind: 'ack' };
  if (data[body] === 0x43)
    return {
      kind: 'bankInfo',
      patchCount: fromSevenBitBytes(data.subarray(5, 7)),
      patchLength: fromSevenBitBytes(data.subarray(7, 9)),
      perBank: fromSevenBitBytes(data.subarray(11, 13)),
    };
  if (match(data, body, [0x64, 0x12, 0x01])) {
    const length8 = fromSevenBitBytes(data.subarray(7, 9));
    return { kind: 'currentPatch', ...decodeDump(data, 9, length8) };
  }
  if (match(data, body, [0x45, 0x00, 0x00]) && data.length > 20) {
    const bank = fromSevenBitBytes(data.subarray(7, 9));
    const program = fromSevenBitBytes(data.subarray(9, 11));
    const length8 = fromSevenBitBytes(data.subarray(11, 13));
    return { kind: 'slotDump', slot: -1, bank, program, ...decodeDump(data, 13, length8) };
  }
  if (match(data, body, [0x64, 0x20]) && (data[6] === 0x00 || data[6] === 0x01)) {
    const slot = data[7];
    const param = data[8];
    const value = fromSevenBitBytes(data.subarray(9, data.length - 1).subarray(0, 5));
    if (data[6] === 0x00 && slot === GLOBAL_SLOT && param === GLOBAL_PARAM_TEMPO)
      return { kind: 'tempo', bpm: value };
    if (data[6] === 0x00 && slot === GLOBAL_SLOT && param === GLOBAL_PARAM_CURRENT_EFFECT)
      return { kind: 'effectSelected', slot: value };
    if (data[6] === 0x00 && slot === NAME_CHAR_SLOT) return { kind: 'nameChar', index: param, char: data[9] };
    if (slot < MAX_EFFECT_SLOTS) return { kind: 'param', slot, param, value, accepted: data[6] === 0x01 };
  }
  if (match(data, body, [0x64, 0x26, 0x00, 0x00]))
    return {
      kind: 'bankProgram',
      bank: fromSevenBitBytes(data.subarray(8, 10)),
      program: fromSevenBitBytes(data.subarray(10, 12)),
    };
  return { kind: 'unknown', data };
}

// ---------------------------------------------------------------- allowlist

/**
 * Returns true only for messages that one of the builders above can produce.
 * The transport refuses to send anything else, so a bug elsewhere can never
 * put the pedal into firmware mode, factory-reset it, or touch its file system.
 */
export function isAllowedOutgoing(data: Uint8Array, d: number): boolean {
  if (data.length === 0) return false;
  const status = data[0];
  // Bank select and program change on channel 1 only.
  if (status === 0xb0) return data.length === 3 && (data[1] === 0x00 || data[1] === 0x20) && data[2] < 0x80;
  if (status === 0xc0) return data.length === 2 && data[1] < 0x80;
  if (status !== 0xf0) return false;
  if (data[data.length - 1] !== 0xf7) return false;
  for (let i = 1; i < data.length - 1; i++) if (data[i] > 0x7f) return false;

  if (match(data, 0, [0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7]) && data.length === 6) return true;
  if (!isZoom(data, d)) return false;

  const b = data.subarray(4, data.length - 1); // body without header / F7
  if (b.length === 1 && (b[0] === 0x50 || b[0] === 0x51 || b[0] === 0x44 || b[0] === 0x33)) return true;
  if (b.length === 2 && b[0] === 0x64 && b[1] === 0x13) return true;
  if (b.length === 7 && match(b, 0, [0x46, 0x00, 0x00])) return true;
  if (b.length === 10 && match(b, 0, [0x64, 0x20, 0x00])) {
    const slot = b[3];
    const param = b[4];
    if (slot < MAX_EFFECT_SLOTS) return true;
    if (slot === GLOBAL_SLOT && (param === GLOBAL_PARAM_TEMPO || param === GLOBAL_PARAM_CURRENT_EFFECT))
      return true;
    return false;
  }
  // Edit-buffer upload: 28 + a whole 7-bit packed patch (MS Plus patches are 848 bytes → 970).
  if (b[0] === 0x28)
    return (
      b.length - 1 >= packedLength(512) && b.length - 1 <= packedLength(1024) && (b.length - 1) % 8 !== 1
    );
  if (match(b, 0, [0x45, 0x00, 0x00]) && b.length > 14) {
    const len8 = fromSevenBitBytes(b.subarray(7, 9));
    return b.length === 9 + len8 + Math.ceil(len8 / 7) + 5;
  }
  return false;
}
