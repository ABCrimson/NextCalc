import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { VerdictSeal } from './verdict-seal';

vi.unmock('next-intl');

const GLYPH_CHARS = [0x25c6, 0x2713, 0x25cc, 0x2715, 0x220e, 0x26a0].map((cp) =>
  String.fromCodePoint(cp),
);

describe('VerdictSeal (4.2, P4, P12)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['proved', 'Proved', 'diamond'],
    ['checked', 'Checked', 'check'],
    ['unverified', 'Not checked', 'dotted-ring'],
    ['refuted', 'Refuted', 'cross'],
  ] as const)('renders %s as an SVG glyph and the word', (verdict, word, glyph) => {
    const { container } = renderWithIntl(<VerdictSeal verdict={verdict} />);
    expect(screen.getByRole('status')).toHaveAccessibleName(word);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('data-glyph')).toBe(glyph);
    const text = container.textContent ?? '';
    expect(text).toContain(word);
    for (const ch of GLYPH_CHARS) expect(text.includes(ch)).toBe(false);
  });

  it('appends the summary after a middle dot', () => {
    renderWithIntl(<VerdictSeal verdict="checked" summary="24 points" />);
    expect(screen.getByRole('status')).toHaveAccessibleName('Checked · 24 points');
  });

  it('shows nothing while pending for 150 ms, then a static dotted ring', () => {
    vi.useFakeTimers();
    const { container } = renderWithIntl(<VerdictSeal verdict="pending" />);
    expect(container.querySelector('svg')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(container.querySelector('svg')?.getAttribute('data-glyph')).toBe('dotted-ring');
    expect(container.querySelector('[class*="animate-"]')).toBeNull();
  });

  const TOKEN_CLASS: Readonly<Record<'proved' | 'checked' | 'unverified' | 'refuted', string>> = {
    proved: 'text-proved',
    checked: 'text-checked',
    unverified: 'text-unverified',
    refuted: 'text-refuted',
  };
  const RAW_COLOUR =
    /(?:text|bg|border|ring|fill|stroke)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-[0-9]{2,3}|#[0-9a-fA-F]{3,8}|rgba?[(]/;

  for (const verdict of ['proved', 'checked', 'unverified', 'refuted'] as const) {
    it(`paints the ${verdict} seal in its verdict token only`, () => {
      const { container } = renderWithIntl(<VerdictSeal verdict={verdict} />);
      const html = container.innerHTML;
      expect(html).toContain(TOKEN_CLASS[verdict]);
      expect(html).not.toMatch(RAW_COLOUR);
    });
  }

  it('paints the pending ring in muted ink, not a verdict colour', () => {
    vi.useFakeTimers();
    const { container } = renderWithIntl(<VerdictSeal verdict="pending" />);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(container.querySelector('svg')?.getAttribute('data-glyph')).toBe('dotted-ring');
    expect(container.innerHTML).toContain('text-ink-muted');
    expect(container.innerHTML).not.toMatch(/(?:proved|checked|unverified|refuted)(?![A-Za-z])/);
    expect(container.innerHTML).not.toMatch(RAW_COLOUR);
  });
});

describe('VerdictSeal fix round 1', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['proved', 'text-proved'],
    ['checked', 'text-checked'],
    ['unverified', 'text-unverified'],
    ['refuted', 'text-refuted'],
  ] as const)('tones %s', (verdict, tone) => {
    renderWithIntl(<VerdictSeal verdict={verdict} />);
    expect(screen.getByRole('status').className).toContain(tone);
  });

  it('shows the pending word beside the ring and names the status with it (ruling 94)', () => {
    vi.useFakeTimers();
    renderWithIntl(<VerdictSeal verdict="pending" />);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    const status = screen.getByRole('status');
    expect(status).toHaveAccessibleName('Checking');
    expect(status.textContent).toBe('Checking');
    expect(status.getAttribute('aria-busy')).toBe('true');
  });

  it('shows nothing again for 150 ms on a second pending (M1)', () => {
    vi.useFakeTimers();
    const { container, rerender } = renderWithIntl(<VerdictSeal verdict="pending" />);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(container.querySelector('svg')).not.toBeNull();
    rerender(<VerdictSeal verdict="proved" />);
    rerender(<VerdictSeal verdict="pending" />);
    expect(container.querySelector('svg')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(149);
    });
    expect(container.querySelector('svg')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('keeps the word and the summary apart in the text (M4)', () => {
    const { container } = renderWithIntl(<VerdictSeal verdict="checked" summary="24 points" />);
    expect(container.textContent).toBe('Checked · 24 points');
  });
});
