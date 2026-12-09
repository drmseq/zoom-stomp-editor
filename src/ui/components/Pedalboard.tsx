import { useDroppable } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import type { DeviceProfile } from '../../devices/types';
import type { Patch } from '../../patch/ptcf';
import { BOARD_ID, TRASH_ID, gapId } from '../dnd';
import { PedalCard } from './PedalCard';
import { Icon } from './Icon';
import { LINE_SEL_EFFECT_IDS } from '../../patch/ptcf';
import { footswitchRole } from '../../devices/footswitch';

interface Props {
  patch: Patch;
  keys: string[];
  profile: DeviceProfile;
  selected: number;
  dragKind: 'lib' | 'fx' | null;
  overId: string | null;
  onSelect: (i: number) => void;
  onToggle: (i: number) => void;
  onBypassAll: () => void;
  onParam: (i: number, position: number, value: number) => void;
}

/** Two parallel lines: the MS-70CDR+ runs a stereo (L/R) signal path. */
function StereoCable({ className = 'inset-x-0' }: { className?: string }) {
  return (
    <div className={`absolute top-1/2 flex -translate-y-1/2 flex-col gap-1 ${className}`} aria-hidden="true">
      <div className="h-0.5 bg-zinc-500" />
      <div className="h-0.5 bg-zinc-500" />
    </div>
  );
}

/** Stereo jack pair (L/R) at either end of the chain. */
function Jacks({ label }: { label: 'Input' | 'Output' }) {
  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5 px-1" title={`${label} L / R (stereo)`}>
      <span className="label-caps">{label === 'Input' ? 'In' : 'Out'}</span>
      {['L', 'R'].map((ch) => (
        <span key={ch} className="flex items-center gap-1">
          <span className="size-3.5 rounded-full border-2 border-zinc-500 bg-surface-0" />
          <span className="font-mono text-[10px] text-ink-faint">{ch}</span>
        </span>
      ))}
    </div>
  );
}

function Gap({ index, active }: { index: number; active: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: gapId(index), disabled: !active });
  return (
    <div
      ref={setNodeRef}
      data-testid={`gap-${index}`}
      className="relative flex h-40 w-6 shrink-0 items-center justify-center"
    >
      <StereoCable />
      {active && (
        <div
          className={`relative flex size-6 items-center justify-center rounded-full border-2 border-dashed transition-colors ${
            isOver ? 'border-accent bg-accent text-accent-ink' : 'border-zinc-500 bg-surface-2 text-ink-muted'
          }`}
        >
          <Icon name="plus" size={14} />
        </div>
      )}
    </div>
  );
}

function Trash({ visible }: { visible: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: TRASH_ID, disabled: !visible });
  return (
    <div
      ref={setNodeRef}
      data-testid="trash"
      className={`absolute top-3 right-3 flex items-center gap-2 rounded-lg border-2 border-dashed px-4 py-2.5 text-sm font-medium transition-all duration-150 ${
        visible ? 'opacity-100' : 'pointer-events-none opacity-0'
      } ${isOver ? 'border-danger bg-danger/20 text-danger' : 'border-line-strong bg-surface-2 text-ink-muted'}`}
    >
      <Icon name="trash" size={16} /> Drop here to remove
    </div>
  );
}

/**
 * The signal chain, drawn like the MS-70CDR+ itself: the signal enters on the RIGHT
 * (stereo IN L/R) and leaves on the LEFT (OUT L/R), so effect 1 is the rightmost pedal.
 * DOM order stays first → last (screen readers and Tab follow the signal path);
 * only the visual direction is reversed with flex-row-reverse.
 */
export function Pedalboard({
  patch,
  keys,
  profile,
  selected,
  dragKind,
  overId,
  onSelect,
  onToggle,
  onBypassAll,
  onParam,
}: Props) {
  const real = patch.effects.map((e, i) => ({ e, i, key: keys[i] })).filter(({ e }) => e.id !== 0);
  const { setNodeRef, isOver } = useDroppable({ id: BOARD_ID, disabled: dragKind !== 'lib' });
  const effects = real.filter(({ e }) => !LINE_SEL_EFFECT_IDS.includes(e.id));
  const anyOn = effects.some(({ e }) => e.enabled);
  // Line Selector switched to OUTPUT sends its input straight to the jacks: every effect
  // after it (to its left) is skipped.
  const lineSel = real.find(({ e }) => LINE_SEL_EFFECT_IDS.includes(e.id));
  const skipFrom = lineSel && !lineSel.e.enabled ? lineSel.i : Infinity;
  const full = real.length >= profile.maxEffects;
  const showGaps = dragKind === 'lib' && !full;

  return (
    <section
      ref={setNodeRef}
      aria-label="Signal chain"
      className={`relative flex min-h-64 flex-row-reverse items-center overflow-x-auto rounded-xl border px-3 py-10 transition-colors ${
        isOver && real.length === 0 ? 'border-accent bg-accent/5' : 'border-line bg-surface-1'
      }`}
    >
      {/* The trash takes this corner while a pedal is dragged. */}
      {effects.length > 0 && dragKind !== 'fx' && (
        <button
          type="button"
          onClick={onBypassAll}
          aria-pressed={!anyOn}
          className={`btn absolute top-2.5 right-3 h-8 text-xs ${anyOn ? 'btn-ghost' : 'btn-secondary text-warning'}`}
          title={anyOn ? 'Bypass every effect in the chain (B)' : 'Turn the effects back on (B)'}
        >
          <Icon name="power" size={15} className={anyOn ? 'text-success' : 'text-warning'} />
          {anyOn ? 'Bypass all' : 'Chain bypassed'}
        </button>
      )}
      <Trash visible={dragKind === 'fx'} />
      {/* The scroll container is row-reverse too: if the chain is wider than the board it
          overflows to the LEFT (output side), so the input side and effect 1 stay in view. */}
      <div className="mx-auto flex shrink-0 flex-row-reverse items-center" data-testid="chain">
        <Jacks label="Input" />
        <SortableContext items={real.map((r) => r.key)} strategy={rectSortingStrategy}>
          <Gap index={0} active={showGaps} />
          {real.map(({ e, i, key }, n) => (
            <div key={key} className="flex flex-row-reverse items-center">
              <PedalCard
                id={key}
                index={i}
                slot={e}
                def={profile.effects.get(e.id)}
                info={profile.info[e.id.toString(16).padStart(8, '0')]}
                selected={selected === i}
                router={LINE_SEL_EFFECT_IDS.includes(e.id)}
                skipped={i > skipFrom}
                footswitch={footswitchRole(profile, profile.effects.get(e.id), e.params)}
                dropTarget={dragKind === 'lib' && overId === key}
                onSelect={() => onSelect(i)}
                onToggle={() => onToggle(i)}
                onParam={(pos, v) => onParam(i, pos, v)}
              />
              <Gap index={n + 1} active={showGaps} />
            </div>
          ))}
        </SortableContext>
        {real.length === 0 && (
          <div className="flex h-40 w-80 flex-col items-center justify-center rounded-xl border-2 border-dashed border-line-strong px-6 text-center text-sm text-ink-muted">
            <Icon name="plus" className="mb-2 text-ink-faint" />
            <p>
              This patch is empty. Drag an effect here from the library, or press its{' '}
              <span className="kbd mx-0.5">+</span> button.
            </p>
          </div>
        )}
        <Jacks label="Output" />
      </div>
      <p className="absolute bottom-2.5 left-6 text-xs text-ink-faint">
        {real.length}/{profile.maxEffects} effects · signal flows right → left, like on the pedal
        {full && dragKind === 'lib' && (
          <span className="ml-2 text-warning">Chain is full. Drop on a pedal to replace it.</span>
        )}
      </p>
    </section>
  );
}
