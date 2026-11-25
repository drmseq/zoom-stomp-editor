import { useEffect, useState } from 'react';
import { getName, getTempo } from '../../patch/ptcf';
import { editorStore, useEditor } from '../../state/store';
import { displayName, slotLabel } from '../format';
import { Icon } from './Icon';

interface Props {
  onSave: () => void;
  onSaveAs: () => void;
  onBackup: () => void;
  onFactory: () => void;
  onLibrary: () => void;
  onToggleLog: () => void;
}

function NameField() {
  const patch = useEditor((s) => s.patch);
  const max = useEditor((s) => s.profile.nameLength);
  const stored = patch ? getName(patch) : '';
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [stored]);
  const commit = () => {
    if (draft !== null && draft !== stored) void editorStore.getState().rename(draft);
    setDraft(null);
  };
  return (
    <input
      aria-label="Patch name"
      className="h-9 w-64 rounded-md border border-transparent bg-transparent px-2 text-lg font-semibold tracking-tight text-ink hover:border-line-strong focus:border-accent focus:bg-surface-2 focus:outline-none"
      value={draft ?? displayName(stored)}
      maxLength={max}
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setDraft(null);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

function TempoField() {
  const patch = useEditor((s) => s.patch);
  const [lo, hi] = useEditor((s) => s.profile.tempoRange);
  const tempo = patch ? getTempo(patch) : 120;
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = Number(draft);
    if (draft !== null && Number.isFinite(n)) editorStore.getState().setTempo(n);
    setDraft(null);
  };
  return (
    <label
      className="flex items-center gap-1.5 text-sm text-ink-muted"
      title={`Patch tempo, ${lo}–${hi} BPM (used by tempo-synced effects)`}
    >
      <span className="label-caps">BPM</span>
      <input
        type="number"
        min={lo}
        max={hi}
        className="field h-8 w-[4.5rem] px-2 font-mono tabular-nums"
        value={draft ?? tempo}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            editorStore.getState().setTempo(tempo + (e.key === 'ArrowUp' ? 1 : -1));
          }
        }}
        aria-label="Tempo in BPM"
      />
    </label>
  );
}

export function Header({ onSave, onSaveAs, onBackup, onFactory, onLibrary, onToggleLog }: Props) {
  const info = useEditor((s) => s.info);
  const demo = useEditor((s) => s.demo);
  const current = useEditor((s) => s.currentSlot);
  const dirty = useEditor((s) => s.dirty);
  const busy = useEditor((s) => s.busy);
  const canUndo = useEditor((s) => s.undoStack.length > 0);
  const canRedo = useEditor((s) => s.redoStack.length > 0);
  const stored = useEditor((s) => s.slots[s.currentSlot]);

  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface-1 px-4 py-2.5">
      <div className="flex items-center gap-3">
        <span
          className="font-mono text-2xl font-semibold tabular-nums text-accent"
          title={stored ? `Memory ${slotLabel(current)}: ${displayName(stored.name)}` : undefined}
        >
          {slotLabel(current)}
        </span>
        <NameField />
        {dirty && (
          <span
            className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning"
            title="The edit buffer differs from the stored patch"
          >
            Edited
          </span>
        )}
      </div>
      <TempoField />
      <div className="flex items-center">
        <button
          type="button"
          className="icon-btn"
          onClick={() => editorStore.getState().undo()}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
        >
          <Icon name="undo" />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => editorStore.getState().redo()}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
        >
          <Icon name="redo" />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => editorStore.getState().reloadPatch()}
          aria-label="Reload from pedal"
          title="Re-read the patch from the pedal"
        >
          <Icon name="refresh" />
        </button>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <span className="hidden text-xs text-ink-faint 2xl:inline" aria-live="polite">
          {busy ? `${busy}…` : ''}
        </span>
        {/* Labels collapse to icons below 1536 px so the header stays on one row. */}
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onLibrary}
          aria-label="Library"
          title="Browser library"
        >
          <Icon name="library" size={16} /> <span className="hidden 2xl:inline">Library</span>
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onFactory}
          aria-label="Factory reset"
          title="Restore memories to the factory presets"
        >
          <Icon name="factory" size={16} /> <span className="hidden 2xl:inline">Factory reset</span>
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onBackup}
          aria-label="Backup"
          title="Back up & restore"
        >
          <Icon name="download" size={16} /> <span className="hidden 2xl:inline">Backup</span>
        </button>
        <div className="flex">
          <button
            type="button"
            className="btn btn-primary rounded-r-none"
            onClick={onSave}
            title="Save to the current memory (Ctrl+S)"
          >
            <Icon name="save" size={16} /> Save
          </button>
          <button
            type="button"
            className="btn btn-primary rounded-l-none border-l border-black/20 px-2"
            onClick={onSaveAs}
            aria-label="Save to another memory"
            title="Save to another memory…"
          >
            <Icon name="chevronDown" size={16} />
          </button>
        </div>
        <button
          type="button"
          onClick={onToggleLog}
          className="flex items-center gap-2 rounded-full border border-line-strong px-3 py-1 text-xs text-ink-muted hover:text-ink"
          title="Show the MIDI log"
        >
          <span className={`size-2 rounded-full ${demo ? 'bg-warning' : 'bg-success'}`} aria-hidden="true" />
          {info ? `${info.profile.name} · fw ${info.firmware}` : ''}
          {demo ? ' · demo' : ''}
        </button>
      </div>
    </header>
  );
}
