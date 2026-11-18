/**
 * Text overlays on the Lorenz 3D canvas meet WCAG 2.2 AA (4.5:1 for text under
 * 18.66px bold): the canvas clears to #050912 in both themes, so every overlay
 * is measured against that colour, through its own backing (opaque black or
 * translucent black).
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encoded, luminanceOfEncoded, parseOklch } from '@/test/wcag-contrast';

type Rgb = readonly [number, number, number];

const source = readFileSync(resolve(import.meta.dirname, 'lorenz-3d-renderer.tsx'), 'utf8');

/** The canvas clear colour, read from the renderer so the test follows it. */
function canvasColour(): Rgb {
  const hex = /scene\.background = new THREE\.Color\(0x([0-9a-f]{6})\)/i.exec(source)?.[1];
  if (!hex) throw new Error('lorenz-3d-renderer.tsx sets no scene.background colour');
  const n = Number.parseInt(hex, 16);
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
// Tailwind v4 --color-cyan-400 (node_modules/tailwindcss/theme.css).
const CYAN_400: Rgb = encoded(parseOklch('oklch(78.9% 0.154 211.53)'));

describe('Lorenz canvas overlays meet 4.5:1 over the canvas', () => {
  const canvas = canvasColour();

  // [overlay, classes that must appear together in the source, text, text alpha, backing alpha]
  const overlays: Array<[string, string, Rgb, number, number]> = [
    ['idle hint', 'text-white/60 font-mono bg-black/80', WHITE, 0.6, 0.8],
    ['interaction hint', 'text-cyan-400/80 font-mono bg-black px-2', CYAN_400, 0.8, 1],
    ['point-count badge', 'text-white/60 font-mono bg-black px-2', WHITE, 0.6, 1],
    ['pipeline badge', 'text-cyan-400/70 font-mono bg-black px-2', CYAN_400, 0.7, 1],
    ['zoom readout', 'font-mono text-white/50 bg-black/40', WHITE, 0.5, 0.4],
  ];

  it.each(overlays)('%s', (_name, classes, text, textAlpha, backingAlpha) => {
    expect(source).toContain(classes);
    const backing = over(BLACK, backingAlpha, canvas);
    expect(ratio(over(text, textAlpha, backing), backing)).toBeGreaterThanOrEqual(4.5);
  });

  it('leaves no overlay text below 50% white', () => {
    expect(source).not.toMatch(/text-white\/[1-4]0\b/);
  });

  it('measures the former idle hint, 30% white on the bare canvas, below 4.5:1', () => {
    expect(ratio(over(WHITE, 0.3, canvas), canvas)).toBeLessThan(4.5);
  });
});

describe('Lorenz bottom-left hints stay legible over a bright trajectory line', () => {
  const backing = over(BLACK, 0.8, WHITE);

  it.each([
    ['idle hint', WHITE, 0.6],
    ['interaction hint', CYAN_400, 0.8],
  ] as const)('%s over pure white', (_name, text, textAlpha) => {
    expect(ratio(over(text, textAlpha, backing), backing)).toBeGreaterThanOrEqual(4.5);
  });
});
