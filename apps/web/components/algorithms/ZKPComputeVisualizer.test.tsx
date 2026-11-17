import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type BatchVerifyResult, gpuBatchVerify, type SchnorrRound } from './webgpu-zkp';
import { ZKPComputeVisualizer } from './ZKPComputeVisualizer';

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

describe('ZKPComputeVisualizer', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // no injected failures by default
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows CPU verdicts and flags the mismatch when the GPU disagrees with the CPU', async () => {
    // Math.random 0 < 0.15: every round gets a corrupted response, so every proof is invalid.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    gpuAnswers(true); // a broken kernel that accepts everything
    render(<ZKPComputeVisualizer roundCount={16} />);
    await screen.findAllByRole('gridcell');

    fireEvent.click(screen.getByRole('button', { name: 'Run batch verification' }));

    await waitFor(() => expect(cellStates().every((s) => s === 'failed')).toBe(true), {
      timeout: 2000,
    });
    expect(screen.getByText(/^gpuMismatch/)).toBeTruthy();
    expect(screen.queryByText('Speedup')).toBeNull();
  });

  it('applies GPU verdicts when they agree with the CPU', async () => {
    gpuAnswers(true);
    render(<ZKPComputeVisualizer roundCount={16} injectFailures={false} />);
    await screen.findAllByRole('gridcell');

    fireEvent.click(screen.getByRole('button', { name: 'Run batch verification' }));

    await waitFor(() => expect(cellStates().every((s) => s === 'verified')).toBe(true), {
      timeout: 2000,
    });
    expect(screen.queryByText(/^gpuMismatch/)).toBeNull();
  });

  it('keeps New Rounds disabled until the last wave lands, and stale waves never touch fresh cells', async () => {
    gpuAnswers(true);
    render(<ZKPComputeVisualizer roundCount={64} injectFailures={false} />);
    await screen.findAllByRole('gridcell');
    const newRounds = screen.getByRole('button', { name: 'Generate new rounds' });

    fireEvent.click(screen.getByRole('button', { name: 'Run batch verification' }));

    // As soon as New Rounds becomes clickable, every cell must already hold its verdict.
    await waitFor(() => expect((newRounds as HTMLButtonElement).disabled).toBe(false), {
      timeout: 2000,
    });
    expect(cellStates().every((s) => s === 'verified')).toBe(true);

    fireEvent.click(newRounds);
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(cellStates().every((s) => s === 'idle')).toBe(true);
  });

  it('leaves no pending timers behind after unmount', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { unmount } = render(<ZKPComputeVisualizer roundCount={64} injectFailures={false} />);
      expect(screen.getAllByRole('gridcell')).toHaveLength(64);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
