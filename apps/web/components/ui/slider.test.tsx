/**
 * Slider accessibility: every thumb (role=slider) carries the accessible name, and a range
 * slider renders one thumb per value.
 */

import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { describe, expect, it } from 'vitest';
import { Slider } from './slider';

describe('Slider', () => {
  it('names the thumb from aria-label', () => {
    render(<Slider aria-label="Speed" defaultValue={[5]} min={0} max={10} />);
    expect(screen.getByRole('slider', { name: 'Speed' })).toBeInTheDocument();
  });

  it('names the thumb from aria-labelledby', () => {
    render(
      <>
        <span id="l">Rate</span>
        <Slider aria-labelledby="l" defaultValue={[5]} min={0} max={10} />
      </>,
    );
    expect(screen.getByRole('slider', { name: 'Rate' })).toBeInTheDocument();
  });

  it('renders one named thumb per value for a range slider', () => {
    render(<Slider aria-label="Range" defaultValue={[2, 8]} min={0} max={10} />);
    expect(screen.getAllByRole('slider')).toHaveLength(2);
    expect(screen.getByRole('slider', { name: 'Range (minimum)' })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Range (maximum)' })).toBeInTheDocument();
  });

  it('renders one thumb per controlled value', () => {
    render(<Slider aria-label="Band" value={[1, 5, 9]} min={0} max={10} />);
    expect(screen.getAllByRole('slider')).toHaveLength(3);
  });

  it('reports no aria-input-field-name violation', async () => {
    const { container } = render(<Slider aria-label="Speed" defaultValue={[5]} />);
    const results = await axe(container, {
      runOnly: { type: 'rule', values: ['aria-input-field-name'] },
    });
    expect(results).toHaveNoViolations();
  });
});
