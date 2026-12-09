import { useId } from 'react';
import type { EffectDef } from '../../devices/types';
import { PROFILES } from '../../devices/registry';

/** Small deterministic hash, so every effect gets its own variation of its motif. */
function hash(n: number) {
  let h = n | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

const f = (n: number) => +n.toFixed(1);

let seeds: Map<number, number> | null = null;
/**
 * The hash input per effect id. Hashes can give two effects the same drawing, so on a clash
 * the next seed is tried. Effects go in id order, so the result never changes between loads.
 */
export function seedOf(def: EffectDef) {
  if (!seeds) {
    seeds = new Map();
    const taken = new Set<string>();
    for (const e of PROFILES.flatMap((p) => [...p.effects.values()]).sort((a, b) => a.id - b.id)) {
      let seed = e.id;
      // Capped: a family with more effects than variants repeats a drawing rather than hang.
      for (let i = 0; i < 64 && taken.has(JSON.stringify(motif(e.name, hash(seed)))); i++) seed += 0x10000;
      taken.add(JSON.stringify(motif(e.name, hash(seed))));
      seeds.set(e.id, seed);
    }
  }
  return seeds.get(def.id) ?? def.id;
}

/** A polyline path of y(x) over the face (x 4..36, centre y 20). */
function curve(y: (t: number) => number, steps = 48) {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    d += `${i ? 'L' : 'M'}${f(4 + t * 32)} ${f(20 + y(t))}`;
  }
  return d;
}

/** Which shape family an effect's motif uses, from its name. */
export function family(name: string): string {
  const n = name.toLowerCase();
  if (/clonecho|miragecho|vintagece|ensemble/.test(n)) return 'chorus'; // "…echo" is not a delay here
  if (/reversedl|multitap|ppd$/.test(n)) return 'delay';
  if (
    /rev|room|hall|plate|church|arena|ambience|chamber|cave|space|particle|spring|earlyref|shimmer|mangled|slap back r/.test(
      n,
    )
  )
    return 'reverb';
  if (/delay|echo|dly|dl$|slapback/.test(n)) return 'delay';
  if (/comp|limi/.test(n)) return 'comp';
  if (/gate|znr|slowattck/.test(n)) return 'gate';
  if (/geq|peq|paraeq|exciter|bottom|splitter/.test(n)) return 'eq';
  if (/wah|flt|filter|cry|lowpass/.test(n)) return 'filter';
  if (/pha|vibe/.test(n)) return 'phaser';
  if (/fl(a)?ng/.test(n)) return 'flanger';
  if (/cho|ensm?bl|detune/.test(n)) return 'chorus';
  if (/trem|slicer|pan|loop/.test(n)) return 'tremolo';
  if (/oct|hps|shift|geminos/.test(n)) return 'pitch';
  if (/ring|bit|bomber|synth|organ|closet/.test(n)) return 'digital';
  if (/bpm/.test(n)) return 'bpm';
  if (/linesel/.test(n)) return 'router';
  return 'wave';
}

/** The motif drawn on the pedal face: one shape family per kind of effect, varied by `h`. */
export function motif(name: string, h: number): { d: string; dots?: [number, number, number][] } {
  const v = (bits: number, shift: number) => (h >>> shift) % bits; // 0..bits-1
  const amp = 6 + v(4, 0) * 1.5;
  const freq = 1.5 + v(5, 3) * 0.5;
  const phase = v(8, 7) / 8;
  const fam = family(name);
  const sin = (t: number, k = freq, a = amp) => a * Math.sin(2 * Math.PI * (k * t + phase));

  if (fam === 'reverb') {
    // Reverb: arcs spreading from a source; position, spread and spacing vary.
    const cx = 6 + v(4, 10) * 2;
    const rings = 3 + v(4, 12);
    const gap = 2.5 + v(3, 14) * 0.8;
    const half = 0.5 + v(4, 16) * 0.2; // half the arc's angle, radians
    let d = `M${cx} 20h0.1`;
    for (let i = 1; i <= rings; i++) {
      const r = 2 + i * gap;
      const [c, s] = [Math.cos(half) * r, Math.sin(half) * r];
      d += `M${f(cx + c)} ${f(20 - s)}A${f(r)} ${f(r)} 0 0 1 ${f(cx + c)} ${f(20 + s)}`;
    }
    return { d };
  }
  if (fam === 'delay') {
    // Delay: repeats getting smaller and quieter; spacing, decay and slope vary.
    const count = 4 + v(3, 10);
    const gap = 26 / count;
    const shrink = 0.72 + v(3, 12) * 0.06;
    const slope = (v(5, 14) - 2) * 1.2;
    const dots: [number, number, number][] = [];
    for (let i = 0, r = 4; i < count; i++, r *= shrink)
      dots.push([f(9 + i * gap), f(20 + i * slope - slope), f(r)]);
    return { d: '', dots: /reverse/i.test(name) ? dots.map(([x, y, r]) => [f(40 - x), y, r]) : dots };
  }
  if (fam === 'comp') {
    // Compressor: a level line that bends over a threshold.
    const knee = 0.35 + v(4, 10) * 0.08;
    return { d: curve((t) => (t < knee ? 12 - t * 40 : 12 - knee * 40 - (t - knee) * (4 + v(4, 12) * 3))) };
  }
  if (fam === 'gate') {
    // Gate: pulses that open and close.
    const pulses = 2 + v(3, 10);
    return { d: curve((t) => ((t * pulses) % 1 < 0.55 ? -amp : amp * 0.6), 96) };
  }
  if (fam === 'eq') {
    // EQ: bars of varying heights.
    const bars = 5 + v(4, 10);
    let d = '';
    for (let i = 0; i < bars; i++) {
      const x = 6 + (i * 28) / (bars - 1);
      d += `M${f(x)} 30V${f(20 - sin(i / bars, 1 + v(3, 12) * 0.5, 9))}`;
    }
    return { d };
  }
  if (fam === 'filter') {
    // Filter: a resonant peak that moves.
    const peak = 0.25 + v(6, 10) * 0.1;
    const q = 0.06 + v(3, 14) * 0.03;
    return {
      d: curve((t) => 6 - 16 * Math.exp(-((t - peak) ** 2) / (2 * q * q)) + (t > peak ? (t - peak) * 20 : 0)),
    };
  }
  if (fam === 'phaser') {
    // Phaser: a swirl.
    const turns = 2 + v(3, 10) * 0.5;
    let d = '';
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * turns * 2 * Math.PI + phase * 6;
      const r = 1 + (i / 60) * 12;
      d += `${i ? 'L' : 'M'}${f(20 + r * Math.cos(a))} ${f(20 + r * Math.sin(a))}`;
    }
    return { d };
  }
  if (fam === 'flanger') {
    // Flanger: a sweep that speeds up, like a jet.
    return { d: curve((t) => sin(t * t, freq * 2.5), 96) };
  }
  if (fam === 'chorus') {
    // Chorus: two waves slightly out of step.
    const shift = 0.08 + v(4, 10) * 0.04;
    return { d: curve((t) => sin(t)) + curve((t) => sin(t + shift) * 0.75) };
  }
  if (fam === 'tremolo') {
    // Tremolo / slicer / panner: a wave whose loudness pulses.
    return {
      d: curve((t) => sin(t, freq * 4, amp) * (0.5 + 0.5 * Math.sin(2 * Math.PI * freq * 0.5 * t)), 120),
    };
  }
  if (fam === 'pitch') {
    // Pitch: steps up an interval.
    const steps = 3 + v(3, 10);
    const rise = 12 + v(4, 12) * 3;
    return { d: curve((t) => rise / 2 - Math.floor(t * steps) * (rise / (steps - 1)), 96) };
  }
  if (fam === 'digital') {
    // Digital / synth: a stepped wave.
    const levels = 3 + v(4, 10);
    return { d: curve((t) => Math.round((sin(t) / amp) * levels) * (amp / levels), 96) };
  }
  if (fam === 'bpm') {
    // Tap tempo: evenly spaced beats.
    let d = '';
    for (let i = 0; i < 4; i++) d += `M${8 + i * 8} 26V${i % 4 ? 18 : 12}`;
    return { d };
  }
  if (fam === 'router') {
    // Router: one line splitting into two.
    return { d: 'M4 20h12M16 20l12 -8h8M16 20l12 8h8' };
  }
  // Anything else (Vibrato, Kick Flanger…): a plain wave.
  return { d: curve((t) => sin(t)) };
}

/** An original mini pedal drawing for an effect: category colour, face plate and motif. */
export function EffectArt({
  def,
  size = 28,
  className = '',
}: {
  def: EffectDef;
  size?: number;
  className?: string;
}) {
  const clip = useId();
  const { d, dots } = motif(def.name, hash(seedOf(def)));
  return (
    <svg
      viewBox="0 0 40 52"
      width={size}
      height={f((size * 52) / 40)}
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <rect x="1" y="1" width="38" height="50" rx="5" fill={`var(--color-fx-${def.category})`} />
      <rect
        x="1"
        y="1"
        width="38"
        height="50"
        rx="5"
        fill="none"
        stroke="rgb(0 0 0 / 0.4)"
        strokeWidth="1.5"
      />
      <rect x="3" y="7" width="34" height="27" rx="3" fill="rgb(0 0 0 / 0.55)" />
      <circle cx="20" cy="4" r="1.3" fill="rgb(0 0 0 / 0.5)" />
      <clipPath id={clip}>
        <rect x="3" y="7" width="34" height="27" rx="3" />
      </clipPath>
      <g
        clipPath={`url(#${clip})`}
        fill="none"
        stroke="#fafafa"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(0 0.5)"
      >
        {d && <path d={d} />}
        {dots?.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r} fill="#fafafa" stroke="none" opacity={1 - i * 0.12} />
        ))}
      </g>
      <circle cx="20" cy="43" r="5" fill="rgb(0 0 0 / 0.35)" stroke="rgb(0 0 0 / 0.5)" />
    </svg>
  );
}
