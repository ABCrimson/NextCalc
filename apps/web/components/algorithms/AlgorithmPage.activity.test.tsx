/**
 * AlgorithmPage under Activity: a share status the page kept while hidden is
 * cleared, so 'Link copied' does not come back when the page is shown again.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AlgorithmPage } from './AlgorithmPage';

// As the module's own test file does: the shared motion mock has no `header` element; a Proxy supplies every tag.
vi.mock('motion/react', async () => {
  const { createElement } = await import('react');
  const tag = (name: string) => {
    // biome-ignore lint/suspicious/noExplicitAny: test double for motion components
    const C = ({ children, ...props }: any) => {
      const { initial, animate, whileInView, viewport, transition, ...rest } = props;
      return createElement(name, rest, children);
    };
    return C;
  };
  const m = new Proxy({}, { get: (_t, name: string) => tag(name) });
  return { m, motion: m, useReducedMotion: () => true };
});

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
