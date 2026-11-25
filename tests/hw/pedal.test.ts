/**
 * Hardware-in-the-loop tests against a real MS-70CDR+ on USB.
 *
 *   npm run test:hw        (sets ZOOM_HW=1; skipped otherwise)
 *
 * Safety rules:
 *  - memory 100 is the only memory written; its contents are backed up first and restored
 *    afterwards (also on failure), and the result is verified;
 *  - before touching the edit buffer the pedal is switched to memory 100, so even with the
 *    pedal's AUTO SAVE on no other memory can change;
 *  - the originally selected memory is re-selected at the end.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openJzzTransport } from '../../scripts/lib/jzz-transport';
import { ZoomDevice } from '../../src/midi/ZoomDevice';
import {
  buildPatch,
  createEmptyPatch,
  getName,
  getTempo,
  parsePatch,
  serializePatch,
  setTempo,
} from '../../src/patch/ptcf';
import { addEffect, moveEffect, rename } from '../../src/patch/ops';
import { MS70CDRP } from '../../src/devices/ms70cdrp/profile';
import { backupToJson, parseBackupFile } from '../../src/library/backup';
import { toHex } from '../../src/midi/sysex';

const ENABLED = process.env.ZOOM_HW === '1';
const SCRATCH = 99; // memory 100
/**
 * A slot dump is always 848 bytes, but only the PTCF chunk is the stored patch: the rest is
 * whatever an earlier read left in the pedal's transfer buffer. Reading the longest factory
 * patch (memory 078, 464 bytes) right before a dump makes that tail deterministic, so dumps
 * taken this way can be compared in full (verified: 0 differing bytes across unrelated reads).
 */
const CONDITIONING_SLOT = 77;
const fullHex = (d: Uint8Array) => toHex(d);
const ptcf = (d: Uint8Array) => toHex(d.subarray(0, d[4] | (d[5] << 8)));
const settle = (ms = 250) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!ENABLED)('real MS-70CDR+', () => {
  let device: ZoomDevice;
  let originalSlot = 0;
  let scratchBackup: Uint8Array;
  let preRunDump: Uint8Array;
  const conditionedDump = async (slot: number) => {
    await device.readSlot(CONDITIONING_SLOT);
    return device.readSlot(slot);
  };

  beforeAll(async () => {
    device = new ZoomDevice(await openJzzTransport(), { timeoutMs: 3000 });
    await device.connect();
    originalSlot = await device.readCurrentSlot();
    scratchBackup = await device.readSlot(SCRATCH);
    preRunDump = await conditionedDump(SCRATCH);
    await device.selectSlot(SCRATCH);
    await settle(400);
  });

  afterAll(async () => {
    if (!device) return;
    try {
      await device.writeSlot(SCRATCH, scratchBackup);
      const after = await device.readSlot(SCRATCH);
      console.log(
        `memory 100 restored: PTCF ${ptcf(after) === ptcf(scratchBackup) ? 'identical' : 'DIFFERENT'}`,
      );
      await device.selectSlot(originalSlot);
      await settle(300);
    } finally {
      await device.close();
      setTimeout(() => process.exit(0), 300).unref?.();
    }
  });

  it('identifies itself', () => {
    expect(device.info).toMatchObject({ patchCount: 100, patchLength: 848, perBank: 10 });
    expect(device.info?.profile.name).toBe('MS-70CDR+');
  });

  it('is on memory 100 and reads its edit buffer', async () => {
    expect(await device.readCurrentSlot()).toBe(SCRATCH);
    const cur = await device.readCurrentPatch();
    expect(ptcf(cur)).toBe(ptcf(scratchBackup));
  });

  it('replaces the edit buffer with an uploaded patch (message 28)', async () => {
    const base = addEffect(createEmptyPatch('HW TEST'), MS70CDRP, 0, 0x06000011); // one Chorus
    await device.uploadCurrentPatch(serializePatch(base, 848));
    await settle(400);
    const back = parsePatch(await device.readCurrentPatch());
    expect(back.effects.map((e) => e.id)).toEqual([0x06000011]);
    expect(getName(back)).toBe('HW TEST');
  });

  it('applies live parameter, bypass and tempo changes', async () => {
    device.setParam(0, 2, 77); // Chorus Depth
    device.setParam(0, 0, 0); // bypass
    device.setTempo(133);
    await device.flushParams();
    await settle(300);
    const after = parsePatch(await device.readCurrentPatch());
    expect(after.effects[0].params[0]).toBe(77);
    expect(after.effects[0].enabled).toBe(false);
    expect(getTempo(after)).toBe(133);
  });

  it('changes an effect type live (param 1)', async () => {
    const slot = 0;
    device.setParam(slot, 1, 0x06000020); // Chorus → Clone Chorus
    await device.flushParams();
    await settle(400);
    const q = parsePatch(await device.readCurrentPatch());
    expect(q.effects[slot].id).toBe(0x06000020);
  });

  it('accepts structural edits uploaded to the edit buffer exactly as sent', async () => {
    let p = parsePatch(await device.readCurrentPatch());
    p = addEffect(p, MS70CDRP, 1, 0x08000011); // Delay
    p = addEffect(p, MS70CDRP, 2, 0x09000061); // Hall
    p = moveEffect(p, 2, 0);
    p = rename(p, 'HW TEST');
    setTempo(p, 99);
    await device.uploadCurrentPatch(serializePatch(p, 848));
    await settle(400);
    const back = parsePatch(await device.readCurrentPatch());
    expect(toHex(buildPatch(back))).toBe(toHex(buildPatch(p)));
    expect(getName(back)).toBe('HW TEST');
  });

  it('backup file → change memory 100 → restore from the file gives a byte-identical dump', async () => {
    // 1. back up memory 100 into the real backup file format
    const json = backupToJson({
      device: 'MS-70CDR+',
      createdAt: new Date().toISOString(),
      patchLength: 848,
      slots: [{ slot: SCRATCH, name: getName(parsePatch(scratchBackup)), data: scratchBackup }],
    });
    // 2. change memory 100
    const p = rename(parsePatch(await device.readCurrentPatch()), 'HW SAVE TEST');
    const data = serializePatch(p, 848);
    await device.writeSlot(SCRATCH, data);
    expect(ptcf(await device.readSlot(SCRATCH))).toBe(ptcf(data));
    expect(ptcf(await device.readSlot(SCRATCH))).not.toBe(ptcf(scratchBackup));
    // 3. restore from the file and compare the full 848-byte dump
    const restoredFile = parseBackupFile(json, { device: 'MS-70CDR+', patchLength: 848, perBank: 10 });
    await device.writeSlot(restoredFile.slots[0].slot, restoredFile.slots[0].data);
    expect(fullHex(await conditionedDump(SCRATCH))).toBe(fullHex(preRunDump));
  });

  it('restores memory 100 to its factory preset from the bundled factory bank', async () => {
    const factory = await MS70CDRP.loadFactoryBank!();
    await device.writeSlot(
      SCRATCH,
      serializePatch(rename(parsePatch(factory.slots[SCRATCH]), 'NOT FACTORY'), 848),
    );
    expect(getName(parsePatch(await device.readSlot(SCRATCH)))).toBe('NOT FACTORY');
    await device.writeSlot(SCRATCH, factory.slots[SCRATCH]);
    expect(ptcf(await device.readSlot(SCRATCH))).toBe(ptcf(factory.slots[SCRATCH]));
  });

  it('leaves memory 100 with a post-run dump byte-identical to the pre-run dump (all 848 bytes)', async () => {
    await device.writeSlot(SCRATCH, scratchBackup);
    await device.selectSlot(SCRATCH); // reload the stored patch, dropping the edit-buffer test edits
    await settle(400);
    expect(fullHex(await conditionedDump(SCRATCH))).toBe(fullHex(preRunDump));
  });

  it('never sent a message outside the allowlist', () => {
    expect(device.rejectedCount).toBe(0);
  });
});
