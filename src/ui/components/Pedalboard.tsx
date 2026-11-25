import { useDroppable } from '@dnd-kit/core';
import { SortableContext, horizontalListSortingStrategy } from '@dnd-kit/sortable';
import type { DeviceProfile } from '../../devices/types';
import type { Patch } from '../../patch/ptcf';
import { BOARD_ID, TRASH_ID, gapId } from '../dnd';
import { PedalCard } from './PedalCard';
import { Icon } from './Icon';

interface Props {
  patch: Patch;
  keys: string[];
  profile: DeviceProfile;
  selected: number;
  dragKind: 'lib' | 'fx' | null;
  overId: string | null;
  onSelect: (i: number) => void;
  onToggle: (i: number) => void;
  onParam: (i: number, position: number, value: number) => void;
}

function Gap({ index, active }: { index: number; active: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: gapId(index), disabled: !active });
  return (
    <div
      ref={setNodeRef}
      data-testid={`gap-${index}`}
      className="relative flex h-40 w-8 shrink-0 items-center justify-center"
    >
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-zinc-600" aria-hidden="true" />
      {active && (
        <div
          className={`relative flex size-7 items-center justify-center rounded-full border-2 border-dashed transition-colors ${
            isOver ? 'border-accent bg-accent text-accent-ink' : 'border-zinc-500 bg-surface-2 text-ink-muted'
          }`}
        >
          <Icon name="plus" size={16} />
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

/** The signal chain: INPUT → pedals (sortable) → OUTPUT, with insert gaps while dragging from the library. */
export function Pedalboard({
  patch,
  keys,
  profile,
  selected,
  dragKind,
  overId,
  onSelect,
  onToggle,
  onParam,
}: Props) {
  const real = patch.effects.map((e, i) => ({ e, i, key: keys[i] })).filter(({ e }) => e.id !== 0);
  const { setNodeRef, isOver } = useDroppable({ id: BOARD_ID, disabled: dragKind !== 'lib' });
  const full = real.length >= profile.maxEffects;
  const showGaps = dragKind === 'lib' && !full;

  return (
    <section
      ref={setNodeRef}
      aria-label="Signal chain"
      className={`relative flex min-h-64 items-center overflow-x-auto rounded-xl border px-4 py-10 transition-colors ${
        isOver && real.length === 0 ? 'border-accent bg-accent/5' : 'border-line bg-surface-1'
      }`}
    >
      <Trash visible={dragKind === 'fx'} />
      <div className="mx-auto flex items-center">
        <span className="label-caps mr-2 [writing-mode:vertical-rl] rotate-180">Input</span>
        <SortableContext items={real.map((r) => r.key)} strategy={horizontalListSortingStrategy}>
          <Gap index={0} active={showGaps} />
          {real.map(({ e, i, key }, n) => (
            <div key={key} className="flex items-center">
              <PedalCard
                id={key}
                index={i}
                slot={e}
                def={profile.effects.get(e.id)}
                info={profile.info[e.id.toString(16).padStart(8, '0')]}
                selected={selected === i}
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
        <span className="label-caps ml-2 [writing-mode:vertical-rl]">Output</span>
      </div>
      <p className="absolute bottom-2.5 left-6 text-xs text-ink-faint">
        {real.length}/{profile.maxEffects} effects
        {full && dragKind === 'lib' && (
          <span className="ml-2 text-warning">Chain is full. Drop on a pedal to replace it.</span>
        )}
      </p>
    </section>
  );
}
