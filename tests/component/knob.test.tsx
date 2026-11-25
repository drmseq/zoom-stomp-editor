import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Knob } from '../../src/ui/components/Knob';
import { ParamControl } from '../../src/ui/components/ParamControl';
import { MS70CDRP } from '../../src/devices/ms70cdrp/profile';

const delay = MS70CDRP.effects.get(0x08000011)!; // Time (labels), Mode (word list), Repeat (0-100)

describe('Knob', () => {
  it('is an accessible slider with a formatted value', () => {
    render(<Knob param={delay.params[2]} value={30} onChange={() => {}} context="Delay" />);
    const s = screen.getByRole('slider', { name: 'Delay Repeat' });
    expect(s).toHaveAttribute('aria-valuenow', '30');
    expect(s).toHaveAttribute('aria-valuemax', '100');
    expect(s).toHaveAttribute('aria-valuetext', '30');
  });

  it('changes with arrow keys, PageUp, Home/End and resets on double-click', () => {
    const onChange = vi.fn();
    render(<Knob param={delay.params[2]} value={50} onChange={onChange} />);
    const s = screen.getByRole('slider');
    fireEvent.keyDown(s, { key: 'ArrowUp' });
    fireEvent.keyDown(s, { key: 'ArrowLeft' });
    fireEvent.keyDown(s, { key: 'PageUp' });
    fireEvent.keyDown(s, { key: 'End' });
    fireEvent.keyDown(s, { key: 'Home' });
    fireEvent.doubleClick(s);
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([51, 50, 60, 100, 0, delay.params[2].default]);
  });

  it('accumulates a burst of key presses that arrive before a re-render', () => {
    const onChange = vi.fn();
    render(<Knob param={delay.params[2]} value={10} onChange={onChange} />);
    const s = screen.getByRole('slider');
    for (let i = 0; i < 25; i++) fireEvent.keyDown(s, { key: 'ArrowUp' });
    expect(onChange).toHaveBeenLastCalledWith(35);
  });

  it('follows vertical drags and never leaves the range', () => {
    const onChange = vi.fn();
    render(<Knob param={delay.params[2]} value={95} onChange={onChange} />);
    const s = screen.getByRole('slider');
    fireEvent.pointerDown(s, { clientY: 200, pointerId: 1 });
    fireEvent.pointerMove(s, { clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(s, { pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(100);
  });

  it('shows tempo-sync values as note fractions', () => {
    render(<Knob param={delay.params[0]} value={962} onChange={() => {}} />);
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '1/4×16');
  });
});

describe('ParamControl', () => {
  it('renders short word lists as a radio group', () => {
    const onChange = vi.fn();
    render(<ParamControl param={delay.params[1]} value={0} onChange={onChange} context="Delay" />);
    const group = screen.getByRole('radiogroup', { name: 'Delay Mode' });
    expect(group).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'BPM SYNC' }));
    expect(onChange).toHaveBeenCalledWith(2);
    expect(screen.getByRole('radio', { name: 'SHORT' })).toHaveAttribute('aria-checked', 'true');
  });

  it('renders numeric ranges as a knob', () => {
    render(<ParamControl param={delay.params[2]} value={5} onChange={() => {}} />);
    expect(screen.getByRole('slider')).toBeInTheDocument();
  });
});
