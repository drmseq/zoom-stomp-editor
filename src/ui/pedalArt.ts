import { idHex } from '../devices/catalog';

// Pedal artwork, one file per effect: src/devices/ms70cdrp/art/<effect id hex>.png
// (see README.md there). Effects without a file simply show no art.
const files = import.meta.glob('../devices/ms70cdrp/art/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const byId = new Map(Object.entries(files).map(([path, url]) => [path.split('/').pop()!.slice(0, -4), url]));

export function pedalArt(id: number): string | undefined {
  return byId.get(idHex(id));
}
