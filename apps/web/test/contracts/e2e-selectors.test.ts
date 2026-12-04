import { describe, expect, it } from 'vitest';
import { lineOf, sourceFiles } from '../design/scan';

/**
 * Class A1 of the Cache Components migration (spec 6.6, ruling 183). With
 * Cache Components on, a client navigation keeps the previous route mounted
 * inside a hidden <Activity>, so a bare count of a CSS or test-id selector in a
 * browser test also counts the hidden route's elements. Browser tests count
 * visible elements (`page.locator(S).visible()`), and the allowlist names each
 * file that keeps a bare count, with the number it keeps and why.
 */

/** An e2e file that may keep bare counts, with the exact number it keeps. */
interface AllowEntry {
  /** Web-root-relative POSIX path, exactly as SourceFile.rel prints it. */
  readonly file: string;
  /** The number of bare counts the file keeps; any other number fails. */
  readonly hits: number;
  /** Why the counts stay bare: one sentence, never empty. */
  readonly reason: string;
}

/**
 * A bare count: `expect(page.locator(...))` or `expect(page.getByTestId(...))`
 * whose locator call is closed directly by the parenthesis of `expect`, then
 * `.toHaveCount(`. Character classes stand in for escapes, as in the review
 * command of the plan's Task 9 (git grep -nE over apps/web/e2e).
 */
const BARE_COUNT = /expect[(]page[.](locator|getByTestId)[(][^)]*[)][)][.]toHaveCount[(]/g;

const ALLOW: readonly AllowEntry[] = [
  {
    file: 'e2e/offline.spec.ts',
    hits: 1,
    reason:
      'The one <main> belongs to the frame, outside the Activity boundary; the count guards that.',
  },
  {
    file: 'e2e/practice.spec.ts',
    hits: 1,
    reason:
      'An <annotation> has no box, so a visible-only count reads 0; no navigation precedes it.',
  },
  {
    file: 'e2e/smoke.spec.ts',
    hits: 1,
    reason:
      'Every case starts with page.goto and makes no client navigation, so no hidden route exists.',
  },
];

/** The offsets of the bare counts in a source text. */
function bareCounts(text: string): number[] {
  return [...text.matchAll(BARE_COUNT)].map((match) => match.index);
}

describe('e2e selectors count visible elements (class A1)', () => {
  it('finds a bare count and passes the visible form and a role locator', () => {
    const bareLocator = "await expect(page.locator('[data-density]')).toHaveCount(0);";
    const bareTestId = "await expect(page.getByTestId('locale-error-boundary')).toHaveCount(0);";
    const visible = "await expect(page.locator('[data-density]').visible()).toHaveCount(0);";
    const role = "await expect(page.getByRole('dialog')).toHaveCount(0);";
    expect(bareCounts(bareLocator)).toHaveLength(1);
    expect(bareCounts(bareTestId)).toHaveLength(1);
    expect(bareCounts(visible)).toHaveLength(0);
    expect(bareCounts(role)).toHaveLength(0);
  });

  it('keeps no bare count in apps/web/e2e outside the allowlist', () => {
    const allowed = new Set(ALLOW.map((entry) => entry.file));
    const problems: string[] = [];
    const counted = new Map<string, number>();
    for (const { rel, text } of sourceFiles(['e2e'], ['.ts'])) {
      const hits = bareCounts(text);
      if (hits.length === 0) continue;
      counted.set(rel, hits.length);
      if (!allowed.has(rel)) {
        for (const index of hits) problems.push(`${rel}:${lineOf(text, index)}`);
      }
    }
    for (const { file, hits, reason } of ALLOW) {
      expect(reason.length, file).toBeGreaterThan(0);
      const found = counted.get(file) ?? 0;
      if (found !== hits) {
        problems.push(`${file}: ${found} bare counts, the allowlist says ${hits}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
