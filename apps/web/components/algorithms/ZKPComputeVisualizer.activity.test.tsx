/**
 * ZKPComputeVisualizer under Activity: a show keeps the rounds and verdicts the
 * hide kept, a run the hide cut off leaves the controls usable on return, and a
 * reveal the hide cut off is finished from the verdicts it already has.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type BatchVerifyResult,
  gpuBatchVerify,
  referenceBatchVerify,
  type SchnorrRound,
} from './webgpu-zkp';
import { ZKPComputeVisualizer } from './ZKPComputeVisualizer';

// As the module's own test file does: only the GPU pass is replaced.
vi.mock('./webgpu-zkp', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./webgpu-zkp')>();
  return { ...actual, gpuBatchVerify: vi.fn() };
});

const gpuMock = vi.mocked(gpuBatchVerify);

/** A GPU that answers `verdict` for every round, regardless of the transcript. */
function gpuAnswers(verdict: boolean): void {
  gpuMock.mockImplementation(
    async (rounds: SchnorrRound[]): Promise<BatchVerifyResult> => ({
      verified: rounds.map(() => verdict),
      elapsedMs: 1,
      usedGPU: true,
    }),
  );
}

const cellStates = (): string[] =>
  screen
    .getAllByRole('gridcell')
    .map((c) => /: (\w+)/.exec(c.getAttribute('aria-label') ?? '')?.[1] ?? '');

const visualizer = (mode: 'visible' | 'hidden') => (
  <Activity mode={mode}>
    <ZKPComputeVisualizer roundCount={16} injectFailures={false} />
  </Activity>
);

describe('ZKPComputeVisualizer under Activity', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // no injected failures
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the verified rounds and the timing after a hide and a show', async () => {
    gpuAnswers(true);
    const { rerender } = render(visualizer('visible'));
    await screen.findAllByRole('gridcell');

    fireEvent.click(screen.getByRole('button', { name: 'Run batch verification' }));
    await waitFor(() => expect(cellStates().every((s) => s === 'verified')).toBe(true), {
      timeout: 2000,
    });
    // The GPU timing row alone: the CPU row's real timing can also read 1.00ms.
    expect(screen.getByText('GPU', { selector: 'dt' }).nextElementSibling?.textContent).toBe(
      '1.00ms',
    );

    act(() => {
      rerender(visualizer('hidden'));
    });
    act(() => {
      rerender(visualizer('visible'));
    });

    expect(cellStates().every((s) => s === 'verified')).toBe(true);
    expect(screen.getByText('GPU', { selector: 'dt' }).nextElementSibling?.textContent).toBe(
      '1.00ms',
    );
  });

  it('enables Run again when a hide cut off a run', async () => {
    let resolveGpu: (r: BatchVerifyResult) => void = () => {};
    gpuMock.mockImplementation(
      () =>
        new Promise<BatchVerifyResult>((resolve) => {
          resolveGpu = resolve;
        }),
    );
    const { rerender } = render(visualizer('visible'));
    await screen.findAllByRole('gridcell');
    // Let the 300 ms 'generating' step settle so the run starts from 'idle'.
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)));

    const run = () =>
      screen.getByRole('button', { name: 'Run batch verification' }) as HTMLButtonElement;
    fireEvent.click(run());
    await waitFor(() => expect(run().disabled).toBe(true));

    act(() => {
      rerender(visualizer('hidden'));
    });
    await act(async () => {
      resolveGpu({ verified: Array(16).fill(true), elapsedMs: 1, usedGPU: true });
    });
    act(() => {
      rerender(visualizer('visible'));
    });

    expect(run().disabled).toBe(false);
    expect(cellStates().includes('verifying')).toBe(false);
  });

  it('finishes a reveal that a hide cut off, from the verdicts it already has', async () => {
    // Every even round is drawn as a failure, and the GPU answers the true verdicts, so the
    // cells the hide cut off must come back 'failed' or 'verified' from their own verdicts.
    let draw = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => (draw++ % 2 === 0 ? 0.1 : 0.5));
    gpuMock.mockImplementation(
      async (rounds: SchnorrRound[]): Promise<BatchVerifyResult> => ({
        verified: referenceBatchVerify(rounds),
        elapsedMs: 1,
        usedGPU: true,
      }),
    );
    // 64 rounds give 8 reveal waves of 45 ms, long enough to hide in the middle.
    const revealing = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <ZKPComputeVisualizer roundCount={64} injectFailures />
      </Activity>
    );
    const { rerender } = render(revealing('visible'));
    await screen.findAllByRole('gridcell');
    // Let the 300 ms 'generating' step settle so the run starts from 'idle'.
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)));

    const run = () =>
      screen.getByRole('button', { name: 'Run batch verification' }) as HTMLButtonElement;
    fireEvent.click(run());
    await waitFor(() =>
      expect(cellStates().some((s) => s === 'verified' || s === 'failed')).toBe(true),
    );
    // The hide must land inside the reveal, while some cells still wait for their verdict.
    expect(cellStates()).toContain('verifying');

    act(() => {
      rerender(revealing('hidden'));
    });
    act(() => {
      rerender(revealing('visible'));
    });

    expect(cellStates()).toEqual(
      Array.from({ length: 64 }, (_, i) => (i % 2 === 0 ? 'failed' : 'verified')),
    );
    expect(run().disabled).toBe(false);
  });

  it('clears the last run timing when a hide cuts a second run off', async () => {
    gpuAnswers(true);
    const { rerender } = render(visualizer('visible'));
    await screen.findAllByRole('gridcell');
    // Let the 300 ms 'generating' step settle so the run starts from 'idle'.
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)));

    const run = () =>
      screen.getByRole('button', { name: 'Run batch verification' }) as HTMLButtonElement;
    fireEvent.click(run());
    await waitFor(() => expect(cellStates().every((s) => s === 'verified')).toBe(true), {
      timeout: 2000,
    });
    expect(screen.getByText('GPU', { selector: 'dt' })).toBeTruthy();

    // The second run waits on a GPU pass the test resolves by hand.
    let resolveGpu: (r: BatchVerifyResult) => void = () => {};
    gpuMock.mockImplementation(
      () =>
        new Promise<BatchVerifyResult>((resolve) => {
          resolveGpu = resolve;
        }),
    );
    fireEvent.click(run());
    await waitFor(() => expect(run().disabled).toBe(true));

    act(() => {
      rerender(visualizer('hidden'));
    });
    await act(async () => {
      resolveGpu({ verified: Array(16).fill(true), elapsedMs: 1, usedGPU: true });
    });
    act(() => {
      rerender(visualizer('visible'));
    });

    expect(cellStates().includes('verifying')).toBe(false);
    await waitFor(() => expect(screen.queryByText('GPU', { selector: 'dt' })).toBeNull());
  });
});
