import type { ParamDef } from '../../devices/types';
import { formatValue } from '../../devices/catalog';
import { Knob } from './Knob';

interface Props {
  param: ParamDef;
  value: number;
  onChange: (raw: number) => void;
  color?: string;
  context?: string;
}

const isWordList = (p: ParamDef) => !!p.values && p.values.some((v) => !/^-?[\d.]+$/.test(v));

/**
 * Chooses the right control for a parameter:
 *   2-value word list (OFF/ON, MONO/STEREO …) → segmented switch
 *   short word list (≤ 6)                     → segmented buttons
 *   anything else                             → knob
 */
export function ParamControl({ param, value, onChange, color, context }: Props) {
  if (isWordList(param) && param.max + 1 <= 6) {
    const label = context ? `${context} ${param.name}` : param.name;
    return (
      <div className="flex min-w-24 flex-col items-center gap-1.5">
        <div
          role="radiogroup"
          aria-label={label}
          className="flex rounded-md border border-line-strong bg-surface-2 p-0.5"
        >
          {param.values!.map((_, i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={value === i}
              onClick={() => onChange(i)}
              className={`rounded px-2 py-1 text-[11px] font-semibold tracking-wide transition-colors duration-150 ${
                value === i ? 'text-accent-ink' : 'text-ink-muted hover:text-ink'
              }`}
              style={value === i ? { background: color ?? 'var(--color-accent)' } : undefined}
            >
              {formatValue(param, i)}
            </button>
          ))}
        </div>
        <span className="text-[10px] font-semibold tracking-wide text-ink-muted uppercase">{param.name}</span>
      </div>
    );
  }
  return <Knob param={param} value={value} onChange={onChange} color={color} context={context} />;
}
