import type { EffectDef, EffectInfo } from '../../devices/types';
import { CATEGORY_LABEL } from '../../devices/catalog';
import { footswitchRole } from '../../devices/footswitch';
import { useEditor } from '../../state/store';
import { EffectArt } from './EffectArt';

/** The content of an effect tooltip; also used in the selected-effect panel and compare view. */
export function EffectInfoCard({
  def,
  info,
  compact = false,
}: {
  def: EffectDef;
  info?: EffectInfo;
  compact?: boolean;
}) {
  const profile = useEditor((s) => s.profile);
  const fs = footswitchRole(profile, def);
  if (!info) return <p className="text-sm text-ink-muted">{def.name}</p>;
  return (
    <div className="space-y-2.5 text-sm leading-relaxed">
      <div className="flex gap-3">
        <EffectArt def={def} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="font-semibold text-ink">{info.title}</h3>
            <span className="label-caps" style={{ color: `var(--color-fx-${def.category})` }}>
              {CATEGORY_LABEL[def.category]}
            </span>
          </div>
          <p className="mt-0.5 text-ink-muted">
            <span className="text-ink-faint">Modeled after </span>
            <span className="text-ink">{info.modeledAfter}</span>
            {info.inferred && (
              <span
                className="ml-1.5 rounded bg-surface-3 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-ink-faint uppercase"
                title="Zoom does not name this model; this is our best inference."
              >
                inferred
              </span>
            )}
          </p>
        </div>
      </div>
      <p className="text-ink">{info.character}</p>
      <dl className="space-y-1.5">
        {fs && (
          <div>
            <dt className="label-caps">Footswitch</dt>
            <dd className="text-ink-muted">
              {fs.kind === 'latch' || fs.kind === 'momentary'
                ? 'Latch (toggle) or momentary (on only while pressed), set by its ON/OFF parameter.'
                : fs.kind === 'trigger' || fs.kind === 'pick'
                  ? 'Fires from picking or from the footswitch, set by its TRGGR parameter.'
                  : fs.hint}
            </dd>
          </div>
        )}
        <div>
          <dt className="label-caps">Best for</dt>
          <dd className="text-ink-muted">{info.bestFor}</dd>
        </div>
        <div>
          <dt className="label-caps">Why this one</dt>
          <dd className="text-ink-muted">{info.vsSiblings}</dd>
        </div>
      </dl>
      {!compact && (
        <p className="border-t border-line pt-2 text-xs text-ink-faint italic">Zoom: “{info.zoomText}”</p>
      )}
    </div>
  );
}
