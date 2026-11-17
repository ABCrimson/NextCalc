/**
 * Annotations accessibility: the arrow hit-target and the arrow delete button
 * are keyboard-focusable, so no ancestor of theirs may be aria-hidden (axe rule
 * `aria-hidden-focus`). Only the decorative SVG parts are hidden.
 */

import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { describe, expect, it, vi } from 'vitest';
import { type Annotation, Annotations } from './Annotations';

// The global motion mock has no SVG elements; this one renders any tag.
vi.mock('motion/react', async () => {
  const { createElement } = await import('react');
  const motionOnly = new Set(['variants', 'initial', 'animate', 'exit', 'transition', 'layout']);
  const component =
    (tag: string) =>
    ({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) =>
      createElement(
        tag,
        Object.fromEntries(Object.entries(props).filter(([key]) => !motionOnly.has(key))),
        children,
      );
  const m = new Proxy({}, { get: (_target, tag: string) => component(tag) });
  return {
    m,
    motion: m,
    AnimatePresence: ({ children }: { children?: React.ReactNode }) => children,
  };
});

const arrow: Annotation = { kind: 'arrow', id: 'a1', x1: -1, y1: -1, x2: 1, y2: 1, text: 'peak' };

function renderArrow(selectedId: string | null) {
  return render(
    <Annotations
      annotations={[arrow]}
      viewport={{ xMin: -2, xMax: 2, yMin: -2, yMax: 2 }}
      width={400}
      height={300}
      selectedId={selectedId}
      onSelect={vi.fn()}
      onDelete={vi.fn()}
    />,
  );
}

describe('Annotations arrow layer accessibility', () => {
  it('exposes the focusable arrow and its delete button to assistive tech', async () => {
    const { container } = renderArrow('a1');

    const focusables = container.querySelectorAll<HTMLElement | SVGElement>(
      '[tabindex="0"], button',
    );
    expect(focusables.length).toBeGreaterThanOrEqual(2);
    for (const el of focusables) {
      expect(el.closest('[aria-hidden="true"]')).toBeNull();
    }
    expect(
      screen.getByRole('button', { name: 'arrowAnnotationText:{"text":"peak"}' }),
    ).toBeInTheDocument();

    const results = await axe(container, {
      runOnly: { type: 'rule', values: ['aria-hidden-focus'] },
    });
    expect(results).toHaveNoViolations();
  });

  it('names a text annotation through a message key with locale-formatted coordinates', () => {
    render(
      <Annotations
        annotations={[{ kind: 'text', id: 't1', x: 1.234, y: -2, text: 'max' }]}
        viewport={{ xMin: -2, xMax: 2, yMin: -2, yMax: 2 }}
        width={400}
        height={300}
        selectedId={null}
        onSelect={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('button', {
        name: 'textAnnotation:{"x":"1.23","y":"-2.00","text":"max"}',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Text annotation/ })).toBeNull();
  });

  it('keeps the decorative shaft and duplicate mid-label out of the accessibility tree', () => {
    const { container } = renderArrow(null);
    const label = [...container.querySelectorAll('text')].find((t) => t.textContent === 'peak');
    expect(label?.closest('[aria-hidden="true"]')).not.toBeNull();
    const shaft = container.querySelector('line[marker-end]');
    expect(shaft?.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});
