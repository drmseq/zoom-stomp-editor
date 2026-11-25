import { useState } from 'react';
import { editorStore, useEditor } from '../../state/store';
import {
  BackupFormatError,
  backupFileName,
  backupToJson,
  backupToSyx,
  downloadFile,
  parseBackupFile,
  type Backup,
} from '../../library/backup';
import { displayName, slotLabel } from '../format';
import { useConfirm } from './Confirm';
import { Modal } from './Modal';
import { Icon } from './Icon';

/**
 * Backup: read every memory and download it (.json, or .syx for other librarians).
 * Restore: open a file, preview, choose which patches go where, then write and verify.
 * Every memory about to be overwritten is first copied into the browser library.
 */
export function BackupDialog({ onClose }: { onClose: () => void }) {
  const info = useEditor((s) => s.info);
  const slots = useEditor((s) => s.slots);
  const busy = useEditor((s) => s.busy);
  const confirm = useConfirm();
  const [file, setFile] = useState<{ name: string; backup: Backup } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [targets, setTargets] = useState<Record<number, number>>({});
  const [working, setWorking] = useState(false);

  if (!info) return null;
  const opts = { device: info.profile.name, patchLength: info.patchLength, perBank: info.perBank };

  const doBackup = async (kind: 'json' | 'syx') => {
    setWorking(true);
    const b = await editorStore.getState().buildBackup();
    setWorking(false);
    if (!b) return;
    if (kind === 'json') downloadFile(backupFileName(b.device, 'json'), backupToJson(b), 'application/json');
    else
      downloadFile(
        backupFileName(b.device, 'syx'),
        backupToSyx(b, editorStore.getState().device!.deviceId, info.perBank),
        'application/octet-stream',
      );
    editorStore.getState().notify('success', `Backed up ${b.slots.length} patches`);
  };

  const onFile = async (f: File | undefined) => {
    setError(null);
    setFile(null);
    if (!f) return;
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const backup = parseBackupFile(bytes, opts);
      setFile({ name: f.name, backup });
      const p: Record<number, boolean> = {};
      const t: Record<number, number> = {};
      backup.slots.forEach((s, i) => {
        p[i] = backup.slots.length === 1 ? true : !(displayName(s.name) === 'Empty');
        t[i] = s.slot >= 0 ? s.slot : editorStore.getState().currentSlot;
      });
      setPicked(p);
      setTargets(t);
    } catch (e) {
      setError(
        e instanceof BackupFormatError ? e.message : `Could not read the file: ${(e as Error).message}`,
      );
    }
  };

  const chosen = file ? file.backup.slots.map((_, i) => i).filter((i) => picked[i]) : [];

  const doRestore = async () => {
    if (!file || !chosen.length) return;
    const list = chosen.map((i) => ({ index: i, slot: targets[i] }));
    const ok = await confirm({
      title: `Overwrite ${list.length} patch memor${list.length === 1 ? 'y' : 'ies'}?`,
      body: (
        <>
          <p>
            These memories on the pedal will be replaced:{' '}
            <strong className="text-ink">{list.map((t) => slotLabel(t.slot)).join(', ')}</strong>.
          </p>
          <p className="mt-2">
            Their current contents are copied to the browser library first, so you can get them back.
          </p>
        </>
      ),
      confirmLabel: 'Overwrite',
      danger: true,
    });
    if (!ok) return;
    setWorking(true);
    const n = await editorStore.getState().restore(file.backup, list);
    setWorking(false);
    if (n === list.length) onClose();
  };

  const loadIntoEditBuffer = async () => {
    if (!file) return;
    const i = chosen[0] ?? 0;
    await editorStore.getState().loadPatchData(file.backup.slots[i].data, file.backup.slots[i].name);
    onClose();
  };

  const allLoaded = slots.every(Boolean);
  return (
    <Modal title="Back up & restore" onClose={onClose} width="max-w-2xl">
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Back up the pedal</h3>
        <p className="text-sm text-ink-muted">
          Reads all {info.patchCount} memories{allLoaded ? ' (already read)' : ''} and saves them to a file on
          this computer.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => doBackup('json')}
            disabled={working}
          >
            <Icon name="download" size={16} /> Download backup (.json)
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => doBackup('syx')}
            disabled={working}
          >
            .syx bank
          </button>
        </div>
      </section>
      <hr className="my-5 border-line" />
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Restore from a file</h3>
        <label className="btn btn-secondary cursor-pointer">
          <Icon name="upload" size={16} /> Choose backup or patch file…
          <input
            type="file"
            accept=".json,.syx,application/json"
            className="sr-only"
            onChange={(e) => onFile(e.target.files?.[0])}
            data-testid="restore-file"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {file && (
          <div className="space-y-3">
            <p className="text-sm text-ink-muted">
              <span className="text-ink">{file.name}</span>: {file.backup.slots.length} patch
              {file.backup.slots.length === 1 ? '' : 'es'}
              {file.backup.createdAt && file.backup.slots.length > 1
                ? `, from ${new Date(file.backup.createdAt).toLocaleString()}`
                : ''}
            </p>
            <div className="max-h-72 overflow-y-auto rounded-md border border-line">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface-2">
                  <tr className="text-left">
                    <th className="w-10 px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={chosen.length === file.backup.slots.length}
                        onChange={(e) =>
                          setPicked(
                            Object.fromEntries(file.backup.slots.map((_, i) => [i, e.target.checked])),
                          )
                        }
                      />
                    </th>
                    <th className="label-caps px-2 py-2">Patch in file</th>
                    <th className="label-caps px-2 py-2">Write to memory</th>
                    <th className="label-caps px-2 py-2">Currently there</th>
                  </tr>
                </thead>
                <tbody>
                  {file.backup.slots.map((s, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="px-3 py-1.5">
                        <input
                          type="checkbox"
                          checked={!!picked[i]}
                          onChange={(e) => setPicked({ ...picked, [i]: e.target.checked })}
                          aria-label={`Restore ${displayName(s.name)}`}
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        {s.slot >= 0 && (
                          <span className="mr-2 font-mono text-xs text-ink-faint">{slotLabel(s.slot)}</span>
                        )}
                        {displayName(s.name)}
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          className="field h-7 py-0 text-xs"
                          value={targets[i]}
                          onChange={(e) => setTargets({ ...targets, [i]: Number(e.target.value) })}
                          aria-label={`Target memory for ${displayName(s.name)}`}
                        >
                          {slots.map((_, k) => (
                            <option key={k} value={k}>
                              {slotLabel(k)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1.5 text-ink-muted">
                        {slots[targets[i]] ? displayName(slots[targets[i]]!.name) : '…'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              {file.backup.slots.length === 1 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={loadIntoEditBuffer}
                  disabled={!!busy}
                >
                  Load into editor (no save)
                </button>
              )}
              <button
                type="button"
                className="btn btn-danger"
                onClick={doRestore}
                disabled={!chosen.length || working}
              >
                Write {chosen.length} to pedal…
              </button>
            </div>
          </div>
        )}
      </section>
    </Modal>
  );
}
