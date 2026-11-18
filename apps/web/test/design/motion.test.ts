/** P13: motion only when the truth of something changes (spec 2, 5.5). */
import { describe, expect, it } from 'vitest';
import { lineOf, sourceFiles } from './scan';

describe('P13 motion', () => {
  it('no *.css file under apps/web says infinite', () => {
    const found = sourceFiles(['.'], ['.css'], { includeTests: true }).flatMap((file) =>
      [...file.text.matchAll(/infinite/g)].map((m) => `${file.rel}:${lineOf(file.text, m.index)}`),
    );
    expect(found).toEqual([]);
  });

  // animate-ping and animate-bounce are infinite in Tailwind's theme. share-dialog.tsx
  // pings only while its status is 'connecting', a state that ends, so it is the one
  // allowed site; a new file or a changed count fails (ruling 80).
  it('no looping animation class in app/ or components/ beyond the state-bound ping', () => {
    const pattern =
      /(?<![A-Za-z0-9_-])animate-(?:pulse|ping|bounce|gradient|mesh|float|pulse-glow)(?![A-Za-z0-9_-])/g;
    const counts: Record<string, number> = {};
    for (const file of sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css'])) {
      const n = [...file.text.matchAll(pattern)].length;
      if (n > 0) counts[file.rel] = n;
    }
    expect(counts).toEqual({ 'components/worksheet/share-dialog.tsx': 1 });
  });

  // An inline iteration count, or an animation string that holds a duration before
  // `infinite`, loops forever without a class. Prose that only says "infinite" has no
  // duration token before it and does not match.
  it('no inline animationIterationCount or duration-then-infinite animation string', () => {
    const pattern =
      /animationIterationCount|['"`][^'"`]*[0-9.]+m?s[^'"`]*[ ]infinite\b[^'"`]*['"`]/g;
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx']).flatMap((file) =>
      [...file.text.matchAll(pattern)].map(
        (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
      ),
    );
    expect(found).toEqual([]);
  });

  // An endless Motion loop is allowed only where it shows a live state (a running
  // step, an active node, a computing indicator); a decorative one is not. Each entry
  // is a file and the number of endless repeats it keeps (ruling 74); a new file or a
  // changed count fails.
  it('an endless Motion repeat appears only in the state-bound allowlist', () => {
    const STATE_BOUND: Readonly<Record<string, number>> = {
      'components/algorithms/PageRankGraphRenderer.tsx': 1,
      'components/algorithms/QuantumSimulator.tsx': 1,
      'components/algorithms/ZKPComputeVisualizer.tsx': 1,
      'components/chaos/bifurcation-diagram-renderer.tsx': 1,
    };
    const pattern = /repeat:[ ]*(?:Infinity|Number[.]POSITIVE_INFINITY|Number[.]MAX_SAFE_INTEGER)/g;
    const counts: Record<string, number> = {};
    for (const file of sourceFiles(['app', 'components'], ['.ts', '.tsx'])) {
      const n = [...file.text.matchAll(pattern)].length;
      if (n > 0) counts[file.rel] = n;
    }
    expect(counts).toEqual(STATE_BOUND);
  });

  // The server renders without a reduced-motion preference, so an element sent
  // with an inline `initial` style stays hidden when a reduced-motion client
  // drops `animate` through a conditional JSX spread. `MotionConfig
  // reducedMotion="user"` already switches transform animations off, so the
  // props are passed unconditionally.
  it('no motion props are spread conditionally on reduced motion', () => {
    const pattern = /[{][.][.][.][(]\s*\w*[Rr]educ\w*\s*[?]\s*[{][}]\s*:\s*[{]/g;
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx']).flatMap((file) =>
      [...file.text.matchAll(pattern)].map((m) => `${file.rel}:${lineOf(file.text, m.index)}`),
    );
    expect(found).toEqual([]);
  });

  // The same defect in a second spelling (ruling 72): a value that holds the motion
  // props on a reduced-motion condition (`const x = reduce ? {} : { initial, animate }`,
  // or `...(reduce ? {} : { y: 24 })` inside an object) and is spread later. The
  // `initial={reduce ? false : {...}}` form renders `animate` on mount and is not matched.
  it('no value holds motion props conditionally on reduced motion', () => {
    const pattern = /[Rr]educ\w*\s*\?\s*\{\s*\}\s*:\s*\{/g;
    const counts: Record<string, number> = {};
    for (const file of sourceFiles(['app', 'components'], ['.ts', '.tsx'])) {
      const n = [...file.text.replace(/\s+/g, ' ').matchAll(pattern)].length;
      if (n > 0) counts[file.rel] = n;
    }
    expect(counts).toEqual({});
  });

  // The same class in its negated spelling (ruling 86): `...(!reduce ? { whileHover: ... } : {})`.
  // The object may nest one level of braces. `MotionConfig reducedMotion="user"` already
  // switches transform animations off, so the prop is passed unconditionally.
  const NEGATED = /!\w*[Rr]educ\w*\s*\?\s*\{(?:[^{}]|\{[^{}]*\})*\}\s*:\s*\{\s*\}/g;
  const negatedHits = (text: string) => [...text.replace(/\s+/g, ' ').matchAll(NEGATED)].length;

  it('the negated-spread pattern counts both live spellings and neither plain ternary', () => {
    expect(negatedHits('{...(!prefersReduced ? { whileTap: { scale: 0.95 } } : {})}')).toBe(1);
    expect(
      negatedHits('{...(!shouldReduceMotion\n  ? { exit: { opacity: 0, y: 8 } }\n  : {})}'),
    ).toBe(1);
    expect(negatedHits('initial={reduce ? false : { opacity: 0, y: 8 }}')).toBe(0);
    expect(negatedHits('initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}')).toBe(0);
  });

  it('no value holds motion props behind a negated reduced-motion condition', () => {
    const counts: Record<string, number> = {};
    for (const file of sourceFiles(['app', 'components'], ['.ts', '.tsx'])) {
      const n = negatedHits(file.text);
      if (n > 0) counts[file.rel] = n;
    }
    expect(counts).toEqual({});
  });
});
