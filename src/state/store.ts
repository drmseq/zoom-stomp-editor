/**
 * Editor state. The patch model here mirrors the pedal's edit buffer: every edit is
 * applied to the model and sent to the pedal at once.
 *   knob / switch / type change → live `64 20 00` parameter messages
 *   add / remove / reorder / rename / undo → whole patch uploaded to the edit buffer, then read back to verify
 *   save → stored into a memory slot, then read back to verify
 */
import { createStore, useStore } from 'zustand';
import { ZoomDevice, type DeviceEvent, type DeviceInfo } from '../midi/ZoomDevice';
import { ZOOM_PORT_PATTERN, openWebMidiTransport, type MidiTransport } from '../midi/transport';
import { MS70CDRP } from '../devices/ms70cdrp/profile';
import type { DeviceProfile, FactoryBank } from '../devices/types';
import * as ops from '../patch/ops';
import {
  buildPatch,
  getEditSlot,
  getName,
  parsePatch,
  serializePatch,
  type Patch,
  LINE_SEL_EFFECT_IDS,
} from '../patch/ptcf';
import { toHex } from '../midi/sysex';
import { type Backup } from '../library/backup';
import { saveToLibrary, type LibraryEntry } from '../library/localLibrary';

export interface SlotEntry {
  name: string;
  data: Uint8Array;
}

export interface Notice {
  id: number;
  kind: 'info' | 'success' | 'error';
  text: string;
}

interface Snapshot {
  patch: Patch;
  keys: string[];
  tag?: string;
  at: number;
}

export interface EditorState {
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  demo: boolean;
  error: string | null;
  notice: Notice | null;
  device: ZoomDevice | null;
  info: DeviceInfo | null;
  profile: DeviceProfile;
  patch: Patch | null;
  /** Stable React keys for patch.effects. */
  keys: string[];
  selected: number;
  currentSlot: number;
  slots: (SlotEntry | null)[];
  slotsLoading: { done: number; total: number } | null;
  /** The device's factory presets (null until loaded / when the profile has none). */
  factory: FactoryBank | null;
  dirty: boolean;
  busy: string | null;
  undoStack: Snapshot[];
  redoStack: Snapshot[];

  connect(mode?: 'midi' | 'demo'): Promise<void>;
  connectWith(transport: MidiTransport, demo?: boolean, access?: MIDIAccess): Promise<void>;
  disconnect(): Promise<void>;
  reloadPatch(): Promise<void>;
  loadAllSlots(force?: boolean): Promise<void>;
  selectSlot(slot: number): Promise<void>;
  selectEffect(index: number): void;
  setParam(index: number, position: number, value: number): void;
  toggleEffect(index: number): void;
  /** Bypass the whole chain, or bring back the effects that were on before. */
  toggleChainBypass(): void;
  setTempo(bpm: number): void;
  addEffect(index: number, id: number): Promise<void>;
  removeEffect(index: number): Promise<void>;
  moveEffect(from: number, to: number): Promise<void>;
  replaceEffect(index: number, id: number): Promise<void>;
  rename(name: string): Promise<void>;
  undo(): Promise<void>;
  redo(): Promise<void>;
  save(slot?: number): Promise<boolean>;
  buildBackup(): Promise<Backup | null>;
  restore(backup: Backup, targets: { index: number; slot: number }[]): Promise<number>;
  /** Write the factory version of the given memories (0-based), with auto-backup and verification. */
  restoreFactory(slots: number[]): Promise<number>;
  loadPatchData(data: Uint8Array, label?: string): Promise<void>;
  saveCurrentToLibrary(name?: string): Promise<LibraryEntry | null>;
  notify(kind: Notice['kind'], text: string): void;
}

let keyCounter = 0;
let chainRestore: Set<string> | null = null;
const newKey = () => `fx${++keyCounter}`;
const ptcfHex = (p: Patch | Uint8Array) =>
  toHex(p instanceof Uint8Array ? p.subarray(0, p[4] | (p[5] << 8)) : buildPatch(p));
const UNDO_LIMIT = 100;
const COALESCE_MS = 1500;
const SELECT_SETTLE_MS = 150;
/** Read-backs (50 ms apart) to wait for an effect change to load; it takes ~100 ms on fw 1.00. */
const EFFECT_LOAD_POLLS = 20;

export const editorStore = createStore<EditorState>()((set, get) => {
  let unsubscribe: (() => void) | null = null;
  let unwatchAccess: (() => void) | null = null;
  let lostConnection = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Follow USB hot-plug: if the pedal disappears (unplugged, switched off) drop the
   * connection and say so; when it comes back, reconnect automatically.
   */
  function watchAccess(access: MIDIAccess) {
    unwatchAccess?.();
    const onState = (ev: Event) => {
      const port = (ev as MIDIConnectionEvent).port;
      if (!port || !ZOOM_PORT_PATTERN.test(port.name ?? '')) return;
      if (port.state === 'disconnected' && get().status === 'connected') {
        lostConnection = true;
        unsubscribe?.();
        unsubscribe = null;
        const d = get().device;
        d?.transport.close();
        set({
          status: 'error',
          error:
            'The pedal was disconnected. It will reconnect automatically when it is back (or click Connect pedal).',
          device: null,
          info: null,
          patch: null,
          keys: [],
          slots: [],
          dirty: false,
          undoStack: [],
          redoStack: [],
        });
      } else if (
        port.state === 'connected' &&
        lostConnection &&
        get().status !== 'connected' &&
        get().status !== 'connecting'
      ) {
        if (reconnectTimer) clearTimeout(reconnectTimer);
        // Both ports re-appear in quick succession and the pedal needs a moment to boot.
        reconnectTimer = setTimeout(() => {
          lostConnection = false;
          void get().connect('midi');
        }, 1500);
      }
    };
    access.addEventListener('statechange', onState);
    unwatchAccess = () => access.removeEventListener('statechange', onState);
  }
  let nameTimer: ReturnType<typeof setTimeout> | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let noticeId = 0;

  /** Run device work one at a time, with a busy label and error reporting. */
  function run<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
    const job = queue.then(async () => {
      set({ busy: label });
      try {
        return await fn();
      } catch (e) {
        get().notify('error', `${label} failed: ${(e as Error).message}`);
        return undefined;
      } finally {
        set({ busy: null });
      }
    });
    queue = job.catch(() => undefined);
    return job;
  }

  function computeDirty(patch: Patch | null, slots: (SlotEntry | null)[], current: number): boolean {
    const stored = slots[current];
    if (!patch || !stored) return false;
    return ptcfHex(patch) !== ptcfHex(stored.data);
  }

  function setPatch(patch: Patch | null, keys?: string[], extra: Partial<EditorState> = {}) {
    const k = keys ?? (patch ? patch.effects.map(() => newKey()) : []);
    const selected = patch ? Math.min(extra.selected ?? get().selected, patch.effects.length - 1) : 0;
    set({
      patch,
      keys: k,
      ...extra,
      selected: Math.max(0, selected),
      dirty: computeDirty(patch, get().slots, extra.currentSlot ?? get().currentSlot),
    });
  }

  function pushUndo(tag?: string) {
    const { patch, keys, undoStack } = get();
    if (!patch) return;
    const last = undoStack[undoStack.length - 1];
    const now = Date.now();
    if (tag && last?.tag === tag && now - last.at < COALESCE_MS) {
      last.at = now;
      return;
    }
    set({ undoStack: [...undoStack.slice(-UNDO_LIMIT + 1), { patch, keys, tag, at: now }], redoStack: [] });
  }

  function requireDevice(): ZoomDevice {
    const d = get().device;
    if (!d || !get().info) throw new Error('Pedal not connected');
    return d;
  }

  /** Upload the model to the edit buffer and read it back; adopt the pedal's version if it differs. */
  async function syncWhole(patch: Patch, keys: string[]) {
    const d = requireDevice();
    const len = get().info!.patchLength;
    await d.uploadCurrentPatch(serializePatch(patch, len));
    const back = parsePatch(await d.readCurrentPatch());
    if (ptcfHex(back) !== ptcfHex(patch)) {
      const sameShape = back.effects.length === patch.effects.length;
      setPatch(back, sameShape ? keys : undefined);
      get().notify('info', 'The pedal adjusted the patch; showing its version.');
    }
  }

  async function structural(
    label: string,
    make: (p: Patch, keys: string[]) => { patch: Patch; keys: string[]; selected?: number },
  ) {
    const { patch, keys } = get();
    if (!patch) return;
    let next: { patch: Patch; keys: string[]; selected?: number };
    try {
      next = make(patch, keys);
    } catch (e) {
      get().notify('error', (e as Error).message);
      return;
    }
    if (next.patch === patch) return;
    pushUndo();
    setPatch(next.patch, next.keys, next.selected !== undefined ? { selected: next.selected } : {});
    await run(label, () => syncWhole(next.patch, next.keys));
  }

  function onDeviceEvent(e: DeviceEvent) {
    const { patch } = get();
    switch (e.type) {
      case 'param': {
        if (!patch || e.slot >= patch.effects.length) return;
        if (e.param === 0) setPatch(ops.setEnabled(patch, e.slot, e.value !== 0), get().keys);
        else if (e.param === 1) void get().reloadPatch();
        else setPatch(ops.setParam(patch, e.slot, e.param - 2, e.value), get().keys);
        break;
      }
      case 'tempo':
        if (patch) setPatch(ops.withTempo(patch, e.bpm), get().keys);
        break;
      case 'effectSelected':
        set({ selected: e.slot });
        break;
      case 'patchSelected':
        set({ currentSlot: e.slot, undoStack: [], redoStack: [] });
        void get().reloadPatch();
        break;
      case 'nameEdited':
        if (nameTimer) clearTimeout(nameTimer);
        nameTimer = setTimeout(() => void get().reloadPatch(), 400);
        break;
      case 'disconnected':
        break;
    }
  }

  return {
    status: 'disconnected',
    demo: false,
    error: null,
    notice: null,
    device: null,
    info: null,
    profile: MS70CDRP,
    patch: null,
    keys: [],
    selected: 0,
    currentSlot: 0,
    slots: [],
    slotsLoading: null,
    factory: null,
    dirty: false,
    busy: null,
    undoStack: [],
    redoStack: [],

    notify(kind, text) {
      set({ notice: { id: ++noticeId, kind, text } });
    },

    async connect(mode = 'midi') {
      set({ status: 'connecting', error: null });
      if (mode === 'demo') {
        const { createDemoAccess } = await import('../testing/demo');
        const res = await openWebMidiTransport(async () => createDemoAccess());
        if ('error' in res) return set({ status: 'error', error: res.error });
        return get().connectWith(res.transport, true);
      }
      if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
        return set({
          status: 'error',
          error: 'This browser has no Web MIDI. Use Chrome or Edge (desktop), or try the demo.',
        });
      }
      const res = await openWebMidiTransport();
      if ('error' in res) {
        if (res.access) {
          lostConnection = true; // wait for the pedal to be plugged in
          watchAccess(res.access);
        }
        return set({ status: 'error', error: res.error });
      }
      return get().connectWith(res.transport, false, res.access);
    },

    async connectWith(transport, demo = false, access) {
      set({ status: 'connecting', error: null, demo });
      if (access) watchAccess(access);
      const device = new ZoomDevice(transport);
      try {
        const info = await device.connect();
        unsubscribe?.();
        unsubscribe = device.on(onDeviceEvent);
        const currentSlot = await device.readCurrentSlot().catch(() => 0);
        const data = await device.readCurrentPatch();
        set({
          device,
          info,
          profile: info.profile,
          status: 'connected',
          currentSlot,
          slots: new Array(info.patchCount).fill(null),
          undoStack: [],
          redoStack: [],
        });
        const patch = parsePatch(data);
        setPatch(patch, undefined, { selected: getEditSlot(patch), currentSlot });
        if (typeof window !== 'undefined')
          (window as unknown as { __zoomDevice?: ZoomDevice }).__zoomDevice = device;
        void get().loadAllSlots();
        if (info.profile.loadFactoryBank && !get().factory)
          info.profile.loadFactoryBank().then(
            (factory) => set({ factory }),
            () => undefined,
          );
      } catch (e) {
        transport.close();
        set({ status: 'error', error: (e as Error).message, device: null, info: null });
      }
    },

    async disconnect() {
      unsubscribe?.();
      unsubscribe = null;
      unwatchAccess?.();
      unwatchAccess = null;
      lostConnection = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      await get().device?.close();
      set({
        status: 'disconnected',
        device: null,
        info: null,
        patch: null,
        keys: [],
        slots: [],
        dirty: false,
      });
    },

    async reloadPatch() {
      await run('Reading patch', async () => {
        const d = requireDevice();
        const patch = parsePatch(await d.readCurrentPatch());
        setPatch(patch, undefined, { selected: getEditSlot(patch) });
      });
    },

    async loadAllSlots(force = false) {
      const d = get().device;
      const info = get().info;
      if (!d || !info) return;
      const total = info.patchCount;
      set({ slotsLoading: { done: 0, total } });
      // Read in small batches so the list fills progressively without re-rendering 100 times,
      // and other edits can slip in between batches.
      const BATCH = 10;
      for (let start = 0; start < total; start += BATCH) {
        const ok = await run('Reading patch list', async () => {
          const found: [number, SlotEntry][] = [];
          for (let i = start; i < Math.min(total, start + BATCH); i++) {
            if (!force && get().slots[i]) continue;
            const data = await d.readSlot(i);
            found.push([i, { name: getName(parsePatch(data)), data }]);
          }
          const slots = [...get().slots];
          for (const [i, e] of found) slots[i] = e;
          set({
            slots,
            slotsLoading: { done: Math.min(total, start + BATCH), total },
            dirty: computeDirty(get().patch, slots, get().currentSlot),
          });
          return true;
        });
        if (!ok || get().device !== d) break;
      }
      set({ slotsLoading: null });
    },

    async selectSlot(slot) {
      await run('Selecting patch', async () => {
        const d = requireDevice();
        await d.selectSlot(slot);
        await new Promise((r) => setTimeout(r, SELECT_SETTLE_MS));
        const patch = parsePatch(await d.readCurrentPatch());
        set({ currentSlot: slot, undoStack: [], redoStack: [] });
        setPatch(patch, undefined, { selected: getEditSlot(patch), currentSlot: slot });
      });
    },

    selectEffect(index) {
      const { patch, device } = get();
      if (!patch || index < 0 || index >= patch.effects.length) return;
      set({ selected: index });
      try {
        device?.selectEffect(index);
      } catch {
        /* not critical */
      }
    },

    setParam(index, position, value) {
      const { patch, device } = get();
      if (!patch) return;
      const next = ops.setParam(patch, index, position, value);
      if (next === patch) return;
      pushUndo(`p:${index}:${position}`);
      setPatch(next, get().keys);
      try {
        device?.setParam(index, position + 2, next.effects[index].params[position]);
      } catch (e) {
        get().notify('error', (e as Error).message);
      }
    },

    toggleEffect(index) {
      const { patch, device } = get();
      if (!patch?.effects[index] || patch.effects[index].id === 0) return;
      const on = !patch.effects[index].enabled;
      pushUndo();
      setPatch(ops.setEnabled(patch, index, on), get().keys);
      try {
        device?.setParam(index, 0, on ? 1 : 0);
      } catch (e) {
        get().notify('error', (e as Error).message);
      }
    },

    toggleChainBypass() {
      const { patch, device, keys } = get();
      if (!patch) return;
      // Line Selector is a router, not an effect: the pedal can't bypass it, so leave it alone.
      const real = patch.effects
        .map((e, i) => ({ e, i, key: keys[i] }))
        .filter(({ e }) => e.id !== 0 && !LINE_SEL_EFFECT_IDS.includes(e.id));
      const anyOn = real.some(({ e }) => e.enabled);
      // Remember which effects to bring back (by pedal key, so reorders don't confuse it).
      // Re-bypassing after turning a few pedals back on by hand ADDS them to the set
      // instead of replacing it, so "Bypass all" twice never loses the original chain.
      let targets: { i: number; on: boolean }[];
      if (anyOn) {
        const next = new Set<string>();
        for (const { e, key } of real) if (e.enabled || chainRestore?.has(key)) next.add(key);
        chainRestore = next;
        targets = real.filter(({ e }) => e.enabled).map(({ i }) => ({ i, on: false }));
      } else {
        const keep = real.filter(({ key }) => chainRestore?.has(key));
        targets = (keep.length ? keep : real).map(({ i }) => ({ i, on: true }));
        chainRestore = null;
      }
      if (!targets.length) return;
      pushUndo();
      let next = patch;
      for (const t of targets) next = ops.setEnabled(next, t.i, t.on);
      setPatch(next, get().keys);
      try {
        for (const t of targets) device?.setParam(t.i, 0, t.on ? 1 : 0);
      } catch (e) {
        get().notify('error', (e as Error).message);
      }
    },

    setTempo(bpm) {
      const { patch, device, profile } = get();
      if (!patch) return;
      const [lo, hi] = profile.tempoRange;
      const v = Math.max(lo, Math.min(hi, Math.round(bpm)));
      pushUndo('tempo');
      setPatch(ops.withTempo(patch, v), get().keys);
      try {
        device?.setTempo(v);
      } catch (e) {
        get().notify('error', (e as Error).message);
      }
    },

    async addEffect(index, id) {
      await structural('Adding effect', (p, keys) => {
        const wasEmpty = p.effects.every((e) => e.id === 0);
        const patch = ops.addEffect(p, get().profile, index, id);
        const at = wasEmpty ? 0 : Math.max(0, Math.min(index, p.effects.length));
        const k = wasEmpty ? [newKey()] : [...keys.slice(0, at), newKey(), ...keys.slice(at)];
        return { patch, keys: k, selected: at };
      });
    },

    async removeEffect(index) {
      await structural('Removing effect', (p, keys) => {
        const patch = ops.removeEffect(p, index);
        const k = keys.filter((_, i) => i !== index);
        return {
          patch,
          keys: k.length ? k : [newKey()],
          selected: Math.max(0, Math.min(get().selected, patch.effects.length - 1)),
        };
      });
    },

    async moveEffect(from, to) {
      await structural('Moving effect', (p, keys) => {
        const patch = ops.moveEffect(p, from, to);
        const k = [...keys];
        const [m] = k.splice(from, 1);
        k.splice(to, 0, m);
        return { patch, keys: k, selected: to };
      });
    },

    async replaceEffect(index, id) {
      const { patch, keys, device } = get();
      if (!patch) return;
      let next: Patch;
      try {
        next = ops.replaceEffect(patch, get().profile, index, id);
      } catch (e) {
        get().notify('error', (e as Error).message);
        return;
      }
      if (next === patch) return;
      pushUndo();
      const k = [...keys];
      k[index] = newKey();
      setPatch(next, k, { selected: index });
      await run('Changing effect', async () => {
        requireDevice();
        device!.setParam(index, 1, id);
        await device!.flushParams();
        // The pedal needs ~100 ms to load the effect: until then a read shows the old effect or
        // a half-written slot (all-ones ID) that does not parse. Poll until the new one shows.
        let back: Patch | null = null;
        for (let i = 0; i < EFFECT_LOAD_POLLS && !back; i++) {
          await new Promise((r) => setTimeout(r, 50));
          try {
            const p = parsePatch(await device!.readCurrentPatch());
            if (p.effects[index]?.id === id) back = p;
          } catch {
            // half-loaded slot: read again
          }
        }
        if (!back || ptcfHex(back) !== ptcfHex(next)) {
          // The pedal sets its own defaults; when they differ, push ours so the UI matches.
          await syncWhole(next, k);
        }
      });
    },

    async rename(name) {
      await structural('Renaming', (p, keys) => ({ patch: ops.rename(p, name), keys }));
    },

    async undo() {
      const { undoStack, redoStack, patch, keys } = get();
      const prev = undoStack[undoStack.length - 1];
      if (!prev || !patch) return;
      set({ undoStack: undoStack.slice(0, -1), redoStack: [...redoStack, { patch, keys, at: Date.now() }] });
      setPatch(prev.patch, prev.keys);
      await run('Undo', () => syncWhole(prev.patch, prev.keys));
    },

    async redo() {
      const { undoStack, redoStack, patch, keys } = get();
      const next = redoStack[redoStack.length - 1];
      if (!next || !patch) return;
      set({ redoStack: redoStack.slice(0, -1), undoStack: [...undoStack, { patch, keys, at: Date.now() }] });
      setPatch(next.patch, next.keys);
      await run('Redo', () => syncWhole(next.patch, next.keys));
    },

    async save(slot) {
      const { patch, info } = get();
      if (!patch || !info) return false;
      const target = slot ?? get().currentSlot;
      const ok = await run('Saving', async () => {
        const d = requireDevice();
        const data = serializePatch(patch, info.patchLength);
        await d.writeSlot(target, data);
        const back = await d.readSlot(target);
        if (ptcfHex(back) !== ptcfHex(data)) throw new Error('read-back did not match what was written');
        const slots = [...get().slots];
        slots[target] = { name: getName(parsePatch(back)), data: back };
        set({ slots, dirty: computeDirty(get().patch, slots, get().currentSlot) });
        get().notify('success', `Saved “${getName(patch)}” to memory ${String(target + 1).padStart(3, '0')}`);
        return true;
      });
      return ok === true;
    },

    async buildBackup() {
      const { info } = get();
      if (!info) return null;
      if (get().slots.some((s) => !s)) await get().loadAllSlots();
      const slots = get().slots;
      if (slots.some((s) => !s)) {
        get().notify('error', 'Could not read every memory slot; backup aborted.');
        return null;
      }
      return {
        device: info.profile.name,
        firmware: info.firmware,
        createdAt: new Date().toISOString(),
        patchLength: info.patchLength,
        slots: slots.map((s, i) => ({ slot: i, name: s!.name, data: s!.data })),
      };
    },

    async restoreFactory(slots) {
      const { factory, info } = get();
      if (!factory || !info) return 0;
      const backup: Backup = {
        device: info.profile.name,
        firmware: factory.firmware,
        createdAt: new Date().toISOString(),
        patchLength: info.patchLength,
        slots: factory.slots.map((data, slot) => ({ slot, name: getName(parsePatch(data)), data })),
      };
      // Memories that already hold their factory patch are skipped (no write, no library copy).
      const todo = slots.filter((slot) => {
        const stored = get().slots[slot];
        return !stored || ptcfHex(stored.data) !== ptcfHex(factory.slots[slot]);
      });
      if (!todo.length) {
        get().notify('info', 'Those memories already hold their factory presets.');
        return 0;
      }
      return get().restore(
        backup,
        todo.map((slot) => ({ index: slot, slot })),
      );
    },

    async restore(backup, targets) {
      const { info } = get();
      if (!info) return 0;
      let written = 0;
      await run('Restoring', async () => {
        const d = requireDevice();
        for (const { index, slot } of targets) {
          const entry = backup.slots[index];
          if (!entry) continue;
          const before = await d.readSlot(slot);
          await saveToLibrary({
            name: getName(parsePatch(before)),
            device: info.profile.name,
            data: before,
            note: `Auto-backup of memory ${String(slot + 1).padStart(3, '0')} before restore`,
          });
          await d.writeSlot(slot, entry.data);
          const back = await d.readSlot(slot);
          if (ptcfHex(back) !== ptcfHex(entry.data)) throw new Error(`memory ${slot + 1} did not verify`);
          const slots = [...get().slots];
          slots[slot] = { name: getName(parsePatch(back)), data: back };
          set({ slots });
          written++;
        }
        if (targets.some((t) => t.slot === get().currentSlot)) {
          await d.selectSlot(get().currentSlot);
          await new Promise((r) => setTimeout(r, SELECT_SETTLE_MS));
          const patch = parsePatch(await d.readCurrentPatch());
          setPatch(patch, undefined, { selected: getEditSlot(patch) });
        }
        set({ dirty: computeDirty(get().patch, get().slots, get().currentSlot) });
      });
      if (written) get().notify('success', `Restored ${written} patch${written === 1 ? '' : 'es'}`);
      return written;
    },

    async loadPatchData(data, label) {
      let patch: Patch;
      try {
        patch = parsePatch(data);
      } catch (e) {
        get().notify('error', `Not a valid patch: ${(e as Error).message}`);
        return;
      }
      pushUndo();
      const keys = patch.effects.map(() => newKey());
      setPatch(patch, keys, { selected: getEditSlot(patch) });
      await run('Loading patch', () => syncWhole(patch, keys));
      get().notify('info', `Loaded “${label ?? getName(patch)}” into the edit buffer. Save to keep it.`);
    },

    async saveCurrentToLibrary(name) {
      const { patch, info, profile } = get();
      if (!patch) return null;
      const entry = await saveToLibrary({
        name: name ?? getName(patch),
        device: profile.name,
        data: serializePatch(patch, info?.patchLength ?? profile.patchLength),
      });
      get().notify('success', `Saved “${entry.name}” to the browser library`);
      return entry;
    },
  };
});

export function useEditor<T>(selector: (s: EditorState) => T): T {
  return useStore(editorStore, selector);
}

// Debug handle (also used by the acceptance run): window.__editorStore
if (typeof window !== 'undefined')
  (window as unknown as { __editorStore?: typeof editorStore }).__editorStore = editorStore;
