/**
 * Secondary text in the bifurcation diagram's overlay panels meets WCAG 2.2 AA
 * (4.5:1 for text under 18.66px bold). The panels are translucent black over
 * the canvas gradient in both themes, so the text is measured over the
 * gradient's lightest stop, through the panel (and the preset row's hover tint).
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { luminanceOfEncoded } from '@/test/wcag-contrast';

type Rgb = readonly [number, number, number];

const source = readFileSync(
  resolve(import.meta.dirname, 'bifurcation-diagram-renderer.tsx'),
  'utf8',
);

function hex(value: string): Rgb {
  const n = Number.parseInt(value, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** `top` at `alpha` over `under`, blended in gamma-encoded sRGB as the browser does. */
function over(top: Rgb, alpha: number, under: Rgb): Rgb {
  return [
    alpha * top[0] + (1 - alpha) * under[0],
    alpha * top[1] + (1 - alpha) * under[1],
    alpha * top[2] + (1 - alpha) * under[2],
  ];
}

function ratio(a: Rgb, b: Rgb): number {
  const la = luminanceOfEncoded([a[0], a[1], a[2]]);
  const lb = luminanceOfEncoded([b[0], b[1], b[2]]);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const WHITE: Rgb = [1, 1, 1];
const BLACK: Rgb = [0, 0, 0];

/** The lightest stop of the canvas background gradient, read from the renderer. */
function lightestCanvasStop(): Rgb {
  const stops = [...source.matchAll(/bg\.addColorStop\([\d.]+, '#([0-9a-f]{6})'\)/gi)].map((m) =>
    hex(m[1] ?? '000000'),
  );
  if (stops.length === 0) throw new Error('no canvas gradient stops found');
  return stops.reduce((a, b) =>
    luminanceOfEncoded([a[0], a[1], a[2]]) >= luminanceOfEncoded([b[0], b[1], b[2]]) ? a : b,
  );
}

describe('bifurcation overlay text meets 4.5:1', () => {
  const canvas = lightestCanvasStop();

  // [text, classes in the source, panel alpha, hover tint alpha]
  const cases: Array<[string, string, number, number]> = [
    ['preset equation (hovered row)', 'text-[9px] font-mono text-white/60 mt-0.5', 0.85, 0.08],
    ['map description', 'text-[10px] font-mono text-white/60 italic', 0.8, 0],
    ['controls hint', 'text-[9px] text-white/60 font-mono leading-relaxed', 0.8, 0],
  ];

  it.each(cases)('%s', (_name, classes, panelAlpha, hoverAlpha) => {
    expect(source).toContain(classes);
    const panel = over(WHITE, hoverAlpha, over(BLACK, panelAlpha, canvas));
    expect(ratio(over(WHITE, 0.6, panel), panel)).toBeGreaterThanOrEqual(4.5);
  });

  it('leaves no panel text at 35% white or less', () => {
    expect(source).not.toMatch(/text-white\/(10|15|20|25|30|35)\b/);
  });
});
