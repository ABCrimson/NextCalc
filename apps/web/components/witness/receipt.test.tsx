import { verifyRoots } from '@nextcalc/math-engine/verify';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { ReceiptView } from './receipt';

vi.unmock('next-intl');

const OPTS = { now: () => 0 } as const;
const GLYPH_CHARS = [0x25c6, 0x2713, 0x25cc, 0x2715, 0x220e, 0x26a0].map((cp) =>
  String.fromCodePoint(cp),
);

describe('ReceiptView (4.2, 4.5, P7)', () => {
  const refuted = verifyRoots('x^3 - 3x^2 + 2x = 0', 'x', { kind: 'allReals' }, OPTS);
  const proved = verifyRoots(
    'x^2 = 2',
    'x',
    {
      kind: 'set',
      roots: [{ value: -Math.SQRT2 }, { value: Math.SQRT2 }],
      complete: true,
    },
    OPTS,
  );

  it('opens a refuted receipt by default and shows the witness values', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    expect(container.querySelector('details')?.open).toBe(true);
    expect(screen.getByText('At x = -1 the two sides differ by -6')).toBeInTheDocument();
    expect(screen.getByText('At x = -1: expected 0, got -6')).toBeInTheDocument();
  });

  it('names the verdict and the claim in the summary', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    const summary = container.querySelector('summary');
    expect(summary?.textContent).toContain('Refuted');
    expect(summary?.textContent).toContain('every real x');
  });

  it('strikes the rejected engine output through, inside the receipt only', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} rejectedOutput="x ∈ ℝ" />);
    const struck = container.querySelector('details s');
    expect(struck?.textContent).toBe('x ∈ ℝ');
    expect(screen.getByText(/Rejected engine output/)).toBeInTheDocument();
  });

  it('keeps a proved receipt closed and marks every line with an SVG glyph, never a glyph character', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={proved} />);
    expect(container.querySelector('details')?.open).toBe(false);
    const items = container.querySelectorAll('li[data-check]');
    expect(items.length).toBe(proved.checks.length);
    for (const li of items) expect(li.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    for (const ch of GLYPH_CHARS) expect((container.textContent ?? '').includes(ch)).toBe(false);
    expect(screen.getByText(`Seed: ${proved.seed}`)).toBeInTheDocument();
  });
});
