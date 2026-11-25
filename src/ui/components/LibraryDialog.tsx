import { useEffect, useState } from 'react';
import { deleteFromLibrary, listLibrary, type LibraryEntry } from '../../library/localLibrary';
import { downloadFile, patchToJson } from '../../library/backup';
import { editorStore, useEditor } from '../../state/store';
import { displayName } from '../format';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { useConfirm } from './Confirm';

/** Patches kept in this browser (including automatic backups made before a restore). */
export function LibraryDialog({ onClose }: { onClose: () => void }) {
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [name, setName] = useState('');
  const confirm = useConfirm();
  const patchName = useEditor((s) => (s.patch ? s.patch.nameBytes : null));
  const refresh = () => listLibrary().then(setEntries, () => setEntries([]));
  useEffect(() => {
    void refresh();
  }, []);

  const saveCurrent = async () => {
    await editorStore.getState().saveCurrentToLibrary(name.trim() || undefined);
    setName('');
    await refresh();
  };

  return (
    <Modal title="Browser library" onClose={onClose} width="max-w-2xl">
      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void saveCurrent();
        }}
      >
        <input
          className="field flex-1"
          placeholder="Name (defaults to the patch name)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Library entry name"
        />
        <button type="submit" className="btn btn-primary" disabled={!patchName}>
          <Icon name="save" size={16} /> Save current patch
        </button>
      </form>
      {entries === null ? (
        <p className="text-sm text-ink-muted">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="rounded-md border border-dashed border-line-strong px-4 py-8 text-center text-sm text-ink-muted">
          Nothing here yet. Save patches here to keep more than the pedal’s 100 memories.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {entries.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-ink">{displayName(e.name)}</div>
                <div className="truncate text-xs text-ink-faint">
                  {new Date(e.savedAt).toLocaleString()}
                  {e.note ? ` · ${e.note}` : ''}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary h-8"
                onClick={async () => {
                  await editorStore.getState().loadPatchData(e.data, e.name);
                  onClose();
                }}
              >
                Load
              </button>
              <button
                type="button"
                className="icon-btn"
                title="Download as file"
                aria-label={`Download ${e.name}`}
                onClick={() =>
                  downloadFile(
                    `${displayName(e.name)}.json`,
                    patchToJson(e.device, e.name, e.data),
                    'application/json',
                  )
                }
              >
                <Icon name="download" size={16} />
              </button>
              <button
                type="button"
                className="icon-btn hover:text-danger"
                aria-label={`Delete ${e.name}`}
                onClick={async () => {
                  const ok = await confirm({
                    title: 'Delete from library?',
                    body: `“${displayName(e.name)}” will be removed from this browser.`,
                    confirmLabel: 'Delete',
                    danger: true,
                  });
                  if (!ok) return;
                  await deleteFromLibrary(e.id);
                  await refresh();
                }}
              >
                <Icon name="trash" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
