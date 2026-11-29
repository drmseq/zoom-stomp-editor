import { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { editorStore, useEditor } from '../state/store';
import { canAddEffect } from '../patch/ops';
import { activeEffects } from '../patch/ptcf';
import type { Category } from '../devices/types';
import { idHex } from '../devices/catalog';
import { parseDragId, resolveDrop } from './dnd';
import { displayName, slotLabel } from './format';
import { ConfirmProvider, useConfirm } from './components/Confirm';
import { ConnectScreen } from './components/ConnectScreen';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { PatchList } from './components/PatchList';
import { Pedalboard } from './components/Pedalboard';
import { ParamPanel } from './components/ParamPanel';
import { EffectBrowser } from './components/EffectBrowser';
import { CompareDialog } from './components/CompareDialog';
import { SaveAsDialog } from './components/SaveAsDialog';
import { BackupDialog } from './components/BackupDialog';
import { LibraryDialog } from './components/LibraryDialog';
import { MidiLog } from './components/MidiLog';
import { Toasts } from './components/Toasts';
import { DemoBanner } from './components/DemoBanner';
import { FactoryDialog } from './components/FactoryDialog';

/** Library items are small: use the pointer position; pedals reorder with rectangle overlap. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

function Editor() {
  const s = useEditor((st) => st);
  const confirm = useConfirm();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [compare, setCompare] = useState<Category | null>(null);
  const [dialog, setDialog] = useState<'saveAs' | 'backup' | 'library' | 'factory' | null>(null);
  const [showLog, setShowLog] = useState(() => new URLSearchParams(location.search).has('debug'));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const changedFromFactory = useMemo(() => {
    const f = s.factory;
    if (!f) return undefined;
    const ptcf = (d: Uint8Array) => d.subarray(0, d[4] | (d[5] << 8)).join(',');
    return s.slots.map((e, i) => !!e && !!f.slots[i] && ptcf(e.data) !== ptcf(f.slots[i]));
  }, [s.slots, s.factory]);
  const patch = s.patch!;
  const store = editorStore.getState();
  const count = activeEffects(patch).length;

  const save = async (slot = s.currentSlot) => {
    if (slot !== s.currentSlot) {
      const there = s.slots[slot];
      const ok = await confirm({
        title: `Overwrite memory ${slotLabel(slot)}?`,
        body: (
          <p>
            Memory {slotLabel(slot)} currently holds{' '}
            <strong className="text-ink">“{there ? displayName(there.name) : 'unknown'}”</strong>. It will be
            replaced by this patch. This cannot be undone (but you can make a backup first).
          </p>
        ),
        confirmLabel: 'Overwrite',
        danger: true,
      });
      if (!ok) return;
    }
    setDialog(null);
    await store.save(slot);
  };

  const selectSlot = async (slot: number) => {
    if (slot === s.currentSlot && !s.dirty) return;
    if (s.dirty) {
      const r = await confirm({
        title: 'Discard unsaved changes?',
        body: `“${displayName(s.slots[s.currentSlot]?.name ?? '')}” has edits that are not saved. Switching patches reloads the stored version on the pedal.`,
        confirmLabel: 'Discard & switch',
        danger: true,
        altLabel: 'Save, then switch',
      });
      if (r === false) return;
      if (r === 'alt' && !(await store.save())) return;
    }
    await store.selectSlot(slot);
  };

  const addAfterSelection = (id: number) => {
    const at = count === 0 ? 0 : Math.min(s.selected + 1, count);
    void store.addEffect(at, id);
  };

  // Keyboard shortcuts for perpetual intermediates
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : document.body;
      const typing = t.closest('input, textarea, select, [contenteditable]');
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        if (typing) return;
        e.preventDefault();
        void (e.shiftKey ? store.redo() : store.undo());
      } else if (mod && e.key.toLowerCase() === 'y') {
        if (typing) return;
        e.preventDefault();
        void store.redo();
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void save();
      } else if (!typing && !mod && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        store.toggleChainBypass();
      } else if (
        !typing &&
        !mod &&
        (e.key === 'Delete' || e.key === 'Backspace') &&
        t.closest('[aria-roledescription="effect pedal"]')
      ) {
        e.preventDefault();
        void store.removeEffect(editorStore.getState().selected);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onDragStart = (e: DragStartEvent) => setDragId(String(e.active.id));
  const onDragOver = (e: DragOverEvent) => setOverId(e.over ? String(e.over.id) : null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragId(null);
    setOverId(null);
    const action = resolveDrop(e.active.id, e.over?.id, editorStore.getState().keys, count);
    if (!action) return;
    if (action.type === 'add') void store.addEffect(action.index, action.effectId);
    else if (action.type === 'replace') void store.replaceEffect(action.index, action.effectId);
    else if (action.type === 'move') void store.moveEffect(action.from, action.to);
    else if (action.type === 'remove') void store.removeEffect(action.index);
  };

  const drag = dragId ? parseDragId(dragId) : null;
  const overlayDef =
    drag?.kind === 'lib'
      ? s.profile.effects.get(drag.effectId)
      : drag?.kind === 'fx'
        ? s.profile.effects.get(patch.effects[s.keys.indexOf(drag.key)]?.id ?? -1)
        : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setDragId(null);
        setOverId(null);
      }}
      accessibility={{
        screenReaderInstructions: {
          draggable:
            'Press space or enter to pick up a pedal, use the arrow keys to move it, and press space or enter again to drop it.',
        },
      }}
    >
      <div className="flex h-full flex-col">
        <DemoBanner />
        <Header
          onSave={() => save()}
          onSaveAs={() => setDialog('saveAs')}
          onBackup={() => setDialog('backup')}
          onFactory={() => setDialog('factory')}
          onLibrary={() => setDialog('library')}
          onToggleLog={() => setShowLog((v) => !v)}
        />
        <div className="grid min-h-0 flex-1 grid-cols-[15rem_minmax(0,1fr)_20rem] gap-3 p-3">
          <PatchList
            slots={s.slots}
            current={s.currentSlot}
            dirty={s.dirty}
            loading={s.slotsLoading}
            changed={changedFromFactory}
            onSelect={selectSlot}
            onReload={() => store.loadAllSlots(true)}
          />
          <main className="flex min-h-0 flex-col gap-3 overflow-y-auto">
            <Pedalboard
              patch={patch}
              keys={s.keys}
              profile={s.profile}
              selected={s.selected}
              dragKind={drag?.kind ?? null}
              overId={overId}
              onSelect={(i) => store.selectEffect(i)}
              onToggle={(i) => store.toggleEffect(i)}
              onBypassAll={() => store.toggleChainBypass()}
              onParam={(i, pos, v) => store.setParam(i, pos, v)}
            />
            <ParamPanel
              patch={patch}
              index={s.selected}
              profile={s.profile}
              onParam={(pos, v) => store.setParam(s.selected, pos, v)}
              onToggle={() => store.toggleEffect(s.selected)}
              onRemove={() => store.removeEffect(s.selected)}
              onMove={(to) => store.moveEffect(s.selected, to)}
            />
            {showLog && <MidiLog onClose={() => setShowLog(false)} />}
          </main>
          <EffectBrowser
            profile={s.profile}
            canAdd={(id) => canAddEffect(patch, s.profile, id)}
            onAdd={addAfterSelection}
            onCompare={setCompare}
          />
        </div>
      </div>
      <DragOverlay dropAnimation={{ duration: 200, easing: 'ease-out' }}>
        {overlayDef ? (
          <div
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold tracking-tight text-white uppercase shadow-2xl shadow-black/60"
            style={{ background: `var(--color-fx-${overlayDef.category})` }}
          >
            {s.profile.info[idHex(overlayDef.id)]?.title ?? overlayDef.name}
          </div>
        ) : null}
      </DragOverlay>
      {compare && (
        <CompareDialog
          profile={s.profile}
          category={compare}
          onClose={() => setCompare(null)}
          onAdd={(id) => {
            setCompare(null);
            addAfterSelection(id);
          }}
        />
      )}
      {dialog === 'saveAs' && (
        <SaveAsDialog
          slots={s.slots}
          current={s.currentSlot}
          onClose={() => setDialog(null)}
          onSave={(slot) => save(slot)}
        />
      )}
      {dialog === 'backup' && <BackupDialog onClose={() => setDialog(null)} />}
      {dialog === 'library' && <LibraryDialog onClose={() => setDialog(null)} />}
      {dialog === 'factory' && <FactoryDialog onClose={() => setDialog(null)} />}
    </DndContext>
  );
}

export function App() {
  const connected = useEditor((s) => s.status === 'connected' && !!s.patch);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.has('demo')) void editorStore.getState().connect('demo');
  }, []);
  useEffect(() => {
    const bye = () => void editorStore.getState().device?.close();
    window.addEventListener('beforeunload', bye);
    return () => window.removeEventListener('beforeunload', bye);
  }, []);
  return (
    <ConfirmProvider>
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1">{connected ? <Editor /> : <ConnectScreen />}</div>
        <Footer />
      </div>
      <Toasts />
    </ConfirmProvider>
  );
}
