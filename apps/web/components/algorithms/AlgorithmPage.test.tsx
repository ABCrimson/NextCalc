/**
 * AlgorithmPage: one main landmark is left to the layout, and the share
 * clipboard fallback reports success or failure through a live region.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AlgorithmPage } from './AlgorithmPage';

// The shared motion mock has no `header` element; a Proxy supplies every tag.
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

function renderPage() {
  return render(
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
    </AlgorithmPage>,
  );
}

function setShare(share: unknown, writeText: unknown) {
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

describe('AlgorithmPage', () => {
  afterEach(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });

  it('renders no main landmark of its own', () => {
    const { container } = renderPage();
    expect(container.querySelector('main')).toBeNull();
  });

  it('announces success when the clipboard fallback copies the link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setShare(undefined, writeText);
    renderPage();
    expect(screen.getByRole('status').className).not.toMatch(/empty:hidden/);
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('page.linkCopied'));
    expect(writeText).toHaveBeenCalledWith(window.location.href);
  });

  it('survives a rejected clipboard write and announces the failure', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    setShare(undefined, writeText);
    renderPage();
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('page.linkCopyFailed'));
  });
});
