import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type CanvasRecorder, recordCanvas, settle } from './canvas-test-utils';

// A WebGPU-capable browser: the renderer must still draw a fully labelled chart.
await vi.hoisted(async () => {
  const { installFakeWebGPU } = await import('./canvas-test-utils');
  installFakeWebGPU();
});

import { TimeDomainRenderer } from './time-domain-renderer';

let canvas: CanvasRecorder;
beforeEach(() => {
  canvas = recordCanvas();
});

const sine = (n: number) => Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * i) / 32));

describe('TimeDomainRenderer', () => {
  it('draws axes, title and waveform on a 2D canvas even when WebGPU is available', async () => {
    const { rerender } = render(<TimeDomainRenderer signal={sine(128)} sampleRate={44100} />);
    await settle();
    canvas.calls.length = 0;
    rerender(<TimeDomainRenderer signal={sine(256)} sampleRate={44100} />);
    await waitFor(() => expect(canvas.texts()).toContain('Time (s)'));
    expect(canvas.texts()).toEqual(expect.arrayContaining(['Amplitude', 'Time Domain Signal']));
    expect(canvas.requestedKinds).not.toContain('webgpu');
  });

  it('draws every sample of a signal that grows after mount', async () => {
    const { rerender } = render(<TimeDomainRenderer signal={sine(64)} sampleRate={44100} />);
    await settle();
    canvas.calls.length = 0;
    rerender(<TimeDomainRenderer signal={sine(900)} sampleRate={44100} />);
    await waitFor(() => expect(canvas.texts()).toContain('Time (s)'));
    // One stroked segment per adjacent sample pair across the whole signal.
    const segments = canvas.calls.filter((c) => c.method === 'lineTo').length;
    expect(segments).toBeGreaterThanOrEqual(899);
  });
});
