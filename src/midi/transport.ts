/**
 * MIDI transport abstraction. The app uses the browser's Web MIDI API; the
 * hardware tests and the fixture-capture script use the same API in Node via
 * the JZZ polyfill; unit / component / e2e tests use {@link FakeZoomPedal}.
 */

export type MessageListener = (data: Uint8Array) => void;

export interface MidiTransport {
  readonly name: string;
  send(data: Uint8Array): void;
  /** Subscribe to incoming messages. Returns an unsubscribe function. */
  onMessage(listener: MessageListener): () => void;
  close(): void;
}

/** Name fragments of MIDI ports that belong to supported pedals. */
export const ZOOM_PORT_PATTERN = /ZOOM MS|MS-70CDR|MS-50G|MS-60B/i;

export class WebMidiTransport implements MidiTransport {
  private listeners = new Set<MessageListener>();
  private readonly handler = (e: Event) => {
    const data = (e as MIDIMessageEvent).data;
    if (!data) return;
    const copy = new Uint8Array(data);
    for (const l of this.listeners) l(copy);
  };

  constructor(
    private readonly input: MIDIInput,
    private readonly output: MIDIOutput,
  ) {
    input.addEventListener('midimessage', this.handler);
    // Some implementations only start delivering after open() / onmidimessage assignment.
    void input.open?.();
    void output.open?.();
  }

  get name() {
    return this.output.name ?? 'MIDI';
  }

  send(data: Uint8Array) {
    this.output.send(data);
  }

  onMessage(listener: MessageListener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  close() {
    this.input.removeEventListener('midimessage', this.handler);
    this.listeners.clear();
  }
}

export interface ZoomPorts {
  input: MIDIInput;
  output: MIDIOutput;
}

/** Find the first input/output pair whose names look like a Zoom MS Plus pedal. */
export function findZoomPorts(access: MIDIAccess): ZoomPorts | undefined {
  let input: MIDIInput | undefined;
  let output: MIDIOutput | undefined;
  access.inputs.forEach((i) => {
    if (!input && ZOOM_PORT_PATTERN.test(i.name ?? '')) input = i;
  });
  access.outputs.forEach((o) => {
    if (!output && ZOOM_PORT_PATTERN.test(o.name ?? '')) output = o;
  });
  return input && output ? { input, output } : undefined;
}

/** Request Web MIDI with SysEx and open a transport to the first Zoom pedal found. */
export async function openWebMidiTransport(
  request: (opts: MIDIOptions) => Promise<MIDIAccess> = (o) => navigator.requestMIDIAccess(o),
): Promise<{ transport: WebMidiTransport; access: MIDIAccess } | { error: string; access?: MIDIAccess }> {
  let access: MIDIAccess;
  try {
    access = await request({ sysex: true });
  } catch (err) {
    return {
      error: `MIDI access was denied (${(err as Error).message ?? err}). Allow MIDI + SysEx for this site.`,
    };
  }
  const ports = findZoomPorts(access);
  if (!ports)
    return { error: 'No Zoom MS Plus pedal found. Connect it over USB and press Connect again.', access };
  return { transport: new WebMidiTransport(ports.input, ports.output), access };
}
