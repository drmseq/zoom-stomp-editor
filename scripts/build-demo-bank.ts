/**
 * Bundles the captured fixture patches as the demo bank used by ?demo mode
 * (src/testing/demo-bank.json, base64 per slot). Run after `npm run capture-fixtures`.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const index = JSON.parse(readFileSync('tests/fixtures/index.json', 'utf8')) as { slots: { file: string }[] };
const slots = index.slots.map((s) => readFileSync(`tests/fixtures/${s.file}`).toString('base64'));
writeFileSync('src/testing/demo-bank.json', JSON.stringify({ slots }) + '\n');
console.log(`Wrote ${slots.length} demo slots`);
