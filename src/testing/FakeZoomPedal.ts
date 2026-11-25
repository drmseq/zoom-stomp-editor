/**
 * A simulated MS-70CDR+ that speaks the same SysEx protocol as the real pedal.
 * Used by unit/integration/component tests, the Playwright e2e tests and the
 * in-browser demo mode (?demo). It records everything the host sends, and flags
 * any message outside the allowlist.
 */
import * as M from '../midi/messages';
import type { MessageListener, MidiTransport } from '../midi/transport';
import { eight2seven, fromSevenBitBytes, seven2eight, toSevenBitBytes, zoomCrc5 } from '../midi/sysex';
import { MS70CDRP } from '../devices/ms70cdrp/profile';
import type { DeviceProfile } from '../devices/types';
import { createEmptyPatch, parsePatch, serializePatch, setTempo, type Patch } from '../patch/ptcf';
import { replaceEffect, setEnabled, setParam } from '../patch/ops';

export interface FakePedalOptions {
  slots?: Uint8Array[];
  firmware?: string;
  currentSlot?: number;
  /** Reply latency in ms (0 = next microtask). */
  latencyMs?: number;
  profile?: DeviceProfile;
  /** Simulate a pedal that ignores requests (for timeout tests). */
  silent?: boolean;
}

const D = 0x6e;

export class FakeZoomPedal implements MidiTransport {
  readonly name = 'Fake ZOOM MS Plus Series';
  readonly profile: DeviceProfile;
  slots: Uint8Array[];
  editBuffer: Uint8Array;
  currentSlot: number;
  editMode = false;
  silent: boolean;
  /** Every message received from the host, in order. */
  readonly received: Uint8Array[] = [];
  /** Messages received that are not on the allowlist (must stay empty). */
  readonly forbidden: Uint8Array[] = [];
  private listeners = new Set<MessageListener>();
  private readonly firmware: string;
  private readonly latencyMs: number;
  readonly patchLength: number;

  constructor(opts: FakePedalOptions = {}) {
    this.profile = opts.profile ?? MS70CDRP;
    this.patchLength = this.profile.patchLength;
    this.slots =
      opts.slots?.map((s) => s.slice()) ??
      Array.from({ length: this.profile.patchCount }, () =>
        serializePatch(createEmptyPatch(), this.patchLength),
      );
    this.firmware = opts.firmware ?? '1.00';
    this.currentSlot = opts.currentSlot ?? 0;
    this.editBuffer = this.slots[this.currentSlot].slice();
    this.latencyMs = opts.latencyMs ?? 0;
    this.silent = opts.silent ?? false;
  }

  // ---------------------------------------------------------------- MidiTransport

  send(data: Uint8Array): void {
    const msg = new Uint8Array(data);
    this.received.push(msg);
    if (!M.isAllowedOutgoing(msg, D)) {
      this.forbidden.push(msg);
      return;
    }
    if (!this.silent) this.handle(msg);
  }

  onMessage(listener: MessageListener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  close() {
    this.listeners.clear();
  }

  // ---------------------------------------------------------------- helpers for tests

  get editPatch(): Patch {
    return parsePatch(this.editBuffer);
  }

  /** Simulate turning a knob on the pedal (pedal → host message). */
  turnKnob(slot: number, param: number, value: number) {
    this.applyParam(slot, param, value);
    this.reply(M.paramChange(D, slot, param, value));
  }

  /** Simulate switching patches with the footswitches. */
  switchPatch(slot: number) {
    this.load(slot);
    const [bank, program] = M.slotToBankProgram(slot, this.profile.perBank);
    this.reply(
      new Uint8Array([
        0xf0,
        0x52,
        0x00,
        D,
        0x64,
        0x26,
        0x00,
        0x00,
        ...toSevenBitBytes(bank, 2),
        ...toSevenBitBytes(program, 2),
        0xf7,
      ]),
    );
  }

  /** Messages received of a given shape, e.g. sysexWith(0x64, 0x20). */
  sysexWith(...prefix: number[]): Uint8Array[] {
    return this.received.filter((m) => m[0] === 0xf0 && prefix.every((b, i) => m[4 + i] === b));
  }

  clearReceived() {
    this.received.length = 0;
  }

  // ---------------------------------------------------------------- protocol

  private reply(...msgs: Uint8Array[]) {
    const deliver = () => {
      for (const m of msgs) for (const l of this.listeners) l(m);
    };
    if (this.latencyMs > 0) setTimeout(deliver, this.latencyMs);
    else queueMicrotask(deliver);
  }

  private ack() {
    this.reply(new Uint8Array([0xf0, 0x52, 0x00, D, 0x00, 0x00, 0xf7]));
  }

  private load(slot: number) {
    this.currentSlot = slot;
    this.editBuffer = this.slots[slot].slice();
  }

  private dump(prefix: number[], data: Uint8Array) {
    return new Uint8Array([0xf0, 0x52, 0x00, D, ...prefix, ...eight2seven(data), ...zoomCrc5(data), 0xf7]);
  }

  private applyParam(slot: number, param: number, value: number) {
    let p = parsePatch(this.editBuffer);
    if (slot >= p.effects.length) return;
    if (param === 0) p = setEnabled(p, slot, value !== 0);
    else if (param === 1) p = replaceEffect(p, this.profile, slot, value);
    else p = setParam(p, slot, param - 2, value);
    this.editBuffer = serializePatch(p, this.patchLength);
  }

  private handle(m: Uint8Array) {
    const s = m[0];
    if (s === 0xb0) {
      if (m[1] === 0x20) this.pendingBank = m[2];
      return;
    }
    if (s === 0xc0) {
      const slot = this.pendingBank * this.profile.perBank + m[1];
      if (slot < this.slots.length) this.load(slot);
      return;
    }
    if (m[1] === 0x7e) {
      const fw = Array.from(this.firmware, (c) => c.charCodeAt(0));
      this.reply(
        new Uint8Array([
          0xf0,
          0x7e,
          0x00,
          0x06,
          0x02,
          0x52,
          this.profile.familyId,
          0x00,
          this.profile.modelId,
          0x00,
          ...fw,
          0xf7,
        ]),
      );
      return;
    }
    const b = m.subarray(4, m.length - 1);
    switch (b[0]) {
      case 0x50:
        this.editMode = true;
        return this.ack();
      case 0x51:
        this.editMode = false;
        return this.ack();
      case 0x44: {
        const body = [
          0x43,
          ...toSevenBitBytes(this.slots.length, 2),
          ...toSevenBitBytes(this.patchLength, 2),
          ...toSevenBitBytes(this.slots.length, 2),
          ...toSevenBitBytes(this.profile.perBank, 2),
          0x02,
        ];
        while (body.length < 24) body.push(0);
        return this.reply(new Uint8Array([0xf0, 0x52, 0x00, D, ...body, 0xf7]));
      }
      case 0x33: {
        const [bank, program] = M.slotToBankProgram(this.currentSlot, this.profile.perBank);
        return this.reply(
          new Uint8Array([0xb0, 0x00, 0x00]),
          new Uint8Array([0xb0, 0x20, bank]),
          new Uint8Array([0xc0, program]),
        );
      }
      case 0x46: {
        const bank = fromSevenBitBytes(b.subarray(3, 5));
        const program = fromSevenBitBytes(b.subarray(5, 7));
        const slot = bank * this.profile.perBank + program;
        const data = this.slots[slot];
        if (!data) return;
        return this.reply(
          this.dump([0x45, 0x00, 0x00, ...b.subarray(3, 7), ...toSevenBitBytes(data.length, 2)], data),
        );
      }
      case 0x45: {
        const bank = fromSevenBitBytes(b.subarray(3, 5));
        const program = fromSevenBitBytes(b.subarray(5, 7));
        const len = fromSevenBitBytes(b.subarray(7, 9));
        const data = seven2eight(b.subarray(9, b.length - 5)).subarray(0, len);
        const slot = bank * this.profile.perBank + program;
        this.slots[slot] = new Uint8Array(data);
        if (slot === this.currentSlot) this.editBuffer = new Uint8Array(data);
        return this.ack();
      }
      case 0x28: {
        const data = seven2eight(b.subarray(1)).subarray(0, this.patchLength);
        if (data.length === this.patchLength) this.editBuffer = new Uint8Array(data);
        return;
      }
      case 0x64:
        if (b[1] === 0x13)
          return this.reply(
            this.dump([0x64, 0x12, 0x01, ...toSevenBitBytes(this.patchLength, 2)], this.editBuffer),
          );
        // Like the real MS-70CDR+ (fw 1.00), a `64 12 01` upload is silently ignored.
        if (b[1] === 0x20) {
          const slot = b[3];
          const param = b[4];
          const value = fromSevenBitBytes(b.subarray(5, 10));
          if (slot === M.GLOBAL_SLOT && param === M.GLOBAL_PARAM_TEMPO) {
            const p = parsePatch(this.editBuffer);
            setTempo(p, value);
            this.editBuffer = serializePatch(p, this.patchLength);
          } else if (slot < M.MAX_EFFECT_SLOTS) {
            this.applyParam(slot, param, value);
          }
          return this.reply(
            new Uint8Array([0xf0, 0x52, 0x00, D, 0x64, 0x20, 0x01, ...b.subarray(3, 10), 0xf7]),
          );
        }
        return;
      default:
        return;
    }
  }

  private pendingBank = 0;
}

/** Minimal MIDIAccess look-alike wired to a FakeZoomPedal, for exercising WebMidiTransport. */
export function createFakeMidiAccess(pedal: FakeZoomPedal): MIDIAccess {
  const inputTarget = new EventTarget();
  pedal.onMessage((data) => {
    const ev = new Event('midimessage') as Event & { data: Uint8Array };
    Object.defineProperty(ev, 'data', { value: data });
    inputTarget.dispatchEvent(ev);
  });
  const input = Object.assign(inputTarget, {
    id: 'fake-in',
    name: 'ZOOM MS Plus Series MIDI 1 (simulated)',
    manufacturer: 'ZOOM',
    type: 'input',
    state: 'connected',
    connection: 'open',
    open: async () => input,
    close: async () => input,
  }) as unknown as MIDIInput;
  const output = Object.assign(new EventTarget(), {
    id: 'fake-out',
    name: 'ZOOM MS Plus Series MIDI 1 (simulated)',
    manufacturer: 'ZOOM',
    type: 'output',
    state: 'connected',
    connection: 'open',
    send: (d: number[] | Uint8Array) => pedal.send(new Uint8Array(d)),
    open: async () => output,
    close: async () => output,
    clear: () => undefined,
  }) as unknown as MIDIOutput;
  const access = Object.assign(new EventTarget(), {
    inputs: new Map([['fake-in', input]]),
    outputs: new Map([['fake-out', output]]),
    sysexEnabled: true,
  });
  /** Test helper: simulate unplugging (false) or re-plugging (true) the pedal. */
  (access as unknown as { setPlugged: (on: boolean) => void }).setPlugged = (on: boolean) => {
    for (const port of [input, output] as unknown as { state: string }[]) {
      port.state = on ? 'connected' : 'disconnected';
      const ev = new Event('statechange');
      Object.defineProperty(ev, 'port', { value: port });
      access.dispatchEvent(ev);
    }
  };
  return access as unknown as MIDIAccess;
}
