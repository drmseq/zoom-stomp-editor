/** Drag-and-drop id scheme shared by the pedalboard and the effect browser. */
export const libId = (effectId: number) => `lib:${effectId}`;
export const gapId = (index: number) => `gap:${index}`;
export const TRASH_ID = 'trash';
export const BOARD_ID = 'board';

export type DragSource = { kind: 'lib'; effectId: number } | { kind: 'fx'; key: string };

export function parseDragId(id: string | number): DragSource {
  const s = String(id);
  if (s.startsWith('lib:')) return { kind: 'lib', effectId: Number(s.slice(4)) };
  return { kind: 'fx', key: s };
}

export type DropAction =
  | { type: 'add'; index: number; effectId: number }
  | { type: 'replace'; index: number; effectId: number }
  | { type: 'move'; from: number; to: number }
  | { type: 'remove'; index: number }
  | null;

/**
 * Turn a finished drag into an editor action.
 *   library item → gap        = insert there
 *   library item → pedal      = replace that pedal's type
 *   library item → board area = append
 *   pedal → pedal             = reorder
 *   pedal → trash             = delete
 */
export function resolveDrop(
  activeId: string | number,
  overId: string | number | null | undefined,
  keys: string[],
  activeCount: number,
): DropAction {
  if (overId == null) return null;
  const src = parseDragId(activeId);
  const over = String(overId);
  if (src.kind === 'lib') {
    if (over.startsWith('gap:')) return { type: 'add', index: Number(over.slice(4)), effectId: src.effectId };
    if (over === BOARD_ID) return { type: 'add', index: activeCount, effectId: src.effectId };
    const idx = keys.indexOf(over);
    if (idx >= 0)
      return activeCount === 0
        ? { type: 'add', index: 0, effectId: src.effectId }
        : { type: 'replace', index: idx, effectId: src.effectId };
    return null;
  }
  const from = keys.indexOf(src.key);
  if (from < 0) return null;
  if (over === TRASH_ID) return { type: 'remove', index: from };
  const to = keys.indexOf(over);
  if (to >= 0 && to !== from) return { type: 'move', from, to };
  return null;
}
