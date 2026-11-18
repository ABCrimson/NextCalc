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
});
