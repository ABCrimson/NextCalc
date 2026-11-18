import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
  useFormatter: () => ({ number: (value: number) => String(value) }),
}));
vi.mock('motion/react', () => {
  const passthrough = ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  );
  return {
    AnimatePresence: ({ children }: { children?: ReactNode }) => <>{children}</>,
    m: {
      div: passthrough,
      header: passthrough,
      section: passthrough,
      button: ({
        children,
        onClick,
        className,
        'aria-pressed': pressed,
      }: {
        children?: ReactNode;
        onClick?: () => void;
        className?: string;
        'aria-pressed'?: boolean;
      }) => (
        <button type="button" onClick={onClick} className={className} aria-pressed={pressed}>
          {children}
        </button>
      ),
    },
  };
});

import GameTheoryPage from './page';

function cornerPayoffInput(): HTMLInputElement {
  const input = screen.getByRole('textbox', {
    name: 'payoffInputAria:{"player":1,"row":2,"col":2}',
  });
  if (!(input instanceof HTMLInputElement)) throw new Error('payoff input missing');
  return input;
}

function firstPayoffInput(): HTMLInputElement {
  const [input] = screen.getAllByRole('textbox');
  if (!(input instanceof HTMLInputElement)) throw new Error('payoff input missing');
  return input;
}

describe('GameTheoryPage payoff inputs', () => {
  it('keeps a partial entry such as "-" instead of resetting it to 0', async () => {
    const user = userEvent.setup();
    render(<GameTheoryPage />);
    const input = firstPayoffInput();
    expect(input.value).toBe('3');
    await user.clear(input);
    await user.type(input, '-');
    expect(input.value).toBe('-');
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('commits a finite number once the entry is complete', async () => {
    const user = userEvent.setup();
    render(<GameTheoryPage />);
    const input = cornerPayoffInput();
    await user.clear(input);
    await user.type(input, '-3');
    expect(input.value).toBe('-3');
    expect(input).not.toHaveAttribute('aria-invalid');
    await user.click(screen.getByRole('button', { name: 'findNashEquilibrium' }));
    // Matrix [[3,3],[0,5]],[[5,0],[-3,1]]: the unique pure NE is (C,D) with payoffs 0/5.
    expect(screen.getAllByText('5').length).toBeGreaterThan(0);
    expect(screen.queryByText('equilibrium:{"index":2}')).toBeNull();
  });

  it('does not commit an incomplete exponent and keeps the last valid payoff', async () => {
    const user = userEvent.setup();
    render(<GameTheoryPage />);
    const input = cornerPayoffInput();
    await user.clear(input);
    await user.type(input, '1e');
    expect(input.value).toBe('1e');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await user.click(screen.getByRole('button', { name: 'findNashEquilibrium' }));
    // The PD equilibrium (D,D) stays, with payoffs 1/1.
    expect(screen.queryByText('5')).toBeNull();
  });

  it('routes the visible labels through the translator', () => {
    render(<GameTheoryPage />);
    expect(screen.getAllByText('presetInfo.prisoners-dilemma.label').length).toBeGreaterThan(0);
    expect(screen.getByText('presetInfo.hawk-dove.description')).toBeInTheDocument();
    expect(document.querySelectorAll('main')).toHaveLength(0);
  });
});

describe('GameTheoryPage player captions', () => {
  // Ruling 60: the P2 captions sit on the card's paper; the player hue at 80 %
  // measured 2.75:1 there, so they take ink-muted.
  it('writes every P2 caption in ink-muted, not in the translucent player hue', () => {
    render(<GameTheoryPage />);
    const captions = screen.getAllByText('player2Short');
    expect(captions.length).toBeGreaterThanOrEqual(2);
    for (const caption of captions) {
      expect(caption).toHaveClass('text-muted-foreground');
      expect(caption.className).not.toMatch(/oklch/);
    }
  });
});

describe('GameTheoryPage equilibrium cell', () => {
  // Ruling 65: the P2 caption is ink-muted (4.5:1 on a flat surface); a gradient
  // fill leaves it at 4.11:1 under its darkest corner, so the cell takes the flat
  // muted surface, on which ink-muted is pinned (contrast.test.ts, 'ink-muted on
  // muted surface (ink 6 %)').
  it('fills the equilibrium cell with bg-muted and no gradient', () => {
    const source = readFileSync(resolve(import.meta.dirname, 'page.tsx'), 'utf8');
    const branch = source.match(/isNashEquilibrium\s*\?\s*'([^']*)'/);
    expect(branch).not.toBeNull();
    const classes = (branch?.[1] ?? '').split(' ');
    expect(classes).toContain('bg-muted');
    expect(classes.some((token) => token.startsWith('bg-linear-to'))).toBe(false);
  });
});

describe('GameTheoryPage matrix size', () => {
  it('picks the size from a single-select group that cannot be emptied', async () => {
    const user = userEvent.setup();
    render(<GameTheoryPage />);
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByRole('radiogroup', { name: 'matrixSize' })).toBeInTheDocument();
    const three = screen.getByRole('radio', { name: 'threeByThree' });
    expect(screen.getByRole('radio', { name: 'twoByTwo' })).toBeChecked();
    await user.click(three);
    expect(three).toBeChecked();
    await user.click(three);
    expect(three).toBeChecked();
    expect(screen.getByRole('radio', { name: 'twoByTwo' })).not.toBeChecked();
  });
});
