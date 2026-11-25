import type { DeviceProfile } from './types';
import { MS70CDRP } from './ms70cdrp/profile';

export type { DeviceProfile } from './types';

/**
 * Supported pedals. To add another MS Plus pedal, create src/devices/<key>/ with a
 * profile, effects.json (scripts/build-effect-map.ts) and effect-info.ts, then list it here.
 * Known identities: MS-50G+ = family 0x6E / model 0x23.
 */
export const PROFILES: DeviceProfile[] = [MS70CDRP];

export function findProfile(familyId: number, modelId: number): DeviceProfile | undefined {
  return PROFILES.find((p) => p.familyId === familyId && p.modelId === modelId);
}
