import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { EffectArt, family } from '../../src/ui/components/EffectArt';
import { MS70CDRP } from '../../src/devices/ms70cdrp/profile';

describe('EffectArt', () => {
  const defs = [...MS70CDRP.effects.values()];

  it('draws a different picture for each of the 150 effects', () => {
    const art = defs.map((def) => {
      const { container, unmount } = render(<EffectArt def={def} />);
      // useId differs per render; compare the drawing, not the clip id.
      const svg = container.innerHTML.replace(/id="[^"]*"|url\(#[^)]*\)/g, '');
      unmount();
      return svg;
    });
    expect(defs).toHaveLength(150);
    expect(new Set(art).size).toBe(150);
  });

  it('picks the motif family from the effect name', () => {
    expect(family('CloneCho')).toBe('chorus');
    expect(family('TapeEcho')).toBe('delay');
    expect(family('ReverseDL')).toBe('delay');
    expect(family('Reverse Rev')).toBe('reverb');
    expect(family('Z TronFLT')).toBe('filter');
    expect(family('StonePha')).toBe('phaser');
    expect(family('Kick FLNG')).toBe('flanger');
    expect(family('LineSel')).toBe('router');
  });
});
