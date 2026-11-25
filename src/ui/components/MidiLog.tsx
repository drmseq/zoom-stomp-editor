import { useEffect, useState } from 'react';
import { useEditor } from '../../state/store';
import { Icon } from './Icon';

/** Developer view of the last MIDI messages, including any refused by the allowlist. */
export function MidiLog({ onClose }: { onClose: () => void }) {
  const device = useEditor((s) => s.device);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, []);
  if (!device) return null;
  const entries = device.log.slice(-200).reverse();
  return (
    <section className="panel flex max-h-64 flex-col" aria-label="MIDI log">
      <div className="flex items-center gap-3 border-b border-line px-3 py-2 text-xs">
        <Icon name="terminal" size={14} className="text-ink-faint" />
        <span className="font-semibold">MIDI log</span>
        <span className="text-ink-faint">{device.log.length} messages</span>
        <span
          className={device.rejectedCount ? 'text-danger' : 'text-ink-faint'}
          data-testid="rejected-count"
        >
          {device.rejectedCount} rejected by allowlist
        </span>
        <button
          type="button"
          className="icon-btn ml-auto size-6"
          onClick={onClose}
          aria-label="Close MIDI log"
        >
          <Icon name="x" size={14} />
        </button>
      </div>
      <ol className="overflow-y-auto px-3 py-1.5 font-mono text-[11px] leading-5">
        {entries.map((e, i) => (
          <li
            key={i}
            className={
              e.dir === 'rejected' ? 'text-danger' : e.dir === 'out' ? 'text-accent' : 'text-ink-muted'
            }
          >
            <span className="mr-2 inline-block w-14 text-ink-faint">
              {e.dir === 'out' ? '→ out' : e.dir === 'in' ? '← in' : '✕ ref'}
            </span>
            {e.hex}
          </li>
        ))}
      </ol>
    </section>
  );
}
