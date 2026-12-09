import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { editorStore } from '../../src/state/store';
import { FakeZoomPedal } from '../../src/testing/FakeZoomPedal';
import { getName, parsePatch } from '../../src/patch/ptcf';
import { fixtureSlots } from '../helpers/fixtures';

const initial = editorStore.getState();
let pedal: FakeZoomPedal;

const ids = (p: FakeZoomPedal) => p.editPatch.effects.map((e) => e.id.toString(16));

async function connect(currentSlot = 0) {
  pedal = new FakeZoomPedal({ slots: fixtureSlots(), currentSlot });
  render(<App />);
  await act(() => editorStore.getState().connectWith(pedal));
  await screen.findByRole('region', { name: 'Signal chain' });
}

beforeEach(() => editorStore.setState(initial, true));
afterEach(async () => {
  await act(async () => {
    await editorStore.getState().disconnect();
  });
});

describe('editor ↔ simulated pedal', () => {
  it('credits the author in the footer on every screen', async () => {
    render(<App />);
    const link = screen.getByRole('link', { name: 'drmseq' });
    expect(link).toHaveAttribute('href', 'https://linktr.ee/drmseq');
    expect(link.closest('footer')).toHaveTextContent('Made by drmseq. 2026');
  });

  it('shows the connect screen first', () => {
    render(<App />);
    expect(screen.getByRole('button', { name: 'Connect pedal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try the demo' })).toBeInTheDocument();
  });

  it('shows the current patch and the patch names read from the pedal', async () => {
    await connect(0);
    expect(screen.getByRole('textbox', { name: 'Patch name' })).toHaveValue('C-D-R+');
    const chain = screen.getByRole('region', { name: 'Signal chain' });
    expect(
      within(chain)
        .getAllByRole('button', { name: /^\d: / })
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual([
      '1: Line Selector (to next effect)',
      '2: Stereo Chorus',
      '3: Stereo Delay',
      '4: HD Hall Reverb',
    ]);
    await waitFor(() => expect(screen.getByTestId('slot-99')).toHaveTextContent('USER-001'), {
      timeout: 5000,
    });
  });

  it('sends knob changes to the pedal instantly', async () => {
    await connect(0);
    fireEvent.click(screen.getByTestId('pedal-1'));
    const depth = screen.getAllByRole('slider', { name: 'Stereo Chorus Depth' })[0];
    const before = Number(depth.getAttribute('aria-valuenow'));
    fireEvent.keyDown(depth, { key: 'ArrowDown' });
    await waitFor(() => expect(pedal.editPatch.effects[1].params[0]).toBe(before - 1));
    expect(pedal.sysexWith(0x64, 0x20, 0x00, 0x01, 0x02).length).toBeGreaterThan(0);
  });

  it('bypasses an effect with its footswitch', async () => {
    await connect(0);
    fireEvent.click(screen.getByRole('button', { name: /Stereo Delay on — toggle/ }));
    await waitFor(() => expect(pedal.editPatch.effects[2].enabled).toBe(false));
    expect(screen.getByTestId('pedal-2')).toHaveAttribute('aria-label', '3: Stereo Delay (off)');
  });

  it('bypasses the whole chain and brings back only the effects that were on', async () => {
    await connect(0);
    const on = () => pedal.editPatch.effects.map((e) => e.enabled);
    fireEvent.click(screen.getByRole('button', { name: /Stereo Delay on — toggle/ }));
    await waitFor(() => expect(on()).toEqual([true, true, false, true]));
    fireEvent.click(screen.getByRole('button', { name: 'Bypass all' }));
    await waitFor(() => expect(on()).toEqual([true, false, false, false]));
    fireEvent.click(screen.getByRole('button', { name: 'Chain bypassed' }));
    await waitFor(() => expect(on()).toEqual([true, true, false, true]));
    fireEvent.keyDown(document.body, { key: 'b' });
    await waitFor(() => expect(on()).toEqual([true, false, false, false]));
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(on()).toEqual([true, true, false, true]));
  });

  it('bypass all → turn one pedal on → bypass all → un-bypass brings back the whole chain', async () => {
    await connect(0);
    const on = () => pedal.editPatch.effects.map((e) => e.enabled);
    fireEvent.click(screen.getByRole('button', { name: 'Bypass all' }));
    // Line Selector (slot 1) is a router, not an effect: bypass-all leaves it alone.
    await waitFor(() => expect(on()).toEqual([true, false, false, false]));
    fireEvent.click(screen.getByRole('button', { name: /Stereo Delay off — toggle/ }));
    await waitFor(() => expect(on()).toEqual([true, false, true, false]));
    fireEvent.click(screen.getByRole('button', { name: 'Bypass all' }));
    await waitFor(() => expect(on()).toEqual([true, false, false, false]));
    fireEvent.click(screen.getByRole('button', { name: 'Chain bypassed' }));
    await waitFor(() => expect(on()).toEqual([true, true, true, true]));
  });

  it('shows Line Selector as a router and greys out the effects it skips', async () => {
    await connect(0);
    fireEvent.click(screen.getByRole('button', { name: /Line Selector to next effect — toggle/ }));
    await waitFor(() => expect(pedal.editPatch.effects[0].enabled).toBe(false));
    expect(screen.getByRole('button', { name: /Line Selector to output — toggle/ })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '4: HD Hall Reverb (skipped by Line Selector)' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1: Line Selector (to output)' })).toBeInTheDocument();
  });

  it('marks effects whose footswitch is special (hold, momentary, trigger, tap)', async () => {
    await connect(0);
    await act(() => editorStore.getState().replaceEffect(2, 0x08000110)); // Hold Delay
    expect(await screen.findByRole('button', { name: /Hold Delay on — toggle/ })).toHaveAttribute(
      'title',
      expect.stringMatching(/On the pedal:/),
    );
    fireEvent.click(screen.getByTestId('pedal-2'));
    expect(screen.getByTestId('footswitch-role')).toHaveTextContent(/release it: the effect sound is held/i);
  });

  it('waits for the pedal to load a changed effect instead of failing on a half-loaded read', async () => {
    await connect(0);
    const device = editorStore.getState().device!;
    const real = device.readCurrentPatch.bind(device);
    const stale = await real();
    // As on fw 1.00: first the old effect, then a half-written slot that does not parse.
    vi.spyOn(device, 'readCurrentPatch')
      .mockResolvedValueOnce(stale)
      .mockResolvedValueOnce(new Uint8Array(stale.length).fill(0x7f));
    await act(() => editorStore.getState().replaceEffect(2, 0x08000110)); // Hold Delay
    expect(editorStore.getState().notice?.kind).not.toBe('error');
    expect(editorStore.getState().patch!.effects[2].id).toBe(0x08000110);
    expect(pedal.editPatch.effects[2].id).toBe(0x08000110);
    expect(device.readCurrentPatch).toHaveBeenCalledTimes(3);
  });

  it('adds an effect from the library with + and refuses a 7th', async () => {
    await connect(0);
    fireEvent.click(screen.getByRole('tab', { name: /Modulation/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Vintage Chorus' }));
    await waitFor(() => expect(ids(pedal)).toHaveLength(5));
    fireEvent.click(screen.getByRole('button', { name: 'Add Chorus Five' }));
    await waitFor(() => expect(ids(pedal)).toHaveLength(6));
    expect(screen.getByRole('button', { name: 'Add Tri Chorus' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add Tri Chorus' })).toHaveAttribute(
      'title',
      'A patch holds at most 6 effects',
    );
  });

  it('reorders with the move buttons and undoes with Ctrl+Z', async () => {
    await connect(0);
    fireEvent.click(screen.getByTestId('pedal-0'));
    fireEvent.click(screen.getByRole('button', { name: 'Move toward output' }));
    await waitFor(() => expect(ids(pedal)).toEqual(['6000061', '7000f00', '800007a', '9000081']));
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(ids(pedal)).toEqual(['7000f00', '6000061', '800007a', '9000081']));
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(ids(pedal)).toEqual(['6000061', '7000f00', '800007a', '9000081']));
  });

  it('removes the selected effect', async () => {
    await connect(0);
    fireEvent.click(screen.getByTestId('pedal-3'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove HD Hall Reverb' }));
    await waitFor(() => expect(ids(pedal)).toEqual(['7000f00', '6000061', '800007a']));
  });

  it('renames the patch on the pedal', async () => {
    await connect(0);
    const name = screen.getByRole('textbox', { name: 'Patch name' });
    fireEvent.change(name, { target: { value: 'Night Wash' } });
    fireEvent.blur(name);
    await waitFor(() => expect(getName(pedal.editPatch)).toBe('Night Wash'));
  });

  it('shows the effect description in a tooltip on focus', async () => {
    await connect(0);
    fireEvent.click(screen.getByRole('tab', { name: /Modulation/ }));
    fireEvent.focus(screen.getByTestId('lib-06000053'));
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent('BOSS CE-1 Chorus Ensemble (1976)');
    expect(tip).toHaveTextContent('Why this one');
  });

  it('saves to the current memory without asking, and asks before overwriting another', async () => {
    await connect(0);
    fireEvent.click(screen.getByRole('button', { name: /Stereo Delay on — toggle/ }));
    await waitFor(() => expect(screen.getByText('Edited')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(parsePatch(pedal.slots[0]).effects[2].enabled).toBe(false));
    await waitFor(() => expect(screen.queryByText('Edited')).not.toBeInTheDocument());

    // Save to another memory → confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Save to another memory' }));
    fireEvent.change(screen.getByLabelText('Memory'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save to 013' }));
    const dialog = await screen.findByRole('dialog', { name: 'Overwrite memory 013?' });
    expect(dialog).toHaveTextContent('Pop Chorus');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(getName(parsePatch(pedal.slots[12]))).toBe('Pop Chorus');

    fireEvent.click(screen.getByRole('button', { name: 'Save to another memory' }));
    fireEvent.change(screen.getByLabelText('Memory'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save to 013' }));
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Overwrite memory 013?' })).getByRole('button', {
        name: 'Overwrite',
      }),
    );
    await waitFor(() => expect(getName(parsePatch(pedal.slots[12]))).toBe('C-D-R+'));
  });

  it('asks before discarding unsaved edits when switching patches', async () => {
    await connect(0);
    fireEvent.click(screen.getByRole('button', { name: /Stereo Delay on — toggle/ }));
    await waitFor(() => expect(screen.getByTestId('slot-4')).toHaveTextContent('Shimmer'), { timeout: 5000 });
    fireEvent.click(screen.getByTestId('slot-4'));
    const dialog = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard & switch' }));
    await waitFor(() => expect(pedal.currentSlot).toBe(4));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Patch name' })).toHaveValue('Shimmer Reverb+'),
    );
  });

  it('follows knobs turned and patches switched on the pedal', async () => {
    await connect(0);
    act(() => pedal.turnKnob(1, 2, 12));
    await waitFor(() =>
      expect(screen.getAllByRole('slider', { name: 'Stereo Chorus Depth' })[0]).toHaveAttribute(
        'aria-valuenow',
        '12',
      ),
    );
    act(() => pedal.switchPatch(22));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Patch name' })).toHaveValue('Chorus One'),
    );
  });

  it('keeps Ctrl+S / Ctrl+Z working while a knob or footswitch has focus', async () => {
    await connect(0);
    const foot = screen.getByRole('button', { name: /Stereo Delay on — toggle/ });
    fireEvent.click(foot);
    await waitFor(() => expect(pedal.editPatch.effects[2].enabled).toBe(false));
    foot.focus();
    fireEvent.keyDown(foot, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(pedal.editPatch.effects[2].enabled).toBe(true));
    const knob = screen.getAllByRole('slider', { name: 'Stereo Chorus Depth' })[0];
    fireEvent.keyDown(knob, { key: 'ArrowDown' });
    fireEvent.keyDown(knob, { key: 's', ctrlKey: true });
    await waitFor(() =>
      expect(parsePatch(pedal.slots[0]).effects[1].params[0]).toBe(pedal.editPatch.effects[1].params[0]),
    );
  });

  it('notices when the pedal is unplugged and reconnects when it returns', async () => {
    const { createFakeMidiAccess } = await import('../../src/testing/FakeZoomPedal');
    pedal = new FakeZoomPedal({ slots: fixtureSlots(), currentSlot: 3 });
    const access = createFakeMidiAccess(pedal) as MIDIAccess & { setPlugged(on: boolean): void };
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access, configurable: true });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Connect pedal' }));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Patch name' })).toHaveValue('Phase Room'),
    );
    act(() => access.setPlugged(false));
    expect(await screen.findByRole('alert')).toHaveTextContent('The pedal was disconnected');
    act(() => access.setPlugged(true));
    await waitFor(
      () => expect(screen.getByRole('textbox', { name: 'Patch name' })).toHaveValue('Phase Room'),
      { timeout: 4000 },
    );
  });

  it('makes demo mode unmistakable', async () => {
    pedal = new FakeZoomPedal({ slots: fixtureSlots() });
    render(<App />);
    await act(() => editorStore.getState().connectWith(pedal, true));
    expect(await screen.findByText(/you are editing a simulated pedal/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect my real pedal' })).toBeInTheDocument();
  });

  it('shows no demo banner for a real connection', async () => {
    await connect(0);
    expect(screen.queryByText(/you are editing a simulated pedal/)).not.toBeInTheDocument();
  });

  it('restores chosen memories to factory, skipping ones that already match', async () => {
    const { MS70CDRP } = await import('../../src/devices/ms70cdrp/profile');
    const factory = await MS70CDRP.loadFactoryBank!();
    const slots = fixtureSlots();
    slots[1] = slots[40].slice(); // memory 002 changed
    slots[99] = slots[12].slice(); // memory 100 changed
    pedal = new FakeZoomPedal({ slots, currentSlot: 0 });
    render(<App />);
    await act(() => editorStore.getState().connectWith(pedal));
    await waitFor(() => expect(screen.getByTestId('slot-99')).toHaveTextContent('Pop Chorus'), {
      timeout: 5000,
    });
    await waitFor(() => expect(editorStore.getState().factory).not.toBeNull());
    // patch list marks the changed memories
    expect(within(screen.getByTestId('slot-1')).getByLabelText('changed from factory')).toBeInTheDocument();
    expect(within(screen.getByTestId('slot-2')).queryByLabelText('changed from factory')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Factory/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Factory presets' });
    expect(within(dialog).getByTestId('factory-summary')).toHaveTextContent('2 memories differ from factory');
    // only the changed ones are pre-selected
    expect(within(dialog).getByRole('checkbox', { name: 'Restore memory 002 to factory' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Restore memory 003 to factory' })).not.toBeChecked();
    // also tick an unchanged one: it must be skipped, not rewritten
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Restore memory 003 to factory' }));
    pedal.clearReceived();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Restore 3 to factory…' }));
    const confirm = await screen.findByRole('dialog', { name: 'Restore 3 memories to factory?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Restore factory presets' }));
    await waitFor(() =>
      expect(within(dialog).getByTestId('factory-summary')).toHaveTextContent('Every memory matches'),
    );

    const hex = (d: Uint8Array) => Array.from(d.subarray(0, d[4] | (d[5] << 8))).join();
    expect(hex(pedal.slots[1])).toBe(hex(factory.slots[1]));
    expect(hex(pedal.slots[99])).toBe(hex(factory.slots[99]));
    expect(pedal.sysexWith(0x45).length).toBe(2); // two writes, memory 003 skipped
    const { listLibrary } = await import('../../src/library/localLibrary');
    const notes = (await listLibrary()).map((e) => e.note);
    expect(notes).toContain('Auto-backup of memory 002 before restore');
    expect(notes).toContain('Auto-backup of memory 100 before restore');
  });

  it('never sends a message outside the allowlist', async () => {
    await connect(0);
    fireEvent.click(screen.getByTestId('pedal-0'));
    fireEvent.click(screen.getByRole('button', { name: 'Move toward output' }));
    await waitFor(() => expect(ids(pedal)[0]).toBe('6000061'));
    expect(pedal.forbidden).toEqual([]);
    expect(editorStore.getState().device?.rejectedCount).toBe(0);
  });
});
