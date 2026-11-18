/**
 * The raw-colour ratchet (spec 6.2, 7 item 3). Counts only fall. Regenerate
 * after lowering counts with UPDATE_RAW_COLOUR_RATCHET=1; never to raise one.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RATCHET_FILE, rawColourCount, rawColourCounts } from './raw-colour';
import { NL } from './scan';

const counts = rawColourCounts();

// Bracket access: tsconfig sets noPropertyAccessFromIndexSignature.
if (process.env['UPDATE_RAW_COLOUR_RATCHET'] === '1') {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(RATCHET_FILE, `${JSON.stringify(sorted, null, 2)}${NL}`);
}

describe('raw-colour ratchet', () => {
  it('counts palette utilities, hex and rgb literals, and nothing else', () => {
    expect(
      rawColourCount(
        'text-blue-400 dark:bg-slate-900/50 #fff #a1b2c3 rgba(0, 0, 0, 0.1) rgb(1 2 3)',
      ),
    ).toBe(6);
    expect(
      rawColourCount('text-foreground border-border #main-content &#123; text-blue-4000 bg-ink/50'),
    ).toBe(0);
  });

  it('the ratchet file exists', () => {
    expect(existsSync(RATCHET_FILE)).toBe(true);
  });

  const ratchet = existsSync(RATCHET_FILE)
    ? (JSON.parse(readFileSync(RATCHET_FILE, 'utf8')) as Record<string, number>)
    : {};

  it('no file rises above its recorded count', () => {
    const risen = Object.entries(counts)
      .filter(([file, count]) => count > (ratchet[file] ?? 0))
      .map(([file, count]) => `${file}: ${count} > ${ratchet[file] ?? 0}`);
    expect(risen).toEqual([]);
  });

  it('holds one positive entry per file that still has raw colours', () => {
    const stale = Object.entries(ratchet)
      .filter(
        ([file, recorded]) =>
          Number.isInteger(recorded) === false || recorded <= 0 || (counts[file] ?? 0) === 0,
      )
      .map(([file]) => file);
    expect(stale).toEqual([]);
  });
});
