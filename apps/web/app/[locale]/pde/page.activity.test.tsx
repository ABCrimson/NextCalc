import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';

// As the module's own test file does (page.test.tsx, its webgpu-heatmap mock).
vi.mock('@/components/plots/webgpu-heatmap', () => ({ WebGPUHeatmap: () => null }));

import PDESolverPage from './page';
import {
  handlePdeSolveRequest,
  type PdeSolveRequest,
  type PdeSolveResponse,
} from './pde-solver.worker';

/** A solver worker that answers only when the test calls `answer`, with the real solver's response. */
class FakeWorker {
  static readonly instances: FakeWorker[] = [];
  onmessage: ((event: { data: PdeSolveResponse }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  private request: PdeSolveRequest | null = null;
  constructor() {
    FakeWorker.instances.push(this);
  }
  postMessage(request: PdeSolveRequest) {
    this.request = request;
  }
  terminate() {}
  answer() {
    if (this.request !== null) this.onmessage?.({ data: handlePdeSolveRequest(this.request) });
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorker.instances.length = 0;
});

describe('PDESolverPage under Activity (E9 A2 row 3)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    vi.stubGlobal('Worker', FakeWorker);
    const terminate = vi.spyOn(FakeWorker.prototype, 'terminate');
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PDESolverPage />
      </Activity>
    );
    const { rerender } = render(page('visible'));
    expect(FakeWorker.instances).toHaveLength(1);

    // The answer ends the first solve; its handler terminates the worker once (page.tsx, the worker's onmessage).
    act(() => {
      FakeWorker.instances[0]?.answer();
    });
    expect(terminate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    expect(frames.queued()).toBe(1);

    act(() => {
      rerender(page('hidden'));
    });

    // The effect's cleanup terminates the worker it started (page.tsx, the solve effect's
    // `return () => worker.terminate()`), and the loop's cleanup cancels the queued frame (page.tsx, the
    // animation-loop effect's cancelAnimationFrame).
    expect(terminate).toHaveBeenCalledTimes(2);
    expect(frames.queued()).toBe(0);
  });

  it('keeps the finished solve when Activity shows the page again', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PDESolverPage />
      </Activity>
    );
    const { rerender } = render(page('visible'));
    act(() => {
      FakeWorker.instances[0]?.answer();
    });

    act(() => {
      rerender(page('hidden'));
    });
    act(() => {
      rerender(page('visible'));
    });

    // The show re-runs the solve effect, which skips inputs it has already solved: no second worker, and the
    // controls stay enabled with the kept frames.
    expect(FakeWorker.instances).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'play' })).toBeEnabled();
  });

  it('ends the computing state when the inputs return to the last finished solve', () => {
    vi.stubGlobal('Worker', FakeWorker);
    render(<PDESolverPage />);
    act(() => {
      FakeWorker.instances[0]?.answer();
    });

    // A switch starts a second solve; switching back before it answers lands on the solved inputs again.
    fireEvent.click(screen.getByText('wave'));
    expect(FakeWorker.instances).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'play' })).toBeDisabled();
    fireEvent.click(screen.getByText('heat'));

    expect(FakeWorker.instances).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'play' })).toBeEnabled();
  });
});
