import { describe, expect, it } from 'vitest';
import {
  bytesEqual,
  crc32,
  eight2seven,
  fromHex,
  fromSevenBitBytes,
  seven2eight,
  toHex,
  toSevenBitBytes,
  zoomCrc5,
} from '../../src/midi/sysex';
import { fixture } from '../helpers/fixtures';

describe('7/8-bit packing', () => {
  it('packs a 7-byte block behind one high-bit byte (first byte → bit 6)', () => {
    const eight = new Uint8Array([0x80, 0x01, 0xff, 0x00, 0x00, 0x00, 0x81]);
    expect(toHex(eight2seven(eight))).toBe('51 00 01 7F 00 00 00 01');
  });

  it('round-trips random data of every length 0..64', () => {
    for (let len = 0; len <= 64; len++) {
      const data = new Uint8Array(len).map(() => Math.floor(Math.random() * 256));
      const seven = eight2seven(data);
      expect(seven.length).toBe(len + Math.ceil(len / 7));
      expect(seven.every((b) => b < 0x80)).toBe(true);
      expect(bytesEqual(seven2eight(seven), data)).toBe(true);
    }
  });

  it('splits integers into 7-bit groups LSB first', () => {
    expect(toSevenBitBytes(848, 2)).toEqual([0x50, 0x06]);
    expect(toSevenBitBytes(0x07000f00, 5)).toEqual([0x00, 0x1e, 0x00, 0x38, 0x00]);
    expect(fromSevenBitBytes([0x50, 0x06])).toBe(848);
    expect(fromSevenBitBytes(toSevenBitBytes(0x1fffffff, 5))).toBe(0x1fffffff);
  });

  it('hex helpers are inverse', () => {
    expect(toHex(fromHex('f0 7e 7f 06 01 f7'))).toBe('F0 7E 7F 06 01 F7');
  });
});

describe('CRC', () => {
  it('computes standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('matches the 5-byte CRC the real pedal appended to a patch dump', () => {
    const raw = fixture('raw/current-patch.syx');
    const data = fixture('current.bin');
    const crcFromPedal = raw.subarray(raw.length - 6, raw.length - 1);
    expect(toHex(zoomCrc5(data))).toBe(toHex(crcFromPedal));
  });
});
