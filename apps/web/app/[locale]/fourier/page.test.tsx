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

const DARK_ONLY = /from-\w+-950|text-\w+-(100|200|300)\b|oklch\(/;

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

    await user.click(screen.getByRole('radio', { name: 'dftNaive' }));
    expect(screen.getByRole('radio', { name: 'dftNaive' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('time-signal').textContent).toBe(square);
  });

  it('offers the algorithm as a labelled radio group whose radios control nothing', () => {
    render(<FourierAnalysisPage />);
    const group = screen.getByRole('radiogroup', { name: 'algorithm' });
    const fft = screen.getByRole('radio', { name: 'fftFast' });
    const dft = screen.getByRole('radio', { name: 'dftNaive' });
    expect(group).toContainElement(fft);
    expect(group).toContainElement(dft);
    expect(fft).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('tab', { name: 'fftFast' })).toBeNull();
    for (const radio of [fft, dft]) expect(radio).not.toHaveAttribute('aria-controls');
  });

  it('keeps a custom signal and analyses it as typed', () => {
    render(<FourierAnalysisPage />);
    const input = screen.getByLabelText('customSignal');
    fireEvent.change(input, { target: { value: '1, 0, -1, 0, 1, 0, -1, 0, 1, 0' } });
    fireEvent.blur(input);

    expect(screen.getByTestId('time-signal').textContent).toBe(
      encode([1, 0, -1, 0, 1, 0, -1, 0, 1, 0]),
    );
    // The FFT runs on the 10 samples as given (no zero-padding): floor(10 / 2) = 5
    // single-sided bins spaced 44100 / 10 Hz apart.
    const spectrum = JSON.parse(screen.getByTestId('spectrum').textContent ?? '{}');
    expect(spectrum.n).toBe(5);
    expect(spectrum.f1).toBeCloseTo(44100 / 10, 9);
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

  it('renders the about cards with theme tokens, not dark-only hues', () => {
    render(<FourierAnalysisPage />);
    const section = screen
      .getByRole('heading', { level: 2, name: 'aboutTitle' })
      .closest('section');
    expect(section).not.toBeNull();
    const nodes = [...(section?.querySelectorAll('[class]') ?? [])];
    expect(nodes.filter((el) => DARK_ONLY.test(el.getAttribute('class') ?? ''))).toEqual([]);
    const cards = nodes.filter((el) => el.querySelector(':scope > h3'));
    expect(cards).toHaveLength(4);
    for (const card of cards) expect(card.className).toContain('bg-card');
  });
});

describe('FourierAnalysisPage slider names', () => {
  it('names every slider thumb by its visible label', () => {
    render(<FourierAnalysisPage />);
    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(6);
    for (const slider of sliders) expect(slider).toHaveAccessibleName();
  });
});
