import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import MLAlgorithmsPage from './page';

describe('MLAlgorithmsPage slider names', () => {
  it('names every SimCLR slider thumb by its visible label', () => {
    render(<MLAlgorithmsPage />);
    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(3);
    for (const slider of sliders) expect(slider).toHaveAccessibleName();
  });

  it('names every ALiBi slider thumb by its visible label', async () => {
    const user = userEvent.setup();
    render(<MLAlgorithmsPage />);
    await user.click(screen.getByRole('tab', { name: 'alibiAttention' }));
    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(2);
    for (const slider of sliders) expect(slider).toHaveAccessibleName();
  });
});
