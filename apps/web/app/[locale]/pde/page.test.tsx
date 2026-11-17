import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/plots/webgpu-heatmap', () => ({ WebGPUHeatmap: () => null }));

import PDESolverPage from './page';

describe('PDESolverPage controls', () => {
  it('names every slider thumb by its visible label', () => {
    render(<PDESolverPage />);
    expect(screen.getByRole('slider', { name: /gridResolution/ })).toBeInTheDocument();
    for (const slider of screen.getAllByRole('slider')) expect(slider).toHaveAccessibleName();
  });

  it('picks the equation type from a single-select group that cannot be emptied', async () => {
    const user = userEvent.setup();
    render(<PDESolverPage />);
    expect(screen.queryByRole('tab')).toBeNull();
    const group = screen.getByRole('radiogroup', { name: 'equationType' });
    expect(group).toBeInTheDocument();
    const heat = screen.getByRole('radio', { name: 'heat' });
    const wave = screen.getByRole('radio', { name: 'wave' });
    expect(heat).toBeChecked();
    await user.click(wave);
    expect(wave).toBeChecked();
    expect(screen.getByText('waveFormula')).toBeInTheDocument();
    await user.click(wave);
    expect(wave).toBeChecked();
    expect(heat).not.toBeChecked();
  });
});

describe('PDESolverPage playback buttons', () => {
  it('names every playback button, including the icon-only reset', () => {
    render(<PDESolverPage />);
    expect(screen.getByRole('button', { name: 'reset' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'play' })).toBeInTheDocument();
    for (const button of screen.getAllByRole('button')) expect(button).toHaveAccessibleName();
  });
});
