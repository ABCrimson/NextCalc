import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/fourier/time-domain-renderer', () => ({
  TimeDomainRenderer: ({ signal }: { signal: number[] }) => (
    <output data-testid="time-signal">{signal.map((v) => v.toFixed(6)).join(',')}</output>
  ),
}));
vi.mock('@/components/fourier/frequency-spectrum-renderer', () => ({
  FrequencySpectrumRenderer: ({
    frequencies,
    magnitudes,
    showPhase,
  }: {
    frequencies: number[];
    magnitudes: number[];
    showPhase?: boolean;
  }) =>
    showPhase ? null : (
      <output data-testid="spectrum">
        {JSON.stringify({ n: frequencies.length, f1: frequencies[1], m: magnitudes })}
      </output>
    ),
}));

import FourierAnalysisPage from './page';
import { generateSignal } from './spectrum';

const DEFAULT_PARAMS = {
  sampleSize: 128,
  sampleRate: 44100,
  frequency1: 440,
  frequency2: 880,
  amplitude1: 1,
  amplitude2: 0.5,
};

const encode = (signal: number[]) => signal.map((v) => v.toFixed(6)).join(',');

describe('FourierAnalysisPage', () => {
  it('starts with the dual sine', () => {
    render(<FourierAnalysisPage />);
    expect(screen.getByTestId('time-signal').textContent).toBe(
      encode(generateSignal('sine', DEFAULT_PARAMS)),
    );
  });

  it('keeps a chosen preset when the algorithm switches', async () => {
    const user = userEvent.setup();
    render(<FourierAnalysisPage />);

    await user.click(screen.getByRole('button', { name: 'square' }));
    const square = encode(generateSignal('square', DEFAULT_PARAMS));
    expect(screen.getByTestId('time-signal').textContent).toBe(square);

    await user.click(screen.getByRole('tab', { name: 'dftNaive' }));
    expect(screen.getByRole('tab', { name: 'dftNaive' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('time-signal').textContent).toBe(square);
  });

  it('keeps a custom signal and analyses it as typed', () => {
    render(<FourierAnalysisPage />);
    const input = screen.getByLabelText('customSignal');
    fireEvent.change(input, { target: { value: '1, 0, -1, 0, 1, 0, -1, 0, 1, 0' } });
    fireEvent.blur(input);

    expect(screen.getByTestId('time-signal').textContent).toBe(
      encode([1, 0, -1, 0, 1, 0, -1, 0, 1, 0]),
    );
    // 10 samples pad to 16 for the FFT: 8 bins spaced 44100 / 16 Hz apart.
    const spectrum = JSON.parse(screen.getByTestId('spectrum').textContent ?? '{}');
    expect(spectrum.n).toBe(8);
    expect(spectrum.f1).toBeCloseTo(44100 / 16, 9);
  });

  it('hydrates without a server/client text mismatch', async () => {
    const html = renderToString(<FourierAnalysisPage />);
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.appendChild(container);
    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, <FourierAnalysisPage />, {
        onRecoverableError: (error) => errors.push(error),
      });
    });
    expect(errors).toEqual([]);
    container.remove();
  });
});
