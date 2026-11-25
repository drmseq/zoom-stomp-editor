/**
 * Demo mode (?demo): a simulated MS-70CDR+ loaded with the 100 patches captured
 * from a real pedal, reached through the regular Web MIDI code path.
 */
import bank from './demo-bank.json';
import { FakeZoomPedal, createFakeMidiAccess } from './FakeZoomPedal';
import { fromBase64 } from '../library/backup';

export function createDemoPedal(): FakeZoomPedal {
  return new FakeZoomPedal({ slots: (bank as { slots: string[] }).slots.map(fromBase64), latencyMs: 2 });
}

export function createDemoAccess(): MIDIAccess {
  const pedal = createDemoPedal();
  if (typeof window !== 'undefined')
    (window as unknown as { __fakePedal?: FakeZoomPedal }).__fakePedal = pedal;
  return createFakeMidiAccess(pedal);
}
