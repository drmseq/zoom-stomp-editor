import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

export interface FixtureIndex {
  device: string;
  firmware: string;
  patchLength: number;
  slots: { slot: number; name: string; file: string }[];
}

export const fixtureIndex: FixtureIndex = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'));

export function fixture(file: string): Uint8Array {
  return new Uint8Array(readFileSync(join(root, file)));
}

/** All 100 memory slots captured from the real MS-70CDR+ (8-bit patch data). */
export function fixtureSlots(): Uint8Array[] {
  return fixtureIndex.slots.map((s) => fixture(s.file));
}

/** The 100 slots plus the edit buffer captured at the same time. */
export function allFixtures(): { name: string; data: Uint8Array }[] {
  return [
    { name: 'current.bin', data: fixture('current.bin') },
    ...fixtureIndex.slots.map((s) => ({ name: s.file, data: fixture(s.file) })),
  ];
}
