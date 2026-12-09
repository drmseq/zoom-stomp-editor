import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { EffectDef, EffectInfo } from '../../devices/types';
import { isHiddenParam } from '../../devices/catalog';
import type { EffectSlot } from '../../patch/ptcf';
import { Knob } from './Knob';
import type { FootswitchRole } from '../../devices/footswitch';
import { Tooltip } from './Tooltip';
import { EffectInfoCard } from './EffectInfoCard';
import { HAS_PEDAL_ART, pedalArt } from '../pedalArt';

interface PedalCardProps {
  id: string;
  index: number;
  slot: EffectSlot;
  def: EffectDef | undefined;
  info: EffectInfo | undefined;
  selected: boolean;
  /** Line Selector: the footswitch routes (next effect / output) instead of bypassing. */
  router?: boolean;
  /** Not heard: a Line Selector before it sends the signal straight to the output. */
  skipped?: boolean;
  /** Special footswitch function (hold, momentary, trigger, tap), shown as a badge. */
  footswitch?: FootswitchRole | null;
  dropTarget: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onParam: (position: number, value: number) => void;
}

/**
 * One effect in the chain, drawn as a stompbox: category colour, LED, the first four
 * knobs and a footswitch (bypass). Drag the body to reorder, drop on the trash to delete.
 */
export function PedalCard({
  id,
  index,
  slot,
  def,
  info,
  selected,
  router = false,
  skipped = false,
  footswitch = null,
  dropTarget,
  onSelect,
  onToggle,
  onParam,
}: PedalCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const color = def ? `var(--color-fx-${def.category})` : 'var(--color-fx-other)';
  const knobs = (def?.params ?? [])
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !isHiddenParam(p))
    .slice(0, 4);
  const dark = (!slot.enabled && !router) || skipped;
  const name = info?.title ?? def?.name ?? `Unknown 0x${slot.id.toString(16)}`;
  const artUrl = pedalArt(slot.id);
  const art = artUrl && `url("${artUrl}") center / contain no-repeat`;

  return (
    <Tooltip
      content={def ? <EffectInfoCard def={def} info={info} compact /> : name}
      disabled={isDragging}
      delay={700}
    >
      <div
        ref={setNodeRef}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className={`group relative flex w-28 shrink-0 flex-col items-center rounded-xl border-2 border-black/40 p-2.5 pb-3 shadow-lg transition-[box-shadow,opacity] duration-200 select-none ${
          isDragging ? 'z-10 opacity-30' : ''
        } shadow-black/40 ${selected ? 'outline-3 outline-offset-3 outline-accent' : ''} ${dropTarget ? 'outline-4 outline-offset-3 outline-white' : ''}`}
        data-testid={`pedal-${index}`}
        {...attributes}
        {...listeners}
        aria-roledescription="effect pedal"
        aria-label={`${index + 1}: ${name}${router ? (slot.enabled ? ' (to next effect)' : ' (to output)') : slot.enabled ? '' : ' (off)'}${skipped ? ' (skipped by Line Selector)' : ''}`}
        onClick={onSelect}
        onKeyDown={(e) => {
          listeners?.onKeyDown?.(e);
          if (e.key === 'Enter' && !e.defaultPrevented) onSelect();
        }}
        aria-pressed={selected}
      >
        <div
          className="absolute inset-0 rounded-[10px]"
          style={{ background: color, opacity: dark ? 0.22 : 1 }}
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 rounded-[10px] bg-gradient-to-b from-white/15 to-black/25"
          aria-hidden="true"
        />
        {dark && <div className="absolute inset-0 rounded-[10px] bg-black/45" aria-hidden="true" />}
        <div
          className={`relative flex w-full ${dark ? 'opacity-60 saturate-50' : ''} flex-col items-center gap-2`}
        >
          <span
            className={`size-2.5 rounded-full border border-black/40 ${slot.enabled ? 'bg-rose-500 shadow-[0_0_8px_2px_rgba(244,63,94,0.7)]' : 'bg-zinc-700'}`}
            aria-hidden="true"
          />
          <div className="grid grid-cols-4 rounded-md bg-black/25 px-1 py-1">
            {knobs.map(({ p, i }) => (
              <Knob
                key={i}
                size="sm"
                param={p}
                value={slot.params[i]}
                onChange={(v) => onParam(i, v)}
                color="#fafafa"
                context={name}
                showLabel={false}
              />
            ))}
          </div>
          <div className="min-h-10 w-full rounded-md bg-black/35 px-2 py-1.5 text-center">
            <div className="text-[11px] leading-tight font-black tracking-tight text-white uppercase drop-shadow">
              {name}
            </div>
          </div>
          {HAS_PEDAL_ART && (
            // Black line art printed on the pedal: the PNG is used as a mask, so its own colours
            // do not matter and it darkens with the pedal when bypassed.
            <div
              className="h-12 w-full bg-black/75"
              style={art ? { mask: art, WebkitMask: art } : { visibility: 'hidden' }}
              data-testid="pedal-art"
              aria-hidden="true"
            />
          )}
          {/* Same-height slot on every pedal, so the chain stays level: the route switch on
              Line Selector, a SKIPPED tag on effects it cuts off, otherwise empty. */}
          <div className="flex h-[34px] w-full items-center justify-center">
            {router ? (
              <div
                className="grid w-full grid-rows-2 overflow-hidden rounded-md border border-black/40 text-center text-[9px] leading-4 font-bold tracking-wide uppercase"
                aria-hidden="true"
              >
                <span className={slot.enabled ? 'bg-black/70 text-white' : 'bg-black/15 text-black/50'}>
                  Next effect
                </span>
                <span className={!slot.enabled ? 'bg-black/70 text-white' : 'bg-black/15 text-black/50'}>
                  Output
                </span>
              </div>
            ) : skipped ? (
              <span className="rounded bg-black/60 px-1.5 text-[9px] leading-4 font-bold tracking-wide text-white uppercase">
                Skipped
              </span>
            ) : (
              footswitch && (
                <span
                  className="flex items-center gap-1 rounded bg-black/60 px-1.5 text-[9px] leading-4 font-bold tracking-wide text-white uppercase"
                  title={`Footswitch: ${footswitch.hint}`}
                  data-testid="footswitch-badge"
                >
                  <svg viewBox="0 0 12 12" className="size-2.5" aria-hidden="true">
                    <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                    <circle cx="6" cy="6" r="2" fill="currentColor" />
                  </svg>
                  {footswitch.label}
                </span>
              )
            )}
          </div>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            onKeyDown={(e) => {
              if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
            }}
            aria-pressed={slot.enabled}
            aria-label={
              router
                ? `${name} to ${slot.enabled ? 'next effect' : 'output'} — toggle`
                : `${name} ${slot.enabled ? 'on' : 'off'} — toggle`
            }
            title={
              router
                ? slot.enabled
                  ? 'Signal goes on to the next effect. Click to send it straight to the output'
                  : 'Signal goes straight to the output; the effects after this are skipped. Click to send it to the next effect'
                : footswitch
                  ? `${slot.enabled ? 'On' : 'Off'}. On the pedal: ${footswitch.hint}`
                  : slot.enabled
                    ? 'On — click to bypass'
                    : 'Bypassed — click to turn on'
            }
            className="mt-1 size-10 rounded-full border-4 border-zinc-300 bg-gradient-to-b from-zinc-200 to-zinc-500 shadow-md shadow-black/40 transition-transform duration-100 active:scale-95"
          />
        </div>
      </div>
    </Tooltip>
  );
}
