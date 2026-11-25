import type { EffectInfo } from '../../types';

/**
 * Compact constructor for tooltip entries.
 * `zoomText` is Zoom's own sentence from the MS-70CDR+ FX list (E_MS-70CDRplus_FX-list.pdf).
 * `modeledAfter` ending in " *" means Zoom does not name the model — it is our inference.
 */
export function info(
  title: string,
  zoomText: string,
  modeledAfter: string,
  character: string,
  bestFor: string,
  vsSiblings: string,
): EffectInfo {
  const inferred = modeledAfter.endsWith(' *');
  return {
    title,
    zoomText,
    modeledAfter: inferred ? modeledAfter.slice(0, -2) : modeledAfter,
    ...(inferred ? { inferred: true } : {}),
    character,
    bestFor,
    vsSiblings,
  };
}
