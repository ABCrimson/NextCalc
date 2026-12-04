import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';

// As the module's own test file does (page.test.tsx:5).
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

    // The answer ends the first solve; its handler terminates the worker once (page.tsx:149-152).
    act(() => {
      FakeWorker.instances[0]?.answer();
    });
    expect(terminate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    expect(frames.queued()).toBe(1);

    act(() => {
      rerender(page('hidden'));
    });

    // The effect's cleanup terminates the worker it started (page.tsx:159), and the loop's cleanup cancels the
    // queued frame (page.tsx:191).
    expect(terminate).toHaveBeenCalledTimes(2);
    expect(frames.queued()).toBe(0);
  });
});
