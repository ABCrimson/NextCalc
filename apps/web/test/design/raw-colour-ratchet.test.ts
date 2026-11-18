/**
 * The raw-colour ratchet (spec 6.2, 7 item 3; ruling 76). Counts only fall.
 * UPDATE_RAW_COLOUR_RATCHET=1 rewrites the file only when no file's count rose
 * and no file is new; otherwise it writes nothing and "no file rises" lists them.
 * UPDATE_RAW_COLOUR_RATCHET=rebase records the measured counts after a pattern
 * change; the commit that runs it names it in its body.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  RATCHET_FILE,
  ratchetUpdate,
  rawColourCount,
  rawColourCounts,
  risenOrNew,
} from './raw-colour';
import { NL } from './scan';

const counts = rawColourCounts();
// JSON.parse returns any; the annotation types the record without a cast.
const recorded: Record<string, number> = existsSync(RATCHET_FILE)
  ? JSON.parse(readFileSync(RATCHET_FILE, 'utf8'))
  : {};

// Bracket access: tsconfig sets noPropertyAccessFromIndexSignature.
const update = ratchetUpdate(process.env['UPDATE_RAW_COLOUR_RATCHET'], counts, recorded);
if (update !== null) writeFileSync(RATCHET_FILE, `${JSON.stringify(update, null, 2)}${NL}`);
const ratchet = update ?? recorded;

describe('raw-colour ratchet', () => {
  it('counts palette utilities, hex, rgb, hsl, hwb and oklch literals, and nothing else', () => {
    expect(
      rawColourCount(
        'text-blue-400 dark:bg-slate-900/50 #fff #a1b2c3 rgba(0, 0, 0, 0.1) rgb(1 2 3)',
      ),
    ).toBe(6);
    expect(
      rawColourCount(
        'ring-offset-red-500 inset-ring-blue-500 outline-blue-500 divide-gray-200 accent-blue-600 caret-pink-500 decoration-red-400 placeholder-gray-400 shadow-red-500/50 inset-shadow-sky-300 drop-shadow-lime-400 text-shadow-rose-200 border-t-red-500 border-s-zinc-300',
      ),
    ).toBe(14);
    expect(rawColourCount('text-mauve-500 bg-olive-600 border-mist-300 text-taupe-700')).toBe(4);
    expect(
      rawColourCount(
        'text-[hsl(0_100%_50%)] bg-[oklch(0.5_0.1_20)] hsla(0, 0%, 0%, 0.5) hwb(120 0% 0%) oklch(0.7 0.1 200)',
      ),
    ).toBe(5);
    expect(
      rawColourCount('text-foreground border-border #main-content &#123; text-blue-4000 bg-ink/50'),
    ).toBe(0);
    expect(
      rawColourCount(
        'shadow-sm ring-offset-2 drop-shadow-md color-mix(in oklch, red, blue) myoklch( text-[crimson]',
      ),
    ).toBe(0);
  });

  it('UPDATE_RAW_COLOUR_RATCHET=1 only lowers; =rebase records the measured counts', () => {
    const before = { 'a.tsx': 3, 'b.tsx': 2 };
    expect(ratchetUpdate('1', { 'b.tsx': 1, 'a.tsx': 2 }, before)).toEqual({
      'a.tsx': 2,
      'b.tsx': 1,
    });
    expect(ratchetUpdate('1', { 'a.tsx': 4, 'b.tsx': 2 }, before)).toBeNull();
    expect(ratchetUpdate('1', { 'a.tsx': 3, 'c.tsx': 1 }, before)).toBeNull();
    expect(risenOrNew({ 'a.tsx': 4, 'c.tsx': 1 }, before)).toEqual([
      'a.tsx: 4 > 3',
      'c.tsx: 1 > 0',
    ]);
    const rebased = ratchetUpdate('rebase', { 'c.tsx': 1, 'a.tsx': 4 }, before);
    expect(rebased).toEqual({ 'a.tsx': 4, 'c.tsx': 1 });
    expect(Object.keys(rebased ?? {})).toEqual(['a.tsx', 'c.tsx']);
    expect(ratchetUpdate(undefined, { 'a.tsx': 1 }, before)).toBeNull();
  });

  it('the ratchet file exists', () => {
    expect(existsSync(RATCHET_FILE)).toBe(true);
  });

  it('no file rises above its recorded count', () => {
    expect(risenOrNew(counts, ratchet)).toEqual([]);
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
