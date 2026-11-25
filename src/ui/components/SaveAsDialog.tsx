import { useState } from 'react';
import type { SlotEntry } from '../../state/store';
import { displayName, slotLabel } from '../format';
import { Modal } from './Modal';

/** Choose the memory to store the current patch in. */
export function SaveAsDialog({
  slots,
  current,
  onClose,
  onSave,
}: {
  slots: (SlotEntry | null)[];
  current: number;
  onClose: () => void;
  onSave: (slot: number) => void;
}) {
  const [target, setTarget] = useState(current);
  return (
    <Modal
      title="Save patch to…"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onSave(target)}>
            Save to {slotLabel(target)}
          </button>
        </>
      }
    >
      <label className="label-caps mb-2 block" htmlFor="save-target">
        Memory
      </label>
      <select
        id="save-target"
        className="field h-80 w-full py-1 font-mono text-sm [&>option]:rounded [&>option]:px-2 [&>option]:py-1"
        value={target}
        onChange={(e) => setTarget(Number(e.target.value))}
        size={12}
      >
        {slots.map((s, i) => (
          <option key={i} value={i}>
            {slotLabel(i)} {s ? displayName(s.name) : '…'}
            {i === current ? ' (current)' : ''}
          </option>
        ))}
      </select>
    </Modal>
  );
}
