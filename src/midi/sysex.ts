/**
 * Low-level SysEx helpers for Zoom MS Plus pedals.
 *
 * 7/8-bit packing and the CRC layout follow zoom-explorer (MIT, © Thomas Hammer),
 * https://github.com/thammer/zoom-explorer — see THIRD_PARTY_NOTICES.md.
 */

let crcTable: Uint32Array | null = null;

function buildCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}

/** Standard CRC-32 (IEEE 802.3), as used by zlib. */
export function crc32(data: Uint8Array): number {
  if (crcTable === null) crcTable = buildCrcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ data[i]) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * The 5-byte CRC appended to MS Plus patch dumps: the CRC-32 of the unpacked
 * (8-bit) patch data *without* the final XOR, split into 7-bit groups, LSB first.
 */
export function zoomCrc5(eightBitData: Uint8Array): Uint8Array {
  const crc = (crc32(eightBitData) ^ 0xffffffff) >>> 0;
  return new Uint8Array([
    crc & 0x7f,
    (crc >>> 7) & 0x7f,
    (crc >>> 14) & 0x7f,
    (crc >>> 21) & 0x7f,
    (crc >>> 28) & 0x0f,
  ]);
}

/**
 * Pack 8-bit data into MIDI-safe 7-bit bytes. Every block of up to 7 data bytes
 * is preceded by one byte holding their high bits (first data byte → bit 6).
 */
export function eight2seven(eight: Uint8Array): Uint8Array {
  const out = new Uint8Array(eight.length + Math.ceil(eight.length / 7));
  let o = 0;
  for (let i = 0; i < eight.length; i += 7) {
    const highIndex = o++;
    let high = 0;
    for (let j = 0; j < 7 && i + j < eight.length; j++) {
      const b = eight[i + j];
      high |= ((b & 0x80) >> 7) << (6 - j);
      out[o++] = b & 0x7f;
    }
    out[highIndex] = high;
  }
  return out;
}

/** Inverse of {@link eight2seven}. */
export function seven2eight(seven: Uint8Array): Uint8Array {
  const blocks = Math.floor(seven.length / 8);
  const rem = seven.length % 8;
  const out = new Uint8Array(blocks * 7 + (rem < 2 ? 0 : rem - 1));
  let o = 0;
  for (let i = 0; i < seven.length; i += 8) {
    const high = seven[i];
    for (let j = 1; j < 8 && i + j < seven.length; j++) {
      out[o++] = (seven[i + j] & 0x7f) | (((high >> (7 - j)) & 1) << 7);
    }
  }
  return out;
}

/** Split a non-negative integer into `count` 7-bit bytes, LSB first. */
export function toSevenBitBytes(value: number, count: number): number[] {
  const bytes: number[] = [];
  let v = value >>> 0;
  for (let i = 0; i < count; i++) {
    bytes.push(v & 0x7f);
    v = v >>> 7;
  }
  return bytes;
}

/** Combine 7-bit bytes (LSB first) into an integer. */
export function fromSevenBitBytes(bytes: ArrayLike<number>): number {
  let v = 0;
  for (let i = bytes.length - 1; i >= 0; i--) v = v * 128 + (bytes[i] & 0x7f);
  return v;
}

export function toHex(data: ArrayLike<number>): string {
  return Array.from(data, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
}

export function fromHex(hex: string): Uint8Array {
  const parts = hex.trim().split(/\s+/).filter(Boolean);
  return new Uint8Array(parts.map((p) => parseInt(p, 16)));
}

export function bytesEqual(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
