/**
 * Demo mode (?demo): a simulated MS-70CDR+ loaded with the factory bank,
 * reached through the regular Web MIDI code path.
 */
import { FakeZoomPedal, createFakeMidiAccess } from './FakeZoomPedal';
import { MS70CDRP } from '../devices/ms70cdrp/profile';

/** The demo pedal starts in factory state. */
export async function createDemoPedal(): Promise<FakeZoomPedal> {
  const bank = await MS70CDRP.loadFactoryBank!();
  return new FakeZoomPedal({ slots: bank.slots, latencyMs: 2 });
}

export async function createDemoAccess(): Promise<MIDIAccess> {
  const pedal = await createDemoPedal();
  if (typeof window !== 'undefined')
    (window as unknown as { __fakePedal?: FakeZoomPedal }).__fakePedal = pedal;
  return createFakeMidiAccess(pedal);
}
