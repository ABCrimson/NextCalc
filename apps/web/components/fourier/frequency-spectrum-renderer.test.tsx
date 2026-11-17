import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type CanvasRecorder, recordCanvas, settle } from './canvas-test-utils';

// A WebGPU-capable browser: the renderer must still draw a fully labelled chart.
await vi.hoisted(async () => {
  const { installFakeWebGPU } = await import('./canvas-test-utils');
  installFakeWebGPU();
});

import { FrequencySpectrumRenderer } from './frequency-spectrum-renderer';

let canvas: CanvasRecorder;
beforeEach(() => {
  canvas = recordCanvas();
});

function spectrum(bins: number) {
  const binWidth = 44100 / (2 * bins);
  return {
    frequencies: Array.from({ length: bins }, (_, k) => k * binWidth),
    magnitudes: Array.from({ length: bins }, (_, k) => 1 + (k % 7)),
  };
}

describe('FrequencySpectrumRenderer', () => {
  it('draws axes, title and bars on a 2D canvas even when WebGPU is available', async () => {
    const { rerender } = render(<FrequencySpectrumRenderer {...spectrum(64)} sampleRate={44100} />);
    await settle();
    canvas.calls.length = 0;
    rerender(<FrequencySpectrumRenderer {...spectrum(128)} sampleRate={44100} />);
    await waitFor(() => expect(canvas.texts()).toContain('Frequency (Hz)'));
    expect(canvas.texts()).toEqual(expect.arrayContaining(['Magnitude', 'Magnitude Spectrum']));
    expect(canvas.requestedKinds).not.toContain('webgpu');
  });

  it('draws every bin of a spectrum that grows past 4096 bins after mount', async () => {
    const { rerender } = render(
      <FrequencySpectrumRenderer {...spectrum(512)} sampleRate={44100} />,
    );
    await settle();
    canvas.calls.length = 0;
    rerender(<FrequencySpectrumRenderer {...spectrum(5000)} sampleRate={44100} />);
    await waitFor(() => expect(canvas.texts()).toContain('Frequency (Hz)'));
    // Every bin has a positive magnitude, so each draws at least a glow and a bar.
    const bars = canvas.calls.filter((c) => c.method === 'fillRect').length;
    expect(bars).toBeGreaterThanOrEqual(5000 * 2);
  });

  describe('phase mode', () => {
    const phases = [Math.PI / 2, -Math.PI / 2];
    const props = { frequencies: [0, 100], magnitudes: [3, 5], phases, showPhase: true };

    it('labels the axis in radians and keeps the sign of each phase', async () => {
      render(<FrequencySpectrumRenderer {...props} sampleRate={200} />);
      await waitFor(() => expect(canvas.texts()).toContain('Phase Spectrum'));
      expect(canvas.texts()).toContain('Phase (rad)');
      expect(canvas.texts()).not.toContain('Magnitude');
      // Plot area is 300 tall (400 - 40 - 60); the zero baseline sits at y = 190 and
      // |phase| = pi/2 spans a quarter of it: +pi/2 rises above the baseline, -pi/2 falls below.
      const bars = canvas.calls
        .filter((c) => c.method === 'fillRect')
        .map((c) => c.args as number[]);
      expect(bars.some(([, y, , h]) => y === 115 && h === 75)).toBe(true);
      expect(bars.some(([, y, , h]) => y === 190 && h === 75)).toBe(true);
    });

    it('omits the peak and energy footer, which only describe magnitudes', async () => {
      render(<FrequencySpectrumRenderer {...props} sampleRate={200} />);
      await waitFor(() => expect(canvas.texts()).toContain('Phase Spectrum'));
      expect(screen.queryByText(/Peak:/)).toBeNull();
      expect(screen.queryByText(/Energy:/)).toBeNull();
    });
  });

  it('centres the BASS label in the bass band', async () => {
    render(<FrequencySpectrumRenderer {...spectrum(64)} sampleRate={44100} />);
    await waitFor(() => expect(canvas.texts()).toContain('BASS'));
    const call = canvas.calls.find((c) => c.method === 'fillText' && c.args[0] === 'BASS');
    // Plot is 690 wide from x = 70; 250 Hz of 22050 Hz is 7.82 px, so the band centre is 73.9.
    expect(call?.args[1]).toBeCloseTo(70 + ((250 / 22050) * 690) / 2, 5);
  });
});
