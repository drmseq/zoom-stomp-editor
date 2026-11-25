import { describe, expect, it } from 'vitest';
import * as M from '../../src/midi/messages';
import { toHex, fromHex } from '../../src/midi/sysex';
import { fixture } from '../helpers/fixtures';

const D = 0x6e;
const hex = (u: Uint8Array) => toHex(u);

describe('message builders (golden bytes)', () => {
  it('builds the fixed requests', () => {
    expect(hex(M.identityRequest())).toBe('F0 7E 7F 06 01 F7');
    expect(hex(M.editModeOn(D))).toBe('F0 52 00 6E 50 F7');
    expect(hex(M.editModeOff(D))).toBe('F0 52 00 6E 51 F7');
    expect(hex(M.requestBankInfo(D))).toBe('F0 52 00 6E 44 F7');
    expect(hex(M.requestCurrentPatch(D))).toBe('F0 52 00 6E 64 13 F7');
    expect(hex(M.requestCurrentProgram(D))).toBe('F0 52 00 6E 33 F7');
  });

  it('addresses memory slots by bank and program', () => {
    expect(hex(M.requestSlot(D, 0, 10))).toBe('F0 52 00 6E 46 00 00 00 00 00 00 F7');
    expect(hex(M.requestSlot(D, 99, 10))).toBe('F0 52 00 6E 46 00 00 09 00 09 00 F7');
    expect(M.selectSlotMessages(42, 10).map(hex)).toEqual(['B0 00 00', 'B0 20 04', 'C0 02']);
  });

  it('encodes parameter values as five 7-bit bytes', () => {
    expect(hex(M.paramChange(D, 2, 4, 300))).toBe('F0 52 00 6E 64 20 00 02 04 2C 02 00 00 00 F7');
    expect(hex(M.paramChange(D, 0, 1, 0x06000011))).toBe('F0 52 00 6E 64 20 00 00 01 11 00 00 30 00 F7');
    expect(hex(M.setTempo(D, 120))).toBe('F0 52 00 6E 64 20 00 64 02 78 00 00 00 00 F7');
  });

  it('uploads the edit buffer as 28 + the same 7-bit payload the pedal uses in its own dump', () => {
    const raw = fixture('raw/current-patch.syx'); // F0 52 00 6E 64 12 01 50 06 <970> <crc5> F7
    const msg = M.uploadCurrentPatch(D, fixture('current.bin'), 848);
    expect(hex(msg.subarray(0, 5))).toBe('F0 52 00 6E 28');
    expect(msg.length).toBe(5 + 970 + 1);
    expect(hex(msg.subarray(5, 975))).toBe(hex(raw.subarray(9, 979)));
  });

  it('builds a slot write with bank/program/length header and CRC', () => {
    const raw = fixture('raw/slot-001.syx');
    const dump = M.parseIncoming(raw, D);
    if (dump.kind !== 'slotDump') throw new Error('fixture is not a slot dump');
    const msg = M.writeSlot(D, 99, 10, dump.data, 848);
    expect(hex(msg.subarray(0, 13))).toBe('F0 52 00 6E 45 00 00 09 00 09 00 50 06');
    expect(msg.length).toBe(989);
    // Same payload + CRC as the pedal's own dump of that data
    expect(hex(msg.subarray(13))).toBe(hex(raw.subarray(13)));
  });

  it('refuses patch data longer than the pedal holds', () => {
    expect(() => M.uploadCurrentPatch(D, new Uint8Array(900), 848)).toThrow();
  });
});

describe('parseIncoming', () => {
  it('parses the identity reply', () => {
    expect(M.parseIncoming(fixture('raw/identity.syx'), D)).toEqual({
      kind: 'identity',
      familyId: 0x6e,
      modelId: 0x26,
      firmware: '1.00',
    });
  });

  it('parses bank info', () => {
    expect(M.parseIncoming(fixture('raw/bank-info.syx'), D)).toEqual({
      kind: 'bankInfo',
      patchCount: 100,
      patchLength: 848,
      perBank: 10,
    });
  });

  it('parses current-patch and slot dumps and checks their CRC', () => {
    const cur = M.parseIncoming(fixture('raw/current-patch.syx'), D);
    expect(cur.kind).toBe('currentPatch');
    if (cur.kind === 'currentPatch') {
      expect(cur.crcOk).toBe(true);
      expect(toHex(cur.data)).toBe(toHex(fixture('current.bin')));
    }
    const slot = M.parseIncoming(fixture('raw/slot-001.syx'), D);
    expect(slot).toMatchObject({ kind: 'slotDump', bank: 0, program: 0, crcOk: true });
    // Bytes after the PTCF chunk are stale buffer contents and differ between reads;
    // the PTCF chunk itself (first `length` bytes) is identical.
    if (slot.kind === 'slotDump') {
      const ref = fixture('slots/001.bin');
      const len = ref[4] | (ref[5] << 8);
      expect(toHex(slot.data.subarray(0, len))).toBe(toHex(ref.subarray(0, len)));
    }
  });

  it('flags a corrupted dump', () => {
    const raw = fixture('raw/current-patch.syx').slice();
    raw[100] ^= 0x01;
    const m = M.parseIncoming(raw, D);
    expect(m.kind === 'currentPatch' && m.crcOk).toBe(false);
  });

  it('distinguishes knob turns, acks, tempo, slot select, name edits and patch changes', () => {
    expect(M.parseIncoming(fromHex('F0 52 00 6E 64 20 00 01 03 0A 00 00 00 00 F7'), D)).toEqual({
      kind: 'param',
      slot: 1,
      param: 3,
      value: 10,
      accepted: false,
    });
    expect(M.parseIncoming(fromHex('F0 52 00 6E 64 20 01 01 03 0A 00 00 00 00 F7'), D)).toMatchObject({
      accepted: true,
    });
    expect(M.parseIncoming(fromHex('F0 52 00 6E 64 20 00 64 02 78 00 00 00 00 F7'), D)).toEqual({
      kind: 'tempo',
      bpm: 120,
    });
    expect(M.parseIncoming(fromHex('F0 52 00 6E 64 20 00 64 01 03 00 00 00 00 F7'), D)).toEqual({
      kind: 'effectSelected',
      slot: 3,
    });
    expect(M.parseIncoming(fromHex('F0 52 00 6E 64 20 00 5F 02 41 00 00 00 00 F7'), D)).toEqual({
      kind: 'nameChar',
      index: 2,
      char: 0x41,
    });
    expect(M.parseIncoming(fromHex('F0 52 00 6E 64 26 00 00 05 00 09 00 F7'), D)).toEqual({
      kind: 'bankProgram',
      bank: 5,
      program: 9,
    });
    expect(M.parseIncoming(fromHex('F0 52 00 6E 00 00 F7'), D)).toEqual({ kind: 'ack' });
    expect(M.parseIncoming(fromHex('C0 08'), D)).toEqual({ kind: 'programChange', program: 8 });
    expect(M.parseIncoming(fromHex('B0 20 09'), D)).toEqual({ kind: 'bankSelect', msb: false, value: 9 });
    expect(M.parseIncoming(fromHex('F0 52 00 58 64 20 00 F7'), D).kind).toBe('unknown');
  });
});

describe('outgoing allowlist', () => {
  const allowed = [
    M.identityRequest(),
    M.editModeOn(D),
    M.editModeOff(D),
    M.requestBankInfo(D),
    M.requestCurrentPatch(D),
    M.requestCurrentProgram(D),
    M.requestSlot(D, 57, 10),
    M.paramChange(D, 5, 13, 4095),
    M.setTempo(D, 250),
    M.selectEffectSlot(D, 2),
    M.uploadCurrentPatch(D, fixture('current.bin'), 848),
    M.writeSlot(D, 99, 10, fixture('slots/001.bin'), 848),
    ...M.selectSlotMessages(99, 10),
  ];

  it.each(allowed.map((m) => [toHex(m.subarray(0, 12)), m]))('allows builder output %s', (_, m) => {
    expect(M.isAllowedOutgoing(m as Uint8Array, D)).toBe(true);
  });

  const forbidden: [string, string][] = [
    ['firmware update mode', 'F0 52 00 6E 01 F7'],
    ['factory reset', 'F0 52 00 6E 5B F7'],
    ['file API', 'F0 52 00 6E 60 05 00 F7'],
    ['undocumented move (freezes pedal)', 'F0 52 00 6E 64 20 00 64 09 0B 00 00 00 00 F7'],
    ['undocumented delete', 'F0 52 00 6E 64 20 00 64 6E 03 00 00 00 00 F7'],
    ['effect slot out of range', 'F0 52 00 6E 64 20 00 06 02 00 00 00 00 00 F7'],
    ['wrong device id', 'F0 52 00 58 50 F7'],
    ['other manufacturer', 'F0 41 10 42 12 F7'],
    ['data byte ≥ 0x80', 'F0 52 00 6E 64 20 00 00 02 80 00 00 00 00 F7'],
    ['missing F7', 'F0 52 00 6E 50'],
    ['truncated patch upload', 'F0 52 00 6E 28 00 50 54 43 46 00 00 F7'],
    ['64 12 upload form (ignored by fw 1.00)', 'F0 52 00 6E 64 12 01 50 06 00 50 54 43 46 00 00 F7'],
    ['note on', '90 40 7F'],
    ['arbitrary CC', 'B0 07 64'],
    ['program change on channel 2', 'C1 01'],
    ['empty', ''],
  ];

  it.each(forbidden)('rejects %s', (_, h) => {
    expect(M.isAllowedOutgoing(fromHex(h), D)).toBe(false);
  });
});
