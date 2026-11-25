/**
 * READ-ONLY: dumps the pedal's edit buffer and every memory slot into tests/fixtures/
 * as raw 8-bit patch data (.bin) plus an index.json with names.
 *
 *   npm run capture-fixtures
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { openJzzTransport } from './lib/jzz-transport';
import { ZoomDevice } from '../src/midi/ZoomDevice';
import { parsePatch, getName } from '../src/patch/ptcf';

const dir = process.argv[2] ?? 'tests/fixtures';
mkdirSync(`${dir}/slots`, { recursive: true });

const transport = await openJzzTransport();
const device = new ZoomDevice(transport);
try {
  const info = await device.connect();
  console.log(
    `Connected: ${info.profile.name} fw ${info.firmware}, ${info.patchCount} patches × ${info.patchLength} bytes`,
  );
  const index: { slot: number; name: string; file: string }[] = [];
  const current = await device.readCurrentPatch();
  writeFileSync(`${dir}/current.bin`, current);
  for (let slot = 0; slot < info.patchCount; slot++) {
    const data = await device.readSlot(slot);
    const file = `slots/${String(slot + 1).padStart(3, '0')}.bin`;
    writeFileSync(`${dir}/${file}`, data);
    const name = getName(parsePatch(data));
    index.push({ slot, name, file });
    process.stdout.write(`\r${slot + 1}/${info.patchCount} ${name.padEnd(28)}`);
  }
  writeFileSync(
    `${dir}/index.json`,
    JSON.stringify(
      { device: info.profile.name, firmware: info.firmware, patchLength: info.patchLength, slots: index },
      null,
      1,
    ),
  );
  console.log(`\nWrote ${index.length} slots + current patch to ${dir}`);
} finally {
  await device.close();
  setTimeout(() => process.exit(0), 200);
}
