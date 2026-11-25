import { useMemo, useState } from 'react';
import { editorStore, useEditor } from '../../state/store';
import { getName, parsePatch } from '../../patch/ptcf';
import { toHex } from '../../midi/sysex';
import { displayName, slotLabel } from '../format';
import { useConfirm } from './Confirm';
import { Modal } from './Modal';
import { Icon } from './Icon';

const ptcf = (d: Uint8Array) => toHex(d.subarray(0, d[4] | (d[5] << 8)));

/**
 * Put memories back to the factory presets that shipped with the pedal.
 * Default selection = every memory that differs from factory.
 */
export function FactoryDialog({ onClose }: { onClose: () => void }) {
  const factory = useEditor((s) => s.factory);
  const slots = useEditor((s) => s.slots);
  const busy = useEditor((s) => s.busy);
  const confirm = useConfirm();
  const rows = useMemo(
    () =>
      (factory?.slots ?? []).map((data, i) => ({
        slot: i,
        factoryName: displayName(getName(parsePatch(data))),
        currentName: slots[i] ? displayName(slots[i]!.name) : null,
        modified: slots[i] ? ptcf(slots[i]!.data) !== ptcf(data) : null,
      })),
    [factory, slots],
  );
  const modified = rows.filter((r) => r.modified).map((r) => r.slot);
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const chosen = picked ?? new Set(modified);
  const loading = rows.some((r) => r.modified === null);

  if (!factory)
    return (
      <Modal title="Factory presets" onClose={onClose}>
        <p className="text-sm text-ink-muted">Loading the factory bank…</p>
      </Modal>
    );

  const toggle = (slot: number, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(slot);
    else next.delete(slot);
    setPicked(next);
  };

  const doRestore = async () => {
    const list = [...chosen].sort((a, b) => a - b);
    if (!list.length) return;
    const ok = await confirm({
      title: `Restore ${list.length} memor${list.length === 1 ? 'y' : 'ies'} to factory?`,
      body: (
        <>
          <p>
            These memories will be replaced by their factory presets:{' '}
            <strong className="text-ink">
              {list.length > 12
                ? `${list
                    .slice(0, 12)
                    .map((s) => slotLabel(s))
                    .join(', ')} and ${list.length - 12} more`
                : list.map((s) => slotLabel(s)).join(', ')}
            </strong>
            .
          </p>
          <p className="mt-2">
            What is in them now is copied to the browser library first, so you can get it back.
          </p>
        </>
      ),
      confirmLabel: 'Restore factory presets',
      danger: true,
    });
    if (!ok) return;
    await editorStore.getState().restoreFactory(list);
    setPicked(null);
  };

  return (
    <Modal title="Factory presets" onClose={onClose} width="max-w-3xl">
      <div className="mb-4 space-y-1 text-sm text-ink-muted">
        <p>
          Put memories back to the presets the pedal shipped with (firmware {factory.firmware}, preset version{' '}
          {factory.presetVersion}). Unlike the pedal’s own FACTORY RESET, this changes only the memories you
          choose and keeps your settings.
        </p>
        <p className="text-xs text-ink-faint">Source: {factory.verified}.</p>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ink" data-testid="factory-summary">
          {loading
            ? 'Reading the pedal…'
            : modified.length
              ? `${modified.length} memor${modified.length === 1 ? 'y differs' : 'ies differ'} from factory`
              : 'Every memory matches its factory preset'}
        </span>
        <span className="ml-auto flex gap-1">
          <button
            type="button"
            className="btn btn-ghost h-7 px-2 text-xs"
            onClick={() => setPicked(new Set(modified))}
          >
            Select changed
          </button>
          <button
            type="button"
            className="btn btn-ghost h-7 px-2 text-xs"
            onClick={() => setPicked(new Set(rows.map((r) => r.slot)))}
          >
            Select all
          </button>
          <button
            type="button"
            className="btn btn-ghost h-7 px-2 text-xs"
            onClick={() => setPicked(new Set())}
          >
            Select none
          </button>
        </span>
      </div>
      <div className="max-h-96 overflow-y-auto rounded-md border border-line">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-surface-2 text-left">
            <tr>
              <th className="w-10 px-3 py-2" aria-label="Selected" />
              <th className="label-caps px-2 py-2">Memory</th>
              <th className="label-caps px-2 py-2">On the pedal now</th>
              <th className="label-caps px-2 py-2">Factory preset</th>
              <th className="label-caps px-2 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.slot} className="border-t border-line">
                <td className="px-3 py-1.5">
                  <input
                    type="checkbox"
                    checked={chosen.has(r.slot)}
                    onChange={(e) => toggle(r.slot, e.target.checked)}
                    aria-label={`Restore memory ${slotLabel(r.slot)} to factory`}
                  />
                </td>
                <td className="px-2 py-1.5 font-mono text-xs text-ink-faint">{slotLabel(r.slot)}</td>
                <td className="px-2 py-1.5">{r.currentName ?? '…'}</td>
                <td className="px-2 py-1.5 text-ink-muted">{r.factoryName}</td>
                <td className="px-2 py-1.5">
                  {r.modified === null ? (
                    <span className="text-ink-faint">…</span>
                  ) : r.modified ? (
                    <span className="text-warning">Changed</span>
                  ) : (
                    <span className="flex items-center gap-1 text-success">
                      <Icon name="check" size={14} /> Factory
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          className="btn btn-danger"
          onClick={doRestore}
          disabled={!chosen.size || !!busy}
        >
          Restore {chosen.size} to factory…
        </button>
      </div>
    </Modal>
  );
}
