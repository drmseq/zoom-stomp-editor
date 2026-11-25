/**
 * Converts zoom-explorer's MS-70CDR+ effect mapping (MIT, © Thomas Hammer) into the
 * compact catalog vendored at src/devices/ms70cdrp/effects.json.
 *
 *   git clone https://github.com/thammer/zoom-explorer reference/zoom-explorer
 *   npx tsx scripts/build-effect-map.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';

interface SrcParam {
  name: string;
  values: string[];
  max: number;
  default: number;
}
interface SrcEffect {
  name: string;
  screenName?: string;
  parameters: SrcParam[];
}

const src = process.argv[2] ?? 'reference/zoom-explorer/public/zoom-effect-mappings-ms70cdrp.json';
const out = process.argv[3] ?? 'src/devices/ms70cdrp/effects.json';
const data = JSON.parse(readFileSync(src, 'utf8')) as Record<string, SrcEffect>;

const unescape = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/\u{1D15F}/gu, '♩'); // musical symbol quarter note → BMP glyph that every font has

const result: Record<string, unknown> = {};
for (const id of Object.keys(data).sort()) {
  const e = data[id];
  result[id] = {
    name: e.name,
    screenName: e.screenName ?? e.name,
    params: e.parameters.map((p) => {
      const values = p.values.map(unescape);
      const start = Number(values[0]);
      const isRange =
        values.every((v) => /^-?\d+$/.test(v)) && values.every((v, i) => Number(v) === start + i);
      if (values.length !== p.max + 1)
        throw new Error(`${e.name}.${p.name}: ${values.length} values, max ${p.max}`);
      return isRange
        ? { name: p.name, max: p.max, default: p.default, min: start }
        : { name: p.name, max: p.max, default: p.default, values };
    }),
  };
}
writeFileSync(out, JSON.stringify(result, null, 1) + '\n');
console.log(`Wrote ${Object.keys(result).length} effects to ${out}`);
