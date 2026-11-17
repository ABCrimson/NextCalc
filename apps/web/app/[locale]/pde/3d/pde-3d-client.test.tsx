import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/dynamic', () => ({ default: () => () => null }));

import { PDE3DClient } from './pde-3d-client';

describe('PDE3DClient controls', () => {
  it('names every slider thumb by its visible label', async () => {
    const user = userEvent.setup();
    render(<PDE3DClient />);
    expect(screen.getByRole('slider', { name: /3d\.gridSizeLabel/ })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: /3d\.diffusivityLabel/ })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: /3d\.isovalueLabel/ })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '3d.modeSlices' }));
    expect(screen.getAllByRole('slider', { name: /3d\.sliceLabel/ })).toHaveLength(3);
    await user.click(screen.getByRole('radio', { name: 'wave' }));
    expect(screen.getByRole('slider', { name: /3d\.waveSpeedLabel/ })).toBeInTheDocument();
    for (const slider of screen.getAllByRole('slider')) expect(slider).toHaveAccessibleName();
  });

  it('names the initial-condition and colormap pickers by their labels', () => {
    render(<PDE3DClient />);
    expect(screen.getByRole('combobox', { name: 'initialCondition' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '3d.colormap' })).toBeInTheDocument();
  });

  it('picks equation and render mode from single-select groups that cannot be emptied', async () => {
    const user = userEvent.setup();
    render(<PDE3DClient />);
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByRole('radiogroup', { name: '3d.equation' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: '3d.visualization' })).toBeInTheDocument();
    const iso = screen.getByRole('radio', { name: '3d.modeIso' });
    expect(iso).toBeChecked();
    await user.click(iso);
    expect(iso).toBeChecked();
    const wave = screen.getByRole('radio', { name: 'wave' });
    await user.click(wave);
    await user.click(wave);
    expect(wave).toBeChecked();
    expect(screen.getByRole('radio', { name: 'heat' })).not.toBeChecked();
  });
});
