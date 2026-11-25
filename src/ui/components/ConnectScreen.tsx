import { useEditor, editorStore } from '../../state/store';
import { Icon } from './Icon';

/** Empty state: the story starts here. Connect the pedal or try the simulated one. */
export function ConnectScreen() {
  const status = useEditor((s) => s.status);
  const error = useEditor((s) => s.error);
  const connecting = status === 'connecting';
  return (
    <main className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-xl text-center">
        <div className="mx-auto mb-6 flex size-16 items-center justify-center rounded-2xl bg-accent/15 text-accent">
          <Icon name="plug" size={30} />
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Stomp Editor</h1>
        <p className="mt-2 leading-relaxed text-ink-muted">
          Build and tweak patches for your Zoom MS-70CDR+ in the browser. Every change is sent to the pedal
          instantly.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <button
            type="button"
            className="btn btn-primary h-11 px-5 text-base"
            onClick={() => editorStore.getState().connect('midi')}
            disabled={connecting}
          >
            {connecting ? 'Connecting…' : 'Connect pedal'}
          </button>
          <button
            type="button"
            className="btn btn-secondary h-11 px-5 text-base"
            onClick={() => editorStore.getState().connect('demo')}
            disabled={connecting}
          >
            Try the demo
          </button>
        </div>
        {error && (
          <p
            role="alert"
            className="mx-auto mt-6 max-w-md rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-ink"
          >
            {error}
          </p>
        )}
        <ul className="mx-auto mt-10 max-w-md space-y-2 text-left text-sm text-ink-muted">
          <li className="flex gap-2">
            <Icon name="check" size={16} className="mt-0.5 shrink-0 text-success" />
            <span>
              Connect the pedal with a USB cable, then click <em>Connect pedal</em> and allow MIDI with SysEx
              access.
            </span>
          </li>
          <li className="flex gap-2">
            <Icon name="check" size={16} className="mt-0.5 shrink-0 text-success" />
            Works in Chrome, Edge and other Chromium browsers on desktop. Safari has no Web MIDI.
          </li>
          <li className="flex gap-2">
            <Icon name="check" size={16} className="mt-0.5 shrink-0 text-success" />
            Close Handy Guitar Lab and other editors first. Only one app should talk to the pedal.
          </li>
        </ul>
      </div>
    </main>
  );
}
