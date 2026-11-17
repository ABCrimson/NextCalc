import { describe, expect, it } from 'vitest';
import { animationStyle, HUE_STEP_DEG } from './effects';

const CHROMA = 0.2;

/** Parse `@keyframes <name>{<pct>%{stop-color:oklch(L C H)}...}` into [pct, L, C, H] rows. */
function parseKeyframes(css: string, name: string) {
  const start = css.indexOf(`@keyframes ${name}{`);
  const block = start < 0 ? null : /^([^@]*)/.exec(css.slice(start + `@keyframes ${name}{`.length));
  if (!block?.[1]) throw new Error(`keyframes ${name} not found`);
  const frame = /([\d.]+)%\{stop-color:oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)\}/g;
  return [...block[1].matchAll(frame)].map((m) => ({
    pct: Number(m[1]),
    l: Number(m[2]),
    c: Number(m[3]),
    h: Number(m[4]),
  }));
}

/** OKLCH to OKLab (a = C cos h, b = C sin h). */
function toLab({ l, c, h }: { l: number; c: number; h: number }) {
  const rad = (h * Math.PI) / 180;
  return { l, a: c * Math.cos(rad), b: c * Math.sin(rad) };
}

describe('animationStyle hue cycle', () => {
  const node = animationStyle({
    prefix: 't-',
    hueCycle: {
      stops: [{ id: 'stop-a', lightness: 0.8, chroma: CHROMA, hue: 40 }],
      durationSec: 12,
    },
  });
  const css = node.text ?? '';
  const frames = parseKeyframes(css, 't-hue0');

  it('steps the hue every HUE_STEP_DEG degrees across one full turn', () => {
    expect(HUE_STEP_DEG).toBe(15);
    expect(frames).toHaveLength(360 / HUE_STEP_DEG + 1);
    expect(frames[0]?.pct).toBe(0);
    expect(frames.at(-1)?.pct).toBe(100);
    expect(frames.at(-1)?.h).toBe(frames[0]?.h);
  });

  it('keeps OKLab midpoint chroma of consecutive keyframes at or above 0.99 of the stop chroma', () => {
    for (let i = 0; i + 1 < frames.length; i++) {
      const prev = frames[i];
      const next = frames[i + 1];
      if (!prev || !next) throw new Error(`keyframe ${i} missing`);
      const p = toLab(prev);
      const q = toLab(next);
      const midChroma = Math.hypot((p.a + q.a) / 2, (p.b + q.b) / 2);
      expect(midChroma).toBeGreaterThanOrEqual(0.99 * CHROMA);
    }
  });

  it('keeps the animation rule, duration and reduced-motion switch-off', () => {
    expect(css).toContain('#stop-a{animation:t-hue0 12s linear infinite}');
    expect(css).toContain('@media (prefers-reduced-motion:reduce){#stop-a{animation:none}}');
  });
});
