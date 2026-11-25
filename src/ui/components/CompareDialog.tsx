import type { Category, DeviceProfile } from '../../devices/types';
import { CATEGORY_LABEL, idHex } from '../../devices/catalog';
import { Modal } from './Modal';

/** All effects of one category side by side, so you can see why one chorus beats another for a job. */
export function CompareDialog({
  profile,
  category,
  onClose,
  onAdd,
}: {
  profile: DeviceProfile;
  category: Category;
  onClose: () => void;
  onAdd: (id: number) => void;
}) {
  const list = [...profile.effects.values()].filter((e) => e.category === category);
  return (
    <Modal title={`Compare ${CATEGORY_LABEL[category]} (${list.length})`} onClose={onClose} width="max-w-6xl">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="sticky -top-4 bg-surface-1">
          <tr className="border-b border-line">
            {['Effect', 'Modeled after', 'Character', 'Best for', 'Why this one', ''].map((h) => (
              <th key={h} scope="col" className="label-caps py-2 pr-4 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((e) => {
            const i = profile.info[idHex(e.id)];
            return (
              <tr key={e.id} className="border-b border-line align-top">
                <th scope="row" className="py-2.5 pr-4 font-medium text-ink">
                  {i?.title ?? e.name}
                </th>
                <td className="py-2.5 pr-4 text-ink-muted">
                  {i?.modeledAfter}
                  {i?.inferred && (
                    <span className="ml-1 text-[10px] text-ink-faint uppercase">(inferred)</span>
                  )}
                </td>
                <td className="py-2.5 pr-4 text-ink-muted">{i?.character}</td>
                <td className="py-2.5 pr-4 text-ink-muted">{i?.bestFor}</td>
                <td className="py-2.5 pr-4 text-ink-muted">{i?.vsSiblings}</td>
                <td className="py-2.5">
                  <button
                    type="button"
                    className="btn btn-ghost h-7 px-2 text-xs"
                    onClick={() => onAdd(e.id)}
                    aria-label={`Add ${i?.title ?? e.name}`}
                  >
                    Add
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Modal>
  );
}
