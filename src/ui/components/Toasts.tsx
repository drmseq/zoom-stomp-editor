import { useEffect, useState } from 'react';
import { useEditor, type Notice } from '../../state/store';
import { Icon } from './Icon';

/** Modeless feedback: success/info fade after 4 s, errors stay until dismissed. */
export function Toasts() {
  const notice = useEditor((s) => s.notice);
  const [items, setItems] = useState<Notice[]>([]);
  useEffect(() => {
    if (!notice) return;
    setItems((xs) => [...xs.filter((x) => x.id !== notice.id).slice(-3), notice]);
    if (notice.kind !== 'error') {
      const t = setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== notice.id)), 4000);
      return () => clearTimeout(t);
    }
  }, [notice]);
  return (
    <div
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-96 flex-col gap-2"
      aria-live="polite"
      role="status"
    >
      {items.map((n) => (
        <div
          key={n.id}
          className="pointer-events-auto flex animate-toast-in items-start gap-3 rounded-lg border border-line-strong bg-surface-2 px-4 py-3 text-sm shadow-xl shadow-black/40"
        >
          <Icon
            name={n.kind === 'error' ? 'alert' : n.kind === 'success' ? 'check' : 'info'}
            className={
              n.kind === 'error' ? 'text-danger' : n.kind === 'success' ? 'text-success' : 'text-accent'
            }
          />
          <p className="flex-1 leading-snug text-ink">{n.text}</p>
          <button
            type="button"
            className="text-ink-faint hover:text-ink"
            aria-label="Dismiss"
            onClick={() => setItems((xs) => xs.filter((x) => x.id !== n.id))}
          >
            <Icon name="x" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
