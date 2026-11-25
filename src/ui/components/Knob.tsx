import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import type { ParamDef } from '../../devices/types';
import { formatValue } from '../../devices/catalog';

interface KnobProps {
  param: ParamDef;
  value: number;
  onChange: (raw: number) => void;
  color?: string;
  size?: 'sm' | 'md';
  /** Accessible name prefix, e.g. the effect name. */
  context?: string;
  showLabel?: boolean;
}

const SWEEP = 270;
const START = -135;

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const [x1, y1] = polar(cx, cy, r, from);
  const [x2, y2] = polar(cx, cy, r, to);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
}

/**
 * Rotary control (ARIA slider).
 * Drag vertically (Shift = fine), mouse wheel, arrow keys (±1), PageUp/PageDown (±10%),
 * Home/End; double-click resets to the default value.
 */
export function Knob({
  param,
  value,
  onChange,
  color = 'var(--color-accent)',
  size = 'md',
  context,
  showLabel = true,
}: KnobProps) {
  const drag = useRef<{ y: number; start: number } | null>(null);
  const max = Math.max(1, param.max);
  const clamp = (v: number) => Math.max(0, Math.min(param.max, Math.round(v)));
  const angle = START + (SWEEP * value) / max;
  const px = size === 'sm' ? 22 : 60;
  const c = px / 2;
  const r = c - 3;

  // Latest value, so bursts of events (key repeat, wheel, fast drags) accumulate even
  // before React re-renders with the new prop.
  const current = useRef(value);
  useEffect(() => {
    current.current = value;
  }, [value]);
  const set = (v: number) => {
    const n = clamp(v);
    if (n !== current.current) {
      current.current = n;
      onChange(n);
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    e.stopPropagation(); // do not start a pedal drag
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { y: e.clientY, start: value };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current) return;
    const pxPerFullRange = e.shiftKey ? 600 : 160;
    const delta = ((drag.current.y - e.clientY) / pxPerFullRange) * max;
    set(drag.current.start + delta);
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const onWheel = (e: WheelEvent) => {
    if (document.activeElement !== e.currentTarget) return; // only when focused, so page scroll still works
    e.preventDefault();
    set(current.current + (e.deltaY < 0 ? 1 : -1) * Math.max(1, Math.round(max / 100)));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // Keys on a knob must not start a pedal drag, but app shortcuts (Ctrl/Cmd+…) still bubble.
    if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
    const big = Math.max(1, Math.round(max / 10));
    const step: Record<string, number> = {
      ArrowUp: 1,
      ArrowRight: 1,
      ArrowDown: -1,
      ArrowLeft: -1,
      PageUp: big,
      PageDown: -big,
    };
    if (e.key in step) {
      e.preventDefault();
      set(current.current + step[e.key]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      set(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      set(param.max);
    }
  };

  const text = formatValue(param, value);
  return (
    <div className="flex flex-col items-center gap-1" style={{ width: size === 'sm' ? 22 : 72 }}>
      <div
        role="slider"
        tabIndex={0}
        aria-label={context ? `${context} ${param.name}` : param.name}
        aria-valuemin={0}
        aria-valuemax={param.max}
        aria-valuenow={value}
        aria-valuetext={text}
        title={`${param.name}: ${text} (range ${formatValue(param, 0)}–${formatValue(param, param.max)})`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onKeyDown={onKeyDown}
        onDoubleClick={(e) => {
          e.stopPropagation();
          set(param.default);
        }}
        className="cursor-ns-resize touch-none rounded-full"
      >
        <svg width={px} height={px} viewBox={`0 0 ${px} ${px}`} aria-hidden="true">
          <circle cx={c} cy={c} r={r - 4} fill="#18181b" stroke="#3f3f46" strokeWidth={1} />
          <path
            d={arc(c, c, r, START, START + SWEEP)}
            stroke="#3f3f46"
            strokeWidth={size === 'sm' ? 3 : 4}
            fill="none"
            strokeLinecap="round"
          />
          {value > 0 && (
            <path
              d={arc(c, c, r, START, Math.max(START + 0.5, angle))}
              stroke={color}
              strokeWidth={size === 'sm' ? 3 : 4}
              fill="none"
              strokeLinecap="round"
            />
          )}
          <line
            x1={polar(c, c, r * 0.15, angle)[0]}
            y1={polar(c, c, r * 0.15, angle)[1]}
            x2={polar(c, c, r - 6, angle)[0]}
            y2={polar(c, c, r - 6, angle)[1]}
            stroke="#f4f4f5"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </svg>
      </div>
      {showLabel && (
        <>
          <span className="max-w-full truncate text-[10px] font-semibold tracking-wide text-ink-muted uppercase">
            {param.name}
          </span>
          <span className="max-w-full truncate font-mono text-[11px] tabular-nums text-ink">{text}</span>
          {!param.values && (
            <span className="font-mono text-[9px] tabular-nums text-ink-faint" aria-hidden="true">
              {formatValue(param, 0)}–{formatValue(param, param.max)}
            </span>
          )}
        </>
      )}
    </div>
  );
}
