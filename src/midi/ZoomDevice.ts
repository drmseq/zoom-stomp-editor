/**
 * High-level connection to a Zoom MS Plus pedal.
 *
 * - every outgoing message passes the allowlist in messages.ts
 * - request/response exchanges are serialized and time out
 * - parameter changes are throttled per (slot, param) with the final value always sent
 * - unsolicited messages from the pedal (knob turned, patch switched…) become events
 */
import * as M from './messages';
import type { Incoming } from './messages';
import type { MidiTransport } from './transport';
import { toHex } from './sysex';
import { findProfile, type DeviceProfile } from '../devices/registry';

export interface DeviceInfo {
  familyId: number;
  modelId: number;
  firmware: string;
  profile: DeviceProfile;
  patchCount: number;
  patchLength: number;
  perBank: number;
}

export type DeviceEvent =
  | { type: 'param'; slot: number; param: number; value: number }
  | { type: 'tempo'; bpm: number }
  | { type: 'effectSelected'; slot: number }
  | { type: 'patchSelected'; slot: number }
  | { type: 'nameEdited' }
  | { type: 'disconnected' };

export interface LogEntry {
  t: number;
  dir: 'out' | 'in' | 'rejected';
  hex: string;
}

export class UnsupportedDeviceError extends Error {}
export class TimeoutError extends Error {}
export class RejectedMessageError extends Error {}

interface Pending {
  match: (m: Incoming, raw: Uint8Array) => boolean;
  resolve: (m: Incoming) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface ZoomDeviceOptions {
  timeoutMs?: number;
  paramIntervalMs?: number;
  logSize?: number;
}

export class ZoomDevice {
  readonly deviceId: number;
  info: DeviceInfo | null = null;
  readonly log: LogEntry[] = [];
  rejectedCount = 0;

  private pending: Pending[] = [];
  private chain: Promise<unknown> = Promise.resolve();
  private listeners = new Set<(e: DeviceEvent) => void>();
  private unsubscribe: () => void;
  private throttle = new Map<
    string,
    { last: number; timer: ReturnType<typeof setTimeout> | null; value: number }
  >();
  private pendingBank = 0;
  private readonly timeoutMs: number;
  private readonly paramIntervalMs: number;
  private readonly logSize: number;

  constructor(
    readonly transport: MidiTransport,
    opts: ZoomDeviceOptions = {},
    deviceId = 0x6e,
  ) {
    this.deviceId = deviceId;
    this.timeoutMs = opts.timeoutMs ?? 2500;
    this.paramIntervalMs = opts.paramIntervalMs ?? 25;
    this.logSize = opts.logSize ?? 300;
    this.unsubscribe = transport.onMessage((d) => this.handleIncoming(d));
  }

  // ---------------------------------------------------------------- plumbing

  on(listener: (e: DeviceEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(e: DeviceEvent) {
    for (const l of this.listeners) l(e);
  }

  private record(dir: LogEntry['dir'], data: Uint8Array) {
    const hex = data.length > 48 ? `${toHex(data.subarray(0, 24))} … (${data.length} bytes)` : toHex(data);
    this.log.push({ t: Date.now(), dir, hex });
    if (this.log.length > this.logSize) this.log.splice(0, this.log.length - this.logSize);
  }

  /** Send a raw message after checking it against the allowlist. */
  send(data: Uint8Array): void {
    if (!M.isAllowedOutgoing(data, this.deviceId)) {
      this.rejectedCount++;
      this.record('rejected', data);
      throw new RejectedMessageError(
        `Refusing to send non-allowlisted message ${toHex(data.subarray(0, 12))}`,
      );
    }
    this.record('out', data);
    this.transport.send(data);
  }

  private handleIncoming(raw: Uint8Array) {
    this.record('in', raw);
    const msg = M.parseIncoming(raw, this.deviceId);
    const idx = this.pending.findIndex((p) => p.match(msg, raw));
    if (idx >= 0) {
      const [p] = this.pending.splice(idx, 1);
      clearTimeout(p.timer);
      p.resolve(msg);
      return;
    }
    switch (msg.kind) {
      case 'param':
        if (!msg.accepted) this.emit({ type: 'param', slot: msg.slot, param: msg.param, value: msg.value });
        break;
      case 'tempo':
        this.emit({ type: 'tempo', bpm: msg.bpm });
        break;
      case 'effectSelected':
        this.emit({ type: 'effectSelected', slot: msg.slot });
        break;
      case 'nameChar':
        this.emit({ type: 'nameEdited' });
        break;
      case 'bankProgram':
        this.emit({ type: 'patchSelected', slot: msg.bank * this.perBank + msg.program });
        break;
      case 'bankSelect':
        if (!msg.msb) this.pendingBank = msg.value;
        break;
      case 'programChange':
        this.emit({ type: 'patchSelected', slot: this.pendingBank * this.perBank + msg.program });
        break;
      default:
        break;
    }
  }

  /** Wait for an incoming message matching `match` (registered before `send` runs). */
  private expect(
    match: Pending['match'],
    timeoutMs = this.timeoutMs,
  ): { promise: Promise<Incoming>; cancel: () => void } {
    let pending!: Pending;
    const promise = new Promise<Incoming>((resolve, reject) => {
      pending = {
        match,
        resolve,
        reject,
        timer: setTimeout(() => {
          this.pending = this.pending.filter((p) => p !== pending);
          reject(new TimeoutError('The pedal did not answer in time'));
        }, timeoutMs),
      };
      this.pending.push(pending);
    });
    const cancel = () => {
      clearTimeout(pending.timer);
      this.pending = this.pending.filter((p) => p !== pending);
    };
    return { promise, cancel };
  }

  /** Serialize request/response exchanges so replies cannot be confused. */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private request<K extends Incoming['kind']>(
    message: Uint8Array | Uint8Array[],
    match: (m: Incoming, raw: Uint8Array) => boolean,
    timeoutMs?: number,
  ): Promise<Extract<Incoming, { kind: K }>> {
    return this.exclusive(async () => {
      const { promise, cancel } = this.expect(match, timeoutMs);
      try {
        for (const m of Array.isArray(message) ? message : [message]) this.send(m);
      } catch (e) {
        cancel();
        throw e;
      }
      return (await promise) as Extract<Incoming, { kind: K }>;
    });
  }

  private get perBank() {
    return this.info?.perBank ?? 10;
  }

  private get patchLength() {
    if (!this.info) throw new Error('Not connected');
    return this.info.patchLength;
  }

  // ---------------------------------------------------------------- API

  /** Identify the pedal, read its memory layout and enable parameter-edit mode. */
  async connect(): Promise<DeviceInfo> {
    const id = await this.request<'identity'>(M.identityRequest(), (m) => m.kind === 'identity', 2000);
    const profile = findProfile(id.familyId, id.modelId);
    if (!profile)
      throw new UnsupportedDeviceError(
        `Unsupported Zoom device (family 0x${id.familyId.toString(16)}, model 0x${id.modelId.toString(16)})`,
      );
    let patchCount = profile.patchCount;
    let patchLength = profile.patchLength;
    let perBank = profile.perBank;
    try {
      const bi = await this.request<'bankInfo'>(
        M.requestBankInfo(this.deviceId),
        (m) => m.kind === 'bankInfo',
      );
      patchCount = bi.patchCount || patchCount;
      patchLength = bi.patchLength || patchLength;
      perBank = bi.perBank || perBank;
    } catch {
      /* fall back to profile values */
    }
    this.info = {
      familyId: id.familyId,
      modelId: id.modelId,
      firmware: id.firmware,
      profile,
      patchCount,
      patchLength,
      perBank,
    };
    await this.setEditMode(true);
    return this.info;
  }

  async setEditMode(on: boolean): Promise<void> {
    try {
      await this.request(
        on ? M.editModeOn(this.deviceId) : M.editModeOff(this.deviceId),
        (m) => m.kind === 'ack',
        800,
      );
    } catch (e) {
      if (!(e instanceof TimeoutError)) throw e; // some firmwares do not acknowledge
    }
  }

  /** Read the edit buffer (the patch currently loaded on the pedal, including unsaved edits). */
  async readCurrentPatch(): Promise<Uint8Array> {
    await this.flushParams();
    const m = await this.request<'currentPatch'>(
      M.requestCurrentPatch(this.deviceId),
      (m) => m.kind === 'currentPatch',
    );
    if (!m.crcOk) throw new Error('Patch dump from pedal failed its CRC check');
    return m.data;
  }

  /** Read the stored patch in a memory slot (0-based). */
  async readSlot(slot: number): Promise<Uint8Array> {
    this.checkSlot(slot);
    const [bank, program] = M.slotToBankProgram(slot, this.perBank);
    const m = await this.request<'slotDump'>(
      M.requestSlot(this.deviceId, slot, this.perBank),
      (m) => m.kind === 'slotDump' && m.bank === bank && m.program === program,
    );
    if (!m.crcOk) throw new Error(`Patch dump for slot ${slot + 1} failed its CRC check`);
    return m.data;
  }

  /** Store patch data in a memory slot and wait for the pedal to acknowledge. */
  async writeSlot(slot: number, data: Uint8Array): Promise<void> {
    this.checkSlot(slot);
    await this.flushParams();
    await this.request(
      M.writeSlot(this.deviceId, slot, this.perBank, data, this.patchLength),
      (m) => m.kind === 'ack',
      5000,
    );
  }

  /** Replace the edit buffer with new patch data (used for structural edits). */
  async uploadCurrentPatch(data: Uint8Array): Promise<void> {
    this.dropPendingParams();
    await this.exclusive(async () => this.send(M.uploadCurrentPatch(this.deviceId, data, this.patchLength)));
  }

  /** Bank select + program change. The pedal loads the stored patch (unsaved edits are discarded). */
  async selectSlot(slot: number): Promise<void> {
    this.checkSlot(slot);
    this.dropPendingParams();
    await this.exclusive(async () => {
      for (const m of M.selectSlotMessages(slot, this.perBank)) this.send(m);
    });
  }

  /** Ask which memory slot is active. */
  async readCurrentSlot(): Promise<number> {
    let bank = 0;
    const m = await this.request<'programChange'>(M.requestCurrentProgram(this.deviceId), (m) => {
      if (m.kind === 'bankSelect' && !m.msb) bank = m.value;
      return m.kind === 'programChange';
    });
    return bank * this.perBank + m.program;
  }

  /**
   * Live parameter change in the edit buffer. param 0 = on/off, 1 = effect ID, 2+ = knobs.
   * Rapid changes to the same parameter are coalesced; the last value is always delivered.
   */
  setParam(slot: number, param: number, value: number): void {
    const key = `${slot}:${param}`;
    const now = Date.now();
    const st = this.throttle.get(key) ?? { last: 0, timer: null, value };
    st.value = value;
    this.throttle.set(key, st);
    if (st.timer) return;
    const wait = st.last + this.paramIntervalMs - now;
    if (wait <= 0) {
      st.last = now;
      this.send(M.paramChange(this.deviceId, slot, param, value));
      return;
    }
    st.timer = setTimeout(() => {
      st.timer = null;
      st.last = Date.now();
      this.send(M.paramChange(this.deviceId, slot, param, st.value));
    }, wait);
  }

  setTempo(bpm: number): void {
    this.send(M.setTempo(this.deviceId, bpm));
  }

  selectEffect(slot: number): void {
    this.send(M.selectEffectSlot(this.deviceId, slot));
  }

  /** Send any throttled parameter values now. */
  async flushParams(): Promise<void> {
    for (const [key, st] of this.throttle) {
      if (st.timer) {
        clearTimeout(st.timer);
        st.timer = null;
        const [slot, param] = key.split(':').map(Number);
        st.last = Date.now();
        this.send(M.paramChange(this.deviceId, slot, param, st.value));
      }
    }
  }

  private dropPendingParams() {
    for (const st of this.throttle.values()) if (st.timer) clearTimeout(st.timer);
    this.throttle.clear();
  }

  private checkSlot(slot: number) {
    const count = this.info?.patchCount ?? 100;
    if (!Number.isInteger(slot) || slot < 0 || slot >= count)
      throw new RangeError(`Slot ${slot} out of range`);
  }

  async close(): Promise<void> {
    try {
      await this.flushParams();
      this.send(M.editModeOff(this.deviceId));
    } catch {
      /* ignore */
    }
    for (const p of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error('Device closed'));
    }
    this.pending = [];
    this.unsubscribe();
    this.transport.close();
    this.emit({ type: 'disconnected' });
  }
}
