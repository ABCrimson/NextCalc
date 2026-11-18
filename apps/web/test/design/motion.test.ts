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

  it('no looping animation class in app/ or components/', () => {
    const pattern =
      /(?<![A-Za-z0-9_-])animate-(?:pulse|gradient|mesh|float|pulse-glow)(?![A-Za-z0-9_-])/g;
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css']).flatMap((file) =>
      [...file.text.matchAll(pattern)].map(
        (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
      ),
    );
    expect(found).toEqual([]);
  });

  // An endless Motion loop is allowed only where it shows a live state (a running
  // step, an active node, a computing indicator); a decorative one is not.
  it('an endless Motion repeat appears only in the state-bound allowlist', () => {
    const STATE_BOUND = [
      'components/algorithms/PageRankGraphRenderer.tsx',
      'components/algorithms/QuantumSimulator.tsx',
      'components/algorithms/TransformerVisualizer.tsx',
      'components/algorithms/ZKPComputeVisualizer.tsx',
      'components/chaos/bifurcation-diagram-renderer.tsx',
    ];
    const found = sourceFiles(['app', 'components'], ['.ts', '.tsx'])
      .filter((file) => /repeat:[ ]*(?:Infinity|Number[.]POSITIVE_INFINITY)/.test(file.text))
      .map((file) => file.rel)
      .sort();
    expect(found).toEqual(STATE_BOUND);
  });
});
