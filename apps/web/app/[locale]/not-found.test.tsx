import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import NotFound from './not-found';

describe('localized not-found page', () => {
  it('has no button nested inside a link', () => {
    const { container } = render(<NotFound />);
    expect(container.querySelectorAll('a button')).toHaveLength(0);
  });

  it('has no two links to the same destination', () => {
    render(<NotFound />);
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});
