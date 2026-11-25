import { useMemo, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import type { Category, DeviceProfile, EffectDef } from '../../devices/types';
import { CATEGORY_LABEL, CATEGORY_ORDER, idHex } from '../../devices/catalog';
import { libId } from '../dnd';
import { Icon } from './Icon';
import { Tooltip } from './Tooltip';
import { EffectInfoCard } from './EffectInfoCard';

interface Props {
  profile: DeviceProfile;
  canAdd: (id: number) => string | null;
  onAdd: (id: number) => void;
  onCompare: (category: Category) => void;
}

function Item({
  def,
  profile,
  disabledReason,
  onAdd,
}: {
  def: EffectDef;
  profile: DeviceProfile;
  disabledReason: string | null;
  onAdd: () => void;
}) {
  const info = profile.info[idHex(def.id)];
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: libId(def.id) });
  const title = info?.title ?? def.name;
  return (
    <li
      className={`group flex items-center gap-2 rounded-md pr-1 transition-colors hover:bg-surface-3 ${isDragging ? 'opacity-40' : ''}`}
    >
      <Tooltip content={<EffectInfoCard def={def} info={info} />} delay={400} placement="left" width={340}>
        <div
          ref={setNodeRef}
          {...listeners}
          {...attributes}
          aria-roledescription="draggable effect"
          aria-label={`${title}. ${info?.modeledAfter ?? ''}`}
          data-testid={`lib-${idHex(def.id)}`}
          className="flex min-w-0 flex-1 cursor-grab items-center gap-2.5 rounded-md px-2 py-1.5 active:cursor-grabbing"
        >
          <span
            className="size-2.5 shrink-0 rounded-full"
            style={{ background: `var(--color-fx-${def.category})` }}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-ink">{title}</span>
            <span className="line-clamp-2 block text-xs text-ink-faint">{info?.modeledAfter}</span>
          </span>
        </div>
      </Tooltip>
      <button
        type="button"
        className="icon-btn size-7 opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={onAdd}
        disabled={!!disabledReason}
        title={disabledReason ?? `Add ${title} to the chain`}
        aria-label={`Add ${title}`}
      >
        <Icon name="plus" size={16} />
      </button>
    </li>
  );
}

/** Effect library: category tabs, search across names / models / descriptions, drag or + to add. */
export function EffectBrowser({ profile, canAdd, onAdd, onCompare }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('modulation');
  const all = useMemo(() => [...profile.effects.values()], [profile]);
  const categories = CATEGORY_ORDER.filter((c) => all.some((e) => e.category === c));
  const q = query.trim().toLowerCase();
  const list = q
    ? all.filter((e) => {
        const i = profile.info[idHex(e.id)];
        return [e.name, i?.title, i?.modeledAfter, i?.character, i?.bestFor].some((s) =>
          s?.toLowerCase().includes(q),
        );
      })
    : all.filter((e) => e.category === category);

  return (
    <aside className="panel flex min-h-0 flex-col" aria-label="Effect library">
      <div className="space-y-3 border-b border-line p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight">Effects</h2>
          {!q && (
            <button
              type="button"
              className="btn btn-ghost h-7 px-2 text-xs"
              onClick={() => onCompare(category)}
            >
              <Icon name="compare" size={14} /> Compare {CATEGORY_LABEL[category].toLowerCase()}
            </button>
          )}
        </div>
        <label className="relative block">
          <span className="sr-only">Search effects</span>
          <Icon
            name="search"
            size={16}
            className="pointer-events-none absolute top-2.5 left-2.5 text-ink-faint"
          />
          <input
            className="field w-full pl-8"
            placeholder="Search: chorus, CE-1, shimmer…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            type="search"
          />
        </label>
        {!q && (
          <div role="tablist" aria-label="Effect categories" className="flex flex-wrap gap-1">
            {categories.map((c) => (
              <button
                key={c}
                role="tab"
                type="button"
                aria-selected={c === category}
                onClick={() => setCategory(c)}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                  c === category ? 'bg-surface-3 text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <span
                  className="size-2 rounded-full"
                  style={{ background: `var(--color-fx-${c})` }}
                  aria-hidden="true"
                />
                {CATEGORY_LABEL[c]}
                <span className="text-ink-faint tabular-nums">
                  {all.filter((e) => e.category === c).length}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <ul
        className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2"
        aria-label={q ? 'Search results' : `${CATEGORY_LABEL[category]} effects`}
      >
        {list.map((def) => (
          <Item
            key={def.id}
            def={def}
            profile={profile}
            disabledReason={canAdd(def.id)}
            onAdd={() => onAdd(def.id)}
          />
        ))}
        {list.length === 0 && (
          <li className="px-2 py-6 text-center text-sm text-ink-muted">No effect matches “{query}”.</li>
        )}
      </ul>
      <p className="border-t border-line px-3 py-2 text-[11px] leading-snug text-ink-faint">
        Product names are trademarks of their owners and only describe the sound. “Inferred” means Zoom does
        not name the model.
      </p>
    </aside>
  );
}
