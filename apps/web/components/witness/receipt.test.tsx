import { type CheckOutcome, type Receipt, verifyRoots } from '@nextcalc/math-engine/verify';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ru from '@/messages/ru.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { ReceiptView } from './receipt';

vi.unmock('next-intl');

const OPTS = { now: () => 0 } as const;
const GLYPH_CHARS = [0x25c6, 0x2713, 0x25cc, 0x2715, 0x220e, 0x26a0].map((cp) =>
  String.fromCodePoint(cp),
);
const GLYPH_OF = { pass: 'check', fail: 'cross', skipped: 'dotted-ring' } as const;
const FOCUS = [
  'focus-visible:outline-2',
  'focus-visible:outline-offset-2',
  'focus-visible:outline-ring',
];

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
  // A zero budget skips every check that reads the clock: the receipt is unverified (P4).
  const unverified = verifyRoots(
    'x^3 - 3x^2 + 2x = 0',
    'x',
    {
      kind: 'set',
      roots: [{ value: 0 }, { value: 1 }, { value: 2 }],
      complete: true,
    },
    { ...OPTS, budgetMs: 0 },
  );

  it('opens a refuted receipt by default and shows the witness values', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    expect(container.querySelector('details')?.open).toBe(true);
    expect(screen.getByText('At x = -1 the two sides differ by -6')).toBeInTheDocument();
    expect(screen.getByText('At x = -1: expected 0, got -6')).toBeInTheDocument();
  });

  it('names the verdict and the localized claim in the summary, claim struck when refuted (P7)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    const summary = container.querySelector('summary');
    expect(summary?.textContent).toBe('Refuted: every real x Hide receipt');
    expect(summary?.querySelector('s')?.textContent).toBe('every real x');
  });

  it('does not strike the claim of a proved receipt', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={proved} />);
    const summary = container.querySelector('summary');
    expect(summary?.querySelector('s')).toBeNull();
    expect(summary?.textContent).toBe(
      'Proved: x = -1.4142135623730951, 1.4142135623730951 (all real solutions) Show receipt',
    );
  });

  it('keeps the words of the summary apart in its accessible name (M4)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    const summary = container.querySelector('summary');
    // jsdom's name computation spaces inline elements itself, so the exact text is pinned above (textContent).
    expect(summary).toHaveAccessibleName(/^Refuted ?: every real x Hide receipt$/);
    expect(summary?.textContent).toContain('x Hide');
  });

  it('renders no English claim word in ru', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />, {
      locale: 'ru',
      messages: ru,
    });
    const summary = container.querySelector('summary');
    expect(summary?.textContent).toContain('любое действительное x');
    expect(summary?.textContent).not.toMatch(/every|real/);
  });

  it('strikes the rejected engine output through, inside the receipt only', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} rejectedOutput="x ∈ ℝ" />);
    const struck = container.querySelector('details > p s');
    expect(struck?.textContent).toBe('x ∈ ℝ');
    // KaTeX bases are inline-blocks, so text-decoration cannot reach them: the strike class draws a
    // 1.5 px line on every base box in the colour of a failed line (ruling 45 b).
    for (const cls of [
      'text-refuted',
      '[&_.katex-base]:after:absolute',
      '[&_.katex-base]:after:top-1/2',
      '[&_.katex-base]:after:h-[1.5px]',
      '[&_.katex-base]:after:bg-current',
    ])
      expect(struck).toHaveClass(cls);
    expect(screen.getByText(/Rejected engine output/)).toBeInTheDocument();
  });

  it('keeps a proved receipt closed and marks every line with an SVG glyph, never a glyph character', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={proved} />);
    expect(container.querySelector('details')?.open).toBe(false);
    const items = container.querySelectorAll('li[data-check]');
    expect(items.length).toBe(proved.checks.length);
    for (const li of items) expect(li.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    for (const ch of GLYPH_CHARS) expect((container.textContent ?? '').includes(ch)).toBe(false);
  });

  it('shows the seed as a code identifier after a localized label (ruling 93)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={proved} />);
    const code = container.querySelector('code');
    expect(code?.textContent).toBe(proved.seed);
    expect(code?.getAttribute('translate')).toBe('no');
    expect(code?.parentElement?.textContent).toBe(`Seed: ${proved.seed}`);
  });

  it('uses the cross for a failed line, the tick for a passed one, the ring for a skipped one', () => {
    for (const receipt of [refuted, proved, unverified]) {
      const { container, unmount } = renderWithIntl(<ReceiptView receipt={receipt} />);
      for (const check of receipt.checks) {
        const li = container.querySelector(`li[data-check="${check.checkId}"]`);
        expect(li?.querySelector('svg')?.getAttribute('data-glyph')).toBe(GLYPH_OF[check.status]);
      }
      unmount();
    }
    expect(refuted.checks.some((c) => c.status === 'fail')).toBe(true);
    expect(unverified.checks.length).toBeGreaterThan(0);
    expect(unverified.checks.every((c) => c.status === 'skipped')).toBe(true);
  });

  it('shows each line title and sentence with the catalogue separator', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    const li = container.querySelector('li[data-check="roots.identicallyZero"]');
    expect(li?.textContent).toContain('Exact identity: At x = -1 the two sides differ by -6');
  });

  it('renders every assumption', () => {
    expect(proved.assumptions.length).toBeGreaterThan(0);
    const { container } = renderWithIntl(<ReceiptView receipt={proved} defaultOpen />);
    const items = container.querySelectorAll('ul:not(:has(li[data-check])) > li');
    expect(items.length).toBe(proved.assumptions.length);
    for (const li of items) expect((li.textContent ?? '').trim()).not.toBe('');
  });

  it('honours defaultOpen in both directions', () => {
    const closed = renderWithIntl(<ReceiptView receipt={refuted} defaultOpen={false} />);
    expect(closed.container.querySelector('details')?.open).toBe(false);
    closed.unmount();
    const open = renderWithIntl(<ReceiptView receipt={proved} defaultOpen />);
    expect(open.container.querySelector('details')?.open).toBe(true);
  });

  it('renders a point witness as a button that calls onWitness, and as text without it', () => {
    const onWitness = vi.fn();
    const withHandler = renderWithIntl(<ReceiptView receipt={refuted} onWitness={onWitness} />);
    const button = screen.getByRole('button', { name: 'At x = -1: expected 0, got -6' });
    for (const cls of FOCUS) expect(button.className).toContain(cls);
    fireEvent.click(button);
    expect(onWitness).toHaveBeenCalledWith({ x: -1 });
    withHandler.unmount();
    renderWithIntl(<ReceiptView receipt={refuted} />);
    expect(screen.queryByRole('button', { name: /expected 0/ })).toBeNull();
  });

  it('gives the summary a visible focus ring (4.5)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    for (const cls of FOCUS) expect(container.querySelector('summary')?.className).toContain(cls);
  });
  it('lets an unbreakable witness wrap inside its line instead of widening the page (I2)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} />);
    const body = container.querySelector('li[data-check] > div');
    expect(body?.className).toContain('min-w-0');
    expect(body?.className).toContain('wrap-anywhere');
  });

  const GLYPH_TOKEN: Readonly<Record<string, string>> = {
    check: 'text-proved',
    cross: 'text-refuted',
    'dotted-ring': 'text-ink-muted',
  };
  const RAW_COLOUR =
    /(?:text|bg|border|ring|fill|stroke)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-[0-9]{2,3}|#[0-9a-fA-F]{3,8}|rgba?[(]/;
  const skipped: Receipt = {
    ...proved,
    verdict: 'unverified',
    checks: proved.checks.map(
      (check): CheckOutcome => ({
        checkId: check.checkId,
        obligations: check.obligations,
        strength: check.strength,
        params: check.params,
        status: 'skipped',
        reason: 'budget',
      }),
    ),
  };

  it.each([
    ['pass', proved, 'check'],
    ['fail', refuted, 'cross'],
    ['skipped', skipped, 'dotted-ring'],
  ] as const)(
    'paints %s line glyphs in their verdict token only (ruling 19)',
    (_status, receipt, glyph) => {
      const { container } = renderWithIntl(<ReceiptView receipt={receipt} />);
      const glyphs = [...container.querySelectorAll('li[data-check] svg[data-glyph]')];
      expect(glyphs.some((svg) => svg.getAttribute('data-glyph') === glyph)).toBe(true);
      for (const svg of glyphs) {
        const token = GLYPH_TOKEN[svg.getAttribute('data-glyph') ?? ''] ?? 'unmapped glyph';
        expect(svg.getAttribute('class') ?? '').toContain(token);
      }
      expect(container.innerHTML).not.toMatch(RAW_COLOUR);
    },
  );

  it('strikes the rejected output in the refuted token, not a palette red (ruling 19)', () => {
    const { container } = renderWithIntl(<ReceiptView receipt={refuted} rejectedOutput="x ∈ ℝ" />);
    expect(container.querySelector('details > p s')).toHaveClass('text-refuted');
    expect(container.innerHTML).not.toMatch(RAW_COLOUR);
  });
});
