/**
 * AlgorithmPage under Activity: a share status the page kept while hidden is
 * cleared, so 'Link copied' does not come back when the page is shown again.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AlgorithmPage } from './AlgorithmPage';

vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);

function page(mode: 'visible' | 'hidden') {
  return (
    <Activity mode={mode}>
      <AlgorithmPage
        title="Dijkstra"
        icon={<span />}
        category="graph-theory"
        difficulty="intermediate"
        timeComplexity="O(E log V)"
        spaceComplexity="O(V)"
        breadcrumbs={[{ label: 'Dijkstra' }]}
        description="Shortest paths"
        applications={['Routing']}
      >
        <div>visualizer</div>
      </AlgorithmPage>
    </Activity>
  );
}

function setShare(share: unknown, writeText: unknown) {
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

describe('AlgorithmPage under Activity', () => {
  afterEach(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });

  it('clears the share status on hide, so it does not reappear on show', async () => {
    setShare(undefined, vi.fn().mockResolvedValue(undefined));
    const { rerender } = render(page('visible'));
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('page.linkCopied'));

    act(() => {
      rerender(page('hidden'));
    });
    act(() => {
      rerender(page('visible'));
    });

    expect(screen.getByRole('status').textContent).toBe('');
  });
});
