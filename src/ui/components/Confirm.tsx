import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Modal } from './Modal';

export interface ConfirmOptions {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Optional third choice, e.g. "Save first". Resolves to 'alt'. */
  altLabel?: string;
}
type Result = boolean | 'alt';
type ConfirmFn = (o: ConfirmOptions) => Promise<Result>;

const Ctx = createContext<ConfirmFn>(async () => false);

/** Confirmation is reserved for actions that undo cannot reverse (overwriting pedal memory, discarding edits). */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (r: Result) => void }) | null>(null);
  const confirm = useCallback<ConfirmFn>((o) => new Promise((resolve) => setState({ ...o, resolve })), []);
  const close = (r: Result) => {
    state?.resolve(r);
    setState(null);
  };
  return (
    <Ctx.Provider value={confirm}>
      {children}
      {state && (
        <Modal
          title={state.title}
          onClose={() => close(false)}
          initialFocus="[data-cancel]"
          footer={
            <>
              <button type="button" data-cancel className="btn btn-ghost" onClick={() => close(false)}>
                Cancel
              </button>
              {state.altLabel && (
                <button type="button" className="btn btn-secondary" onClick={() => close('alt')}>
                  {state.altLabel}
                </button>
              )}
              <button
                type="button"
                className={`btn ${state.danger ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => close(true)}
              >
                {state.confirmLabel}
              </button>
            </>
          }
        >
          <div className="text-sm leading-relaxed text-ink-muted">{state.body}</div>
        </Modal>
      )}
    </Ctx.Provider>
  );
}

export const useConfirm = () => useContext(Ctx);
