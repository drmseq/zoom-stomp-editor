import type { SlotEntry } from '../../state/store';
import { displayName, slotLabel } from '../format';
import { Icon } from './Icon';

interface Props {
  slots: (SlotEntry | null)[];
  current: number;
  dirty: boolean;
  loading: { done: number; total: number } | null;
  /** Per memory: true = differs from its factory preset. */
  changed?: boolean[];
  onSelect: (slot: number) => void;
  onReload: () => void;
}

/** The pedal's 100 memories. Click to load one on the pedal. */
export function PatchList({ slots, current, dirty, loading, changed, onSelect, onReload }: Props) {
  return (
    <nav className="panel flex min-h-0 flex-col" aria-label="Patch memories">
      <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
        <h2 className="text-sm font-semibold tracking-tight">Patches</h2>
        <button
          type="button"
          className="icon-btn size-7"
          onClick={onReload}
          title="Re-read all names from the pedal"
          aria-label="Re-read patch list"
        >
          <Icon name="refresh" size={15} />
        </button>
      </div>
      {loading && (
        <div
          className="px-3 py-2"
          role="progressbar"
          aria-label="Reading patches"
          aria-valuemin={0}
          aria-valuemax={loading.total}
          aria-valuenow={loading.done}
        >
          <div className="mb-1 flex justify-between text-[11px] text-ink-faint">
            <span>Reading from pedal…</span>
            <span className="tabular-nums">
              {loading.done}/{loading.total}
            </span>
          </div>
          <div className="h-1 overflow-hidden rounded bg-surface-3">
            <div
              className="h-full bg-accent transition-[width] duration-150"
              style={{ width: `${(100 * loading.done) / loading.total}%` }}
            />
          </div>
        </div>
      )}
      <ol className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {slots.map((s, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => onSelect(i)}
              aria-current={i === current ? 'true' : undefined}
              data-testid={`slot-${i}`}
              className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
                i === current ? 'bg-accent/15 text-ink' : 'text-ink-muted hover:bg-surface-3 hover:text-ink'
              }`}
            >
              <span
                className={`font-mono text-xs tabular-nums ${i === current ? 'text-accent' : 'text-ink-faint'}`}
              >
                {slotLabel(i)}
              </span>
              <span
                className={`min-w-0 flex-1 truncate ${s && displayName(s.name) === 'Empty' ? 'text-ink-faint' : ''}`}
              >
                {s ? (
                  displayName(s.name)
                ) : (
                  <span className="inline-block h-3 w-24 animate-pulse rounded bg-surface-3 align-middle" />
                )}
              </span>
              {changed?.[i] && (
                <span
                  className="size-2.5 shrink-0 rounded-full border-2 border-ink-muted"
                  title="Differs from the factory preset"
                  aria-label="changed from factory"
                />
              )}
              {i === current && dirty && (
                <span className="size-2.5 shrink-0 rounded-full bg-warning" title="Unsaved changes" />
              )}
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line px-3 py-2 text-[11px] text-ink-faint">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full border-2 border-ink-muted" aria-hidden="true" /> changed from
          factory
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-warning" aria-hidden="true" /> unsaved
        </span>
      </div>
    </nav>
  );
}
