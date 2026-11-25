import type { DeviceProfile } from '../../devices/types';
import { idHex, isHiddenParam } from '../../devices/catalog';
import { LINE_SEL_EFFECT_IDS, type Patch } from '../../patch/ptcf';
import { ParamControl } from './ParamControl';
import { EffectInfoCard } from './EffectInfoCard';
import { Icon } from './Icon';
import { footswitchRole } from '../../devices/footswitch';

interface Props {
  patch: Patch;
  index: number;
  profile: DeviceProfile;
  onParam: (position: number, value: number) => void;
  onToggle: () => void;
  onRemove: () => void;
  onMove: (to: number) => void;
}

/** Every parameter of the selected effect, plus what the algorithm is and when to use it. */
export function ParamPanel({ patch, index, profile, onParam, onToggle, onRemove, onMove }: Props) {
  const slot = patch.effects[index];
  if (!slot || slot.id === 0)
    return (
      <section
        className="panel flex flex-1 items-center justify-center p-8 text-sm text-ink-muted"
        aria-label="Effect parameters"
      >
        Select a pedal to edit its parameters.
      </section>
    );
  const def = profile.effects.get(slot.id);
  const info = profile.info[idHex(slot.id)];
  const color = def ? `var(--color-fx-${def.category})` : undefined;
  const name = info?.title ?? def?.name ?? 'Unknown effect';
  const params = (def?.params ?? []).map((p, i) => ({ p, i })).filter(({ p }) => !isHiddenParam(p));
  const count = patch.effects.length;
  const router = LINE_SEL_EFFECT_IDS.includes(slot.id);
  const fs = footswitchRole(profile, def, slot.params);

  return (
    <section
      className="panel grid min-h-0 flex-1 grid-cols-1 gap-0 lg:grid-cols-[1fr_22rem]"
      aria-label={`${name} parameters`}
    >
      <div className="min-w-0 p-4">
        <header className="mb-4 flex flex-wrap items-center gap-3">
          <span className="size-3 rounded-full" style={{ background: color }} aria-hidden="true" />
          <h2 className="text-lg font-semibold tracking-tight">{name}</h2>
          <span className="text-xs text-ink-faint tabular-nums">
            slot {index + 1}/{count}
          </span>
          <div className="ml-auto flex items-center gap-1">
            {/* The chain runs right → left: toward the output is a step to the LEFT. */}
            <button
              type="button"
              className="btn btn-ghost h-8 px-2 text-xs"
              onClick={() => onMove(index + 1)}
              disabled={index >= count - 1}
              aria-label="Move toward output"
              title="Move toward the output (left)"
            >
              <Icon name="arrowLeft" size={16} /> OUT
            </button>
            <button
              type="button"
              className="btn btn-ghost h-8 px-2 text-xs"
              onClick={() => onMove(index - 1)}
              disabled={index === 0}
              aria-label="Move toward input"
              title="Move toward the input (right)"
            >
              IN <Icon name="arrowRight" size={16} />
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={slot.enabled}
              onClick={onToggle}
              className={`btn h-8 ${slot.enabled || router ? 'btn-secondary' : 'btn-ghost'}`}
              title={
                router
                  ? 'Line Selector cannot be bypassed: it sends the signal to the next effect or straight to the output'
                  : 'Bypass on/off'
              }
            >
              <Icon
                name={router ? 'swap' : 'power'}
                size={16}
                className={router ? 'text-accent' : slot.enabled ? 'text-success' : 'text-ink-faint'}
              />
              {router ? (slot.enabled ? 'To next effect' : 'To output') : slot.enabled ? 'On' : 'Bypassed'}
            </button>
            <button
              type="button"
              className="icon-btn hover:text-danger"
              onClick={onRemove}
              aria-label={`Remove ${name}`}
              title="Remove (undo with Ctrl+Z)"
            >
              <Icon name="trash" />
            </button>
          </div>
        </header>
        {fs && (
          <p
            className="-mt-2 mb-4 flex items-center gap-2 text-sm text-ink-muted"
            data-testid="footswitch-role"
          >
            <span className="rounded bg-surface-3 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-ink uppercase">
              Footswitch · {fs.label}
            </span>
            {fs.hint}
          </p>
        )}
        {params.length ? (
          <div className="flex flex-wrap gap-x-6 gap-y-6">
            {params.map(({ p, i }) => (
              <div
                key={i}
                className={fs?.param === i ? 'rounded-lg p-1 ring-1 ring-accent/60' : ''}
                title={fs?.param === i ? 'Sets the footswitch function' : undefined}
              >
                <ParamControl
                  param={p}
                  value={slot.params[i]}
                  onChange={(v) => onParam(i, v)}
                  color={color}
                  context={name}
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">
            This module has no parameters. Set the patch tempo in the header.
          </p>
        )}
        <p className="mt-5 text-xs text-ink-faint">
          Drag a knob up/down (Shift = fine), use the arrow keys, or double-click to reset. Changes are sent
          to the pedal instantly.
        </p>
      </div>
      {def && (
        <aside
          className="border-t border-line bg-surface-2/40 p-4 lg:border-t-0 lg:border-l"
          aria-label="About this effect"
        >
          <EffectInfoCard def={def} info={info} />
        </aside>
      )}
    </section>
  );
}
