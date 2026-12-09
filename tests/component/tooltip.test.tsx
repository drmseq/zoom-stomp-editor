import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Tooltip } from '../../src/ui/components/Tooltip';

function Two() {
  return (
    <>
      <Tooltip content="tip A" delay={0}>
        <button>A</button>
      </Tooltip>
      <Tooltip content="tip B" delay={0}>
        <button>B</button>
      </Tooltip>
    </>
  );
}

const wait = () => act(() => new Promise((r) => setTimeout(r, 5)));

describe('Tooltip', () => {
  it('shows only one tooltip even if mouseleave is missed', async () => {
    render(<Two />);
    fireEvent.mouseEnter(screen.getByText('A'));
    await wait();
    fireEvent.mouseEnter(screen.getByText('B'));
    await wait();
    expect(screen.getAllByRole('tooltip').map((t) => t.textContent)).toEqual(['tip B']);
  });

  it('closes on mouse wheel and on scroll without focus', async () => {
    render(<Two />);
    fireEvent.mouseEnter(screen.getByText('A'));
    await wait();
    fireEvent.wheel(window);
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.mouseEnter(screen.getByText('B'));
    await wait();
    fireEvent.scroll(window);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('follows a focused anchor on scroll', async () => {
    render(<Two />);
    act(() => screen.getByText('A').focus());
    await wait();
    fireEvent.scroll(window);
    expect(screen.getByRole('tooltip').textContent).toBe('tip A');
  });
});
