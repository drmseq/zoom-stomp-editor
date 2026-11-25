/**
 * Node-side MIDI transport for the capture script and hardware tests.
 * JZZ provides a Web MIDI API implementation for Node (ALSA / CoreMIDI / WinMM).
 */
import JZZ from 'jzz';
import type { MidiTransport, MessageListener } from '../../src/midi/transport';
import { ZOOM_PORT_PATTERN } from '../../src/midi/transport';

interface JzzPort {
  name: string;
  onmidimessage: ((e: { data: Uint8Array }) => void) | null;
  send(data: number[] | Uint8Array): void;
  close?: () => void;
}

export async function openJzzTransport(): Promise<MidiTransport> {
  const access = (await (
    JZZ as unknown as { requestMIDIAccess(o: object): Promise<MIDIAccess> }
  ).requestMIDIAccess({
    sysex: true,
  })) as unknown as { inputs: Map<string, JzzPort>; outputs: Map<string, JzzPort> };
  let input: JzzPort | undefined;
  let output: JzzPort | undefined;
  access.inputs.forEach((i) => {
    if (!input && ZOOM_PORT_PATTERN.test(i.name)) input = i;
  });
  access.outputs.forEach((o) => {
    if (!output && ZOOM_PORT_PATTERN.test(o.name)) output = o;
  });
  if (!input || !output) throw new Error('No Zoom MS Plus pedal found on USB MIDI');
  const listeners = new Set<MessageListener>();
  const inp = input;
  const out = output;
  inp.onmidimessage = (e) => {
    const copy = new Uint8Array(e.data);
    for (const l of listeners) l(copy);
  };
  return {
    name: out.name,
    send: (d) => out.send(Array.from(d)),
    onMessage: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    close: () => {
      inp.onmidimessage = null;
      listeners.clear();
      inp.close?.();
      out.close?.();
      (JZZ as unknown as { close?: () => void }).close?.();
    },
  };
}
