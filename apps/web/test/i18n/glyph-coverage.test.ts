/**
 * The 4.5 code point rule: every witness.* and line.* message in the 8 locales, and every param and
 * witness string of the S1 and S3 receipts, uses only code points the requested Plex subsets (5.3) or the
 * STIX list cover; CJK blocks only in ja and zh. The ranges are the unicode-range lines the Google
 * Fonts CSS2 API returned for IBM Plex Sans on 2026-11-16; S2 owns the font files, and a subset
 * change there must change these ranges in the same PR.
 */
import {
  type Receipt,
  verifyDerivative,
  verifyEvaluation,
  verifyRelationSamples,
  verifyRoots,
} from '@nextcalc/math-engine/verify';
import { describe, expect, it } from 'vitest';
import de from '@/messages/de.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import fr from '@/messages/fr.json';
import ja from '@/messages/ja.json';
import ru from '@/messages/ru.json';
import uk from '@/messages/uk.json';
import zh from '@/messages/zh.json';

type Range = readonly [number, number];
const r = (lo: number, hi: number = lo): Range => [lo, hi];

const LATIN: readonly Range[] = [
  r(0x0000, 0x00ff),
  r(0x0131),
  r(0x0152, 0x0153),
  r(0x02bb, 0x02bc),
  r(0x02c6),
  r(0x02da),
  r(0x02dc),
  r(0x0304),
  r(0x0308),
  r(0x0329),
  r(0x2000, 0x206f),
  r(0x20ac),
  r(0x2122),
  r(0x2191),
  r(0x2193),
  r(0x2212),
  r(0x2215),
  r(0xfeff),
  r(0xfffd),
];
const LATIN_EXT: readonly Range[] = [
  r(0x0100, 0x02ba),
  r(0x02bd, 0x02c5),
  r(0x02c7, 0x02cc),
  r(0x02ce, 0x02d7),
  r(0x02dd, 0x02ff),
  r(0x0304),
  r(0x0308),
  r(0x0329),
  r(0x1d00, 0x1dbf),
  r(0x1e00, 0x1e9f),
  r(0x1ef2, 0x1eff),
  r(0x2020),
  r(0x20a0, 0x20ab),
  r(0x20ad, 0x20c4),
  r(0x2113),
  r(0x2c60, 0x2c7f),
  r(0xa720, 0xa7ff),
];
const CYRILLIC: readonly Range[] = [
  r(0x0301),
  r(0x0400, 0x045f),
  r(0x0490, 0x0491),
  r(0x04b0, 0x04b1),
  r(0x2116),
];
const CYRILLIC_EXT: readonly Range[] = [
  r(0x0460, 0x052f),
  r(0x1c80, 0x1c8a),
  r(0x20b4),
  r(0x2de0, 0x2dff),
  r(0xa640, 0xa69f),
  r(0xfe2e, 0xfe2f),
];
const GREEK: readonly Range[] = [
  r(0x0370, 0x0377),
  r(0x037a, 0x037f),
  r(0x0384, 0x038a),
  r(0x038c),
  r(0x038e, 0x03a1),
  r(0x03a3, 0x03ff),
];
const STIX: readonly Range[] = [
  r(0x2212),
  r(0x2260),
  r(0x2264),
  r(0x2265),
  r(0x221e),
  r(0x221a),
  r(0x2248),
];
const CJK: readonly Range[] = [
  r(0x3000, 0x303f),
  r(0x3040, 0x30ff),
  r(0x4e00, 0x9fff),
  r(0xff00, 0xffef),
];
/** ◆ ✓ ◌ ✕ ∎ ⚠ must be inline SVG, never text (4.5). */
const GLYPHS = [0x25c6, 0x2713, 0x25cc, 0x2715, 0x220e, 0x26a0];

const BASE = [...LATIN, ...LATIN_EXT, ...CYRILLIC, ...CYRILLIC_EXT, ...GREEK, ...STIX];
const LOCALES = { en, de, es, fr, ja, ru, uk, zh } as const;

function strings(tree: unknown, out: string[] = []): string[] {
  if (typeof tree === 'string') out.push(tree);
  else if (typeof tree === 'object' && tree !== null)
    for (const v of Object.values(tree)) strings(v, out);
  return out;
}

function outside(text: string, ranges: readonly Range[]): string[] {
  const bad: string[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (GLYPHS.includes(cp) || !ranges.some(([lo, hi]) => cp >= lo && cp <= hi)) {
      bad.push(`U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
    }
  }
  return bad;
}

const OPTS = { now: () => 0 } as const;
const RECEIPTS: readonly Receipt[] = [
  verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS),
  verifyRoots(
    'x^3 - 3x^2 + 2x = 0',
    'x',
    { kind: 'set', roots: [{ value: 0 }, { value: 1 }, { value: 2 }], complete: true },
    OPTS,
  ),
  verifyRoots(
    'ln(x) = 0',
    'x',
    { kind: 'set', roots: [{ value: Number.NaN }], complete: false },
    OPTS,
  ),
  verifyRoots(
    'tan(x) = 0',
    'x',
    { kind: 'set', roots: [{ value: -Math.PI / 2 }, { value: Math.PI / 2 }], complete: false },
    OPTS,
  ),
  verifyRoots('(x-2)(x-3) = 0', 'x', { kind: 'set', roots: [{ value: 2 }], complete: true }, OPTS),
  verifyRoots('sqrt(x)^2 = x', 'x', { kind: 'allReals' }, OPTS),
  verifyRoots('1/(x - 0.005) = 0', 'x', { kind: 'none' }, OPTS),
  verifyRoots(
    'x^2 + 1 = 0',
    'x',
    {
      kind: 'set',
      roots: [{ value: { real: 0, imag: 1 } }, { value: { real: 0, imag: -1 } }],
      complete: true,
    },
    OPTS,
  ),
  // The S3 receipts (final review G-4): they carry U+2248 (1/3 and sin(60)), U+221A (sin(60)) and U+00D7 (the
  // flipped relation field); the ln(x) derivative is a sampled receipt.
  verifyEvaluation('1/3', 0.3333333333333333, OPTS),
  verifyEvaluation('sin(60)', 0.7, { ...OPTS, angleUnit: 'deg' }),
  verifyRelationSamples('y > sin(x)', [-10, 10], [-10, 10], (x, y) => Math.sin(x) - y, OPTS),
  verifyDerivative('ln(x)', '1/x', 'x', OPTS),
];

describe.each(Object.entries(LOCALES))('glyph coverage: %s', (locale, messages) => {
  const ranges = locale === 'ja' || locale === 'zh' ? [...BASE, ...CJK] : BASE;

  it('every witness.* and line.* message stays inside the loaded subsets', () => {
    const tree = messages as Readonly<Record<string, unknown>>;
    const texts = [...strings(tree['witness']), ...strings(tree['line'])];
    expect(texts.length).toBeGreaterThan(0);
    const bad = texts.flatMap((s) => outside(s, ranges).map((cp) => `${cp} in "${s}"`));
    expect(bad).toEqual([]);
  });
});

describe('glyph coverage: receipt strings', () => {
  it('every param, witness, claim and decimal string of the S1 and S3 receipts stays inside the base subsets', () => {
    const texts: string[] = [];
    for (const receipt of RECEIPTS) {
      texts.push(receipt.claim, receipt.readAs);
      for (const check of receipt.checks) {
        texts.push(...Object.values(check.params).map(String));
        if (check.status === 'fail') texts.push(...strings(check.witness));
      }
      for (const root of receipt.certifiedRoots ?? [])
        if (root.decimal !== null) texts.push(root.decimal);
    }
    expect(texts.flatMap((s) => outside(s, BASE))).toEqual([]);
  });
});
