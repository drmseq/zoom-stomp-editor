import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZoomDevice, RejectedMessageError, TimeoutError, type DeviceEvent } from '../../src/midi/ZoomDevice';
import { FakeZoomPedal, createFakeMidiAccess } from '../../src/testing/FakeZoomPedal';
import { openWebMidiTransport } from '../../src/midi/transport';
import { fromSevenBitBytes, toHex } from '../../src/midi/sysex';
import { getName, getTempo, parsePatch, serializePatch } from '../../src/patch/ptcf';
import { addEffect } from '../../src/patch/ops';
import { MS70CDRP } from '../../src/devices/ms70cdrp/profile';
import { fixture, fixtureSlots } from '../helpers/fixtures';

const ptcf = (d: Uint8Array) => toHex(d.subarray(0, d[4] | (d[5] << 8)));

async function setup(opts: ConstructorParameters<typeof FakeZoomPedal>[0] = {}) {
  const pedal = new FakeZoomPedal({ slots: fixtureSlots(), ...opts });
  const device = new ZoomDevice(pedal, { timeoutMs: 300 });
  await device.connect();
  return { pedal, device };
}

afterEach(() => vi.useRealTimers());

describe('ZoomDevice ↔ simulated pedal', () => {
  it('identifies the pedal and enables edit mode', async () => {
    const { pedal, device } = await setup();
    expect(device.info).toMatchObject({ firmware: '1.00', patchCount: 100, patchLength: 848, perBank: 10 });
    expect(device.info?.profile.name).toBe('MS-70CDR+');
    expect(pedal.editMode).toBe(true);
    expect(pedal.forbidden).toEqual([]);
  });

  it('reads the edit buffer and memory slots', async () => {
    const { device } = await setup({ currentSlot: 4 });
    expect(getName(parsePatch(await device.readCurrentPatch()))).toBe('Shimmer       Reverb+');
    expect(ptcf(await device.readSlot(0))).toBe(ptcf(fixture('slots/001.bin')));
    expect(ptcf(await device.readSlot(99))).toBe(ptcf(fixture('slots/100.bin')));
    await expect(device.readSlot(100)).rejects.toThrow(RangeError);
  });

  it('writes a slot and waits for the acknowledgement', async () => {
    const { pedal, device } = await setup();
    const p = addEffect(parsePatch(fixture('slots/081.bin')), MS70CDRP, 0, 0x06000011);
    const data = serializePatch(p, 848);
    await device.writeSlot(80, data);
    expect(toHex(pedal.slots[80])).toBe(toHex(data));
    expect(ptcf(await device.readSlot(80))).toBe(ptcf(data));
  });

  it('uploads a patch to the edit buffer', async () => {
    const { pedal, device } = await setup();
    await device.uploadCurrentPatch(fixture('slots/050.bin'));
    expect(ptcf(pedal.editBuffer)).toBe(ptcf(fixture('slots/050.bin')));
  });

  it('selects slots with bank select + program change and reads back the active slot', async () => {
    const { pedal, device } = await setup();
    await device.selectSlot(57);
    expect(pedal.currentSlot).toBe(57);
    expect(await device.readCurrentSlot()).toBe(57);
  });

  it('sends live parameter changes that the pedal applies', async () => {
    const { pedal, device } = await setup();
    device.setParam(1, 2, 42);
    device.setParam(0, 0, 0);
    await device.flushParams();
    expect(pedal.editPatch.effects[1].params[0]).toBe(42);
    expect(pedal.editPatch.effects[0].enabled).toBe(false);
    device.setTempo(133);
    expect(getTempo(pedal.editPatch)).toBe(133);
  });

  it('coalesces rapid knob moves but always delivers the final value', async () => {
    const { pedal, device } = await setup();
    vi.useFakeTimers();
    pedal.clearReceived();
    for (let v = 0; v <= 100; v++) device.setParam(2, 3, v);
    const paramMsgs = () => pedal.sysexWith(0x64, 0x20, 0x00, 0x02, 0x03);
    expect(paramMsgs()).toHaveLength(1); // first one immediately
    vi.advanceTimersByTime(30);
    const msgs = paramMsgs();
    expect(msgs.length).toBe(2);
    expect(fromSevenBitBytes(msgs[1].subarray(9, 14))).toBe(100);
    expect(pedal.editPatch.effects[2].params[1]).toBe(100);
  });

  it('turns pedal-side actions into events', async () => {
    const { pedal, device } = await setup();
    const events: DeviceEvent[] = [];
    device.on((e) => events.push(e));
    pedal.turnKnob(1, 3, 55);
    pedal.switchPatch(12);
    await Promise.resolve();
    await Promise.resolve();
    expect(events).toContainEqual({ type: 'param', slot: 1, param: 3, value: 55 });
    expect(events).toContainEqual({ type: 'patchSelected', slot: 12 });
  });

  it('does not report its own acknowledged changes as pedal events', async () => {
    const { device } = await setup();
    const events: DeviceEvent[] = [];
    device.on((e) => events.push(e));
    device.setParam(1, 2, 10);
    await new Promise((r) => setTimeout(r, 5));
    expect(events.filter((e) => e.type === 'param')).toEqual([]);
  });

  it('times out when the pedal does not answer', async () => {
    const { pedal, device } = await setup();
    pedal.silent = true;
    await expect(device.readCurrentPatch()).rejects.toThrow(TimeoutError);
    pedal.silent = false;
    // and recovers afterwards
    expect((await device.readCurrentPatch()).length).toBe(848);
  });

  it('refuses to send anything outside the allowlist', async () => {
    const { pedal, device } = await setup();
    expect(() => device.send(new Uint8Array([0xf0, 0x52, 0x00, 0x6e, 0x5b, 0xf7]))).toThrow(
      RejectedMessageError,
    );
    expect(device.rejectedCount).toBe(1);
    expect(pedal.received.some((m) => m[4] === 0x5b)).toBe(false);
    expect(device.log.at(-1)?.dir).toBe('rejected');
  });

  it('rejects unsupported devices', async () => {
    const pedal = new FakeZoomPedal({ profile: { ...MS70CDRP, modelId: 0x23 } });
    await expect(new ZoomDevice(pedal, { timeoutMs: 200 }).connect()).rejects.toThrow(/Unsupported/);
  });

  it('works through the Web MIDI transport', async () => {
    const pedal = new FakeZoomPedal({ slots: fixtureSlots() });
    const res = await openWebMidiTransport(async () => createFakeMidiAccess(pedal));
    if ('error' in res) throw new Error(res.error);
    const device = new ZoomDevice(res.transport, { timeoutMs: 300 });
    await device.connect();
    expect(getName(parsePatch(await device.readSlot(1)))).toBe('63 Spring     Reverb');
    await device.close();
    expect(pedal.editMode).toBe(false);
  });

  it('reports missing MIDI permission and missing pedal', async () => {
    const denied = await openWebMidiTransport(async () => {
      throw new Error('SecurityError');
    });
    expect('error' in denied && denied.error).toMatch(/denied/);
    const empty = await openWebMidiTransport(
      async () => ({ inputs: new Map(), outputs: new Map() }) as unknown as MIDIAccess,
    );
    expect('error' in empty && empty.error).toMatch(/No Zoom/);
  });
});
