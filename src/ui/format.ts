export const slotLabel = (slot: number) => String(slot + 1).padStart(3, '0');
/** Patch names are stored as two 14-char display lines; collapse the padding for the UI. */
export const displayName = (name: string) => name.replace(/\s{2,}/g, ' ').trim() || '(no name)';
