import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: ({ expression }: { expression: string }) => (
    <span data-testid="math">{expression}</span>
  ),
  DisplayMath: ({ expression }: { expression: string }) => (
    <span data-testid="math">{expression}</span>
  ),
}));

import NumberTheoryPage from './page';

function check(value: string) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: /^check/i }));
}

describe('PrimeChecker (math-engine BigInt primality and factorization)', () => {
  it('factors 999999929 * 999999937 into both primes within 2 s', async () => {
    render(<NumberTheoryPage />);
    const started = performance.now();
    check('999999866000004473');
    expect(await screen.findByText('COMPOSITE')).toBeTruthy();
    const math = screen.getAllByTestId('math').map((el) => el.textContent ?? '');
    expect(math.some((text) => text.includes('999999929') && text.includes('999999937'))).toBe(
      true,
    );
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('reports 1000000007 as prime without a factorization', async () => {
    render(<NumberTheoryPage />);
    check('1000000007');
    expect(await screen.findByText('PRIME')).toBeTruthy();
    expect(
      screen.getByText(/witnesses \{2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41\}/),
    ).toBeTruthy();
    expect(screen.queryByText('Prime factorization:')).toBeNull();
  });
});
