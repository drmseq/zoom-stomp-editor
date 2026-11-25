import { editorStore, useEditor } from '../../state/store';
import { Icon } from './Icon';

/** Demo mode must be impossible to mistake for the real pedal. */
export function DemoBanner() {
  const demo = useEditor((s) => s.demo && s.status === 'connected');
  if (!demo) return null;
  const switchToPedal = async () => {
    await editorStore.getState().disconnect();
    const url = new URL(location.href);
    url.searchParams.delete('demo');
    history.replaceState(null, '', url);
    await editorStore.getState().connect('midi');
  };
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-3 bg-warning px-4 py-2 text-sm font-medium text-zinc-950"
    >
      <Icon name="alert" size={16} />
      <span>
        <strong>Demo mode:</strong> you are editing a simulated pedal. Nothing is sent to your MS-70CDR+.
      </span>
      <button
        type="button"
        onClick={switchToPedal}
        className="rounded-md bg-zinc-950 px-3 py-1 text-xs font-semibold text-warning hover:bg-zinc-800"
      >
        Connect my real pedal
      </button>
    </div>
  );
}
