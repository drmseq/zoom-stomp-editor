/**
 * Bundles the MS-70CDR+ factory bank (src/devices/ms70cdrp/factory-bank.json, base64 per slot)
 * from tests/fixtures. Used by "Factory presets" in the editor and by demo mode.
 *
 * The fixtures were captured from a pedal in factory state (fw 1.00, Preset Ver. 1.00).
 * Verified 2026-11-25: after the pedal's own MENU → FACTORY RESET, all 100 memories were
 * byte-identical (PTCF) to these fixtures; patches 001–080 also match Zoom's published
 * Patch List PDF parameter by parameter.
 *
 * To refresh after a firmware update with new presets: FACTORY RESET the pedal,
 * `npm run capture-fixtures`, then `npx tsx scripts/build-factory-bank.ts`.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const index = JSON.parse(readFileSync('tests/fixtures/index.json', 'utf8')) as {
  firmware: string;
  slots: { file: string }[];
};
const slots = index.slots.map((s) => readFileSync(`tests/fixtures/${s.file}`).toString('base64'));
writeFileSync(
  'src/devices/ms70cdrp/factory-bank.json',
  JSON.stringify({
    device: 'MS-70CDR+',
    firmware: index.firmware,
    presetVersion: '1.00',
    verified: '2026-11-25: identical to the pedal after MENU → FACTORY RESET (all 100 memories)',
    slots,
  }) + '\n',
);
console.log(`Wrote ${slots.length} factory slots`);
