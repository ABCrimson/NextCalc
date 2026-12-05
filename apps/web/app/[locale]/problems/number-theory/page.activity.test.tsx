import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const gpu = vi.hoisted(() => {
  const devices: Array<{ destroyed: boolean }> = [];
  // Every `mapAsync` (a GPU readback) is counted; while `hold` is set it stays pending until `release` rejects
  // it, as a readback does when its device is destroyed.
  // `failBuffer`, when set, makes the first `createBuffer` call whose descriptor it accepts throw, then clears.
  // `failPipeline`, when set, makes the next `createRenderPipelineAsync` call reject, then clears.
  const state: {
    maps: number;
    hold: boolean;
    release: (() => void) | null;
    failBuffer: ((descriptor: { size: number }) => boolean) | null;
    failPipeline: boolean;
  } = {
    maps: 0,
    hold: false,
    release: null,
    failBuffer: null,
    failPipeline: false,
  };
  // Any GPU object: every property is a callable fake that returns another fake, so the page's pipeline,
  // buffer, bind-group, encoder and queue calls all succeed; `then` is absent, so an awaited fake resolves to
  // itself. Only devices are recorded: `device.destroy()` is the release each cleanup names.
  const fake = (device = false): unknown => {
    const record = device ? { destroyed: false } : null;
    if (record !== null) devices.push(record);
    return new Proxy(() => undefined, {
      get(_target, key) {
        if (typeof key === 'symbol' || key === 'then') return undefined;
        if (key === 'toString' || key === 'valueOf') return () => 0;
        if (key === 'destroy') {
          return () => {
            if (record !== null) record.destroyed = true;
          };
        }
        if (key === 'lost') return new Promise<never>(() => {});
        if (key === 'requestDevice') return async () => fake(true);
        if (key === 'mapAsync') {
          return () => {
            state.maps += 1;
            if (!state.hold) return Promise.resolve();
            return new Promise<void>((_resolve, reject) => {
              state.release = () => reject(new Error('device destroyed'));
            });
          };
        }
        if (key === 'getMappedRange') return () => new ArrayBuffer(1 << 20);
        if (key === 'createBuffer') {
          return (descriptor: { size: number }) => {
            if (state.failBuffer?.(descriptor)) {
              state.failBuffer = null;
              throw new Error('createBuffer failed');
            }
            return fake();
          };
        }
        if (key === 'createRenderPipelineAsync' && state.failPipeline) {
          return () => {
            state.failPipeline = false;
            return Promise.reject(new Error('pipeline failed'));
          };
        }
        return fake();
      },
      apply: () => fake(),
    });
  };
  // supportsWebGPU is read once at import time (page.tsx, the WEBGPU DETECTION constant), so navigator.gpu
  // must exist before the import.
  Object.defineProperty(navigator, 'gpu', {
    configurable: true,
    value: { requestAdapter: async () => fake(), getPreferredCanvasFormat: () => 'bgra8unorm' },
  });
  return { devices, fake, state };
});

import NumberTheoryPage from './page';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubGpuGlobals() {
  const usage = new Proxy({}, { get: () => 1 });
  vi.stubGlobal('GPUBufferUsage', usage);
  vi.stubGlobal('GPUMapMode', usage);
  vi.stubGlobal('GPUTextureUsage', usage);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) =>
    kind === 'webgpu' ? gpu.fake() : null) as never);
}

const inActivity = (mode: 'visible' | 'hidden') => (
  <Activity mode={mode}>
    <NumberTheoryPage />
  </Activity>
);

const undestroyed = (from: number) => gpu.devices.slice(from).filter((device) => !device.destroyed);

// The default step speed (page.tsx, `useState(500)` in SievePanel): a timer of this length is a next sieve step.
const stepTimers = (timers: { mock: { calls: unknown[][] } }) =>
  timers.mock.calls.filter(([, ms]) => ms === 500);

// The value of the Elapsed stat (page.tsx, the element after the "Elapsed" label in SievePanel's stats).
const elapsedStat = () =>
  screen.getByText((_, element) => element?.previousElementSibling?.textContent === 'Elapsed');

const TABS_WITH_GPU = [
  { label: 'Sieve', compute: false, devices: 2 },
  { label: 'Fibonacci', compute: true, devices: 1 },
  { label: 'Collatz', compute: true, devices: 1 },
] as const;

describe('number-theory page under Activity (E9 A2 row 4)', () => {
  it('releases what it started when hidden under Activity', async () => {
    const usage = new Proxy({}, { get: () => 1 });
    vi.stubGlobal('GPUBufferUsage', usage);
    vi.stubGlobal('GPUMapMode', usage);
    vi.stubGlobal('GPUTextureUsage', usage);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) =>
      kind === 'webgpu' ? gpu.fake() : null) as never);
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <NumberTheoryPage />
      </Activity>
    );

    for (const tab of TABS_WITH_GPU) {
      const from = gpu.devices.length;
      const { rerender, unmount } = render(page('visible'));
      fireEvent.click(screen.getByRole('button', { name: `Open ${tab.label} tool` }));
      if (tab.compute) fireEvent.click(screen.getByRole('button', { name: 'Compute' }));
      await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(tab.devices));

      act(() => {
        rerender(page('hidden'));
      });

      expect(gpu.devices.slice(from).filter((device) => !device.destroyed)).toHaveLength(0);
      unmount();
    }
  });

  it('drops a sieve step still on the GPU at hide time and schedules no next step', async () => {
    const usage = new Proxy({}, { get: () => 1 });
    vi.stubGlobal('GPUBufferUsage', usage);
    vi.stubGlobal('GPUMapMode', usage);
    vi.stubGlobal('GPUTextureUsage', usage);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) =>
      kind === 'webgpu' ? gpu.fake() : null) as never);
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <NumberTheoryPage />
      </Activity>
    );

    const from = gpu.devices.length;
    const { rerender, unmount } = render(page('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
    await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(2));
    await screen.findByText('GPU Compute'); // the Number Grid badge: compute mode is on

    gpu.state.hold = true;
    const before = gpu.state.maps;
    fireEvent.click(screen.getByRole('button', { name: 'Play sieve animation' }));
    await waitFor(() => expect(gpu.state.maps).toBe(before + 1));

    act(() => {
      rerender(page('hidden'));
    });
    const timers = vi.spyOn(globalThis, 'setTimeout');
    gpu.state.hold = false;
    await act(async () => {
      gpu.state.release?.();
      // Three steps at the default 500 ms speed would fit in this wait.
      await new Promise((resolve) => setTimeout(resolve, 1700));
    });

    expect(timers.mock.calls.filter(([, ms]) => ms === 500)).toHaveLength(0); // the default step speed (page.tsx, SievePanel's useState(500)): the stale step scheduled no next step
    timers.mockRestore();
    expect(gpu.state.maps).toBe(before + 1);
    unmount();
  });

  it('drops a sieve step that settles after the return when it started before the hide', async () => {
    stubGpuGlobals();
    const from = gpu.devices.length;
    const { rerender, unmount } = render(inActivity('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
    await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(2));
    await screen.findByText('GPU Compute');

    gpu.state.hold = true;
    const before = gpu.state.maps;
    fireEvent.click(screen.getByRole('button', { name: 'Play sieve animation' }));
    await waitFor(() => expect(gpu.state.maps).toBe(before + 1));

    act(() => {
      rerender(inActivity('hidden'));
    });
    act(() => {
      rerender(inActivity('visible'));
    });
    await waitFor(() => expect(undestroyed(from)).toHaveLength(2));

    // A live flag would be true again here; the run counter still tells the held step apart.
    const timers = vi.spyOn(globalThis, 'setTimeout');
    gpu.state.hold = false;
    await act(async () => {
      gpu.state.release?.();
      await new Promise((resolve) => setTimeout(resolve, 1700));
    });

    expect(stepTimers(timers)).toHaveLength(0);
    timers.mockRestore();
    unmount();
  });

  it('drops a sieve step still on the GPU when Pause is pressed and schedules no next step', async () => {
    stubGpuGlobals();
    const from = gpu.devices.length;
    const { unmount } = render(inActivity('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
    await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(2));
    await screen.findByText('GPU Compute');

    gpu.state.hold = true;
    const before = gpu.state.maps;
    fireEvent.click(screen.getByRole('button', { name: 'Play sieve animation' }));
    await waitFor(() => expect(gpu.state.maps).toBe(before + 1));

    fireEvent.click(screen.getByRole('button', { name: 'Pause sieve animation' }));
    const timers = vi.spyOn(globalThis, 'setTimeout');
    gpu.state.hold = false;
    await act(async () => {
      gpu.state.release?.();
      await new Promise((resolve) => setTimeout(resolve, 700));
    });

    expect(stepTimers(timers)).toHaveLength(0);
    timers.mockRestore();
    expect(screen.getByText('0 / 6')).toBeVisible();
    unmount();
  });

  it('drops a sieve step still on the GPU when Reset is pressed and schedules no next step', async () => {
    stubGpuGlobals();
    const from = gpu.devices.length;
    const { unmount } = render(inActivity('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
    await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(2));
    await screen.findByText('GPU Compute');

    gpu.state.hold = true;
    const before = gpu.state.maps;
    fireEvent.click(screen.getByRole('button', { name: 'Play sieve animation' }));
    await waitFor(() => expect(gpu.state.maps).toBe(before + 1));

    // Reset reads the GPU buffer back too (gpuSieveInit), which would take over `release`: keep the step's own.
    const releaseStep = gpu.state.release;
    gpu.state.hold = false;
    fireEvent.click(screen.getByRole('button', { name: 'Reset sieve' }));
    const timers = vi.spyOn(globalThis, 'setTimeout');
    await act(async () => {
      releaseStep?.();
      await new Promise((resolve) => setTimeout(resolve, 700));
    });

    expect(stepTimers(timers)).toHaveLength(0);
    timers.mockRestore();
    expect(screen.getByText('0 / 6')).toBeVisible();
    unmount();
  });

  it('keeps the sieve progress across a hide and show and shows it paused with no step scheduled', async () => {
    stubGpuGlobals();
    const from = gpu.devices.length;
    const { rerender, unmount } = render(inActivity('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
    await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(2));
    await screen.findByText('GPU Compute');

    fireEvent.click(screen.getByRole('button', { name: 'Play sieve animation' }));
    await screen.findByText('1 / 6'); // the Step stat: one of the six factors up to 200 is done
    await waitFor(() => expect(elapsedStat().textContent).not.toBe('0ms'));

    act(() => {
      rerender(inActivity('hidden'));
    });
    // Read after the hide, which stops the elapsed clock, so a tick between the read and the hide cannot move it.
    const elapsedAtHide = elapsedStat().textContent;
    expect(elapsedAtHide).not.toBe('0ms'); // the hide keeps the time the clock reached
    act(() => {
      rerender(inActivity('visible'));
    });
    await waitFor(() => expect(undestroyed(from)).toHaveLength(2));

    expect(elapsedStat()).toBeVisible();
    expect(elapsedStat().textContent).toBe(elapsedAtHide);
    expect(screen.getByText('1 / 6')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Play sieve animation' })).toHaveTextContent(
      'Resume',
    );
    const timers = vi.spyOn(globalThis, 'setTimeout');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700));
    });
    expect(stepTimers(timers)).toHaveLength(0);
    timers.mockRestore();
    expect(screen.getByText('1 / 6')).toBeVisible();
    expect(elapsedStat().textContent).toBe(elapsedAtHide);
    unmount();
  });

  it('still resets the sieve when the limit changes after a return', async () => {
    stubGpuGlobals();
    const from = gpu.devices.length;
    const { rerender, unmount } = render(inActivity('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
    await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(2));
    await screen.findByText('GPU Compute');

    fireEvent.click(screen.getByRole('button', { name: 'Step forward one prime' }));
    await screen.findByText('1 / 6');
    act(() => {
      rerender(inActivity('hidden'));
    });
    act(() => {
      rerender(inActivity('visible'));
    });
    await waitFor(() => expect(undestroyed(from)).toHaveLength(2));

    fireEvent.change(screen.getByRole('slider', { name: 'Sieve upper limit' }), {
      target: { value: '100' },
    });
    expect(await screen.findByText('0 / 4')).toBeVisible(); // the four factors up to 100, none done
    unmount();
  });

  it('starts one step and schedules one next step per Play under Strict Mode', async () => {
    stubGpuGlobals();
    const { unmount } = render(inActivity('visible'), { reactStrictMode: true });
    fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
    await screen.findByText('GPU Compute');

    const timers = vi.spyOn(globalThis, 'setTimeout');
    const before = gpu.state.maps;
    fireEvent.click(screen.getByRole('button', { name: 'Play sieve animation' }));
    await screen.findByText('1 / 6');
    // Well inside the 500 ms step delay: the first step has landed and its successor waits.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(gpu.state.maps).toBe(before + 1);
    expect(stepTimers(timers)).toHaveLength(1);
    // Past the delay: the timer's step runs once and schedules one successor, in Strict Mode as outside it.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(gpu.state.maps).toBe(before + 2);
    expect(stepTimers(timers)).toHaveLength(2);
    timers.mockRestore();
    unmount();
  });

  it('starts one CPU step and schedules one next step per Play under Strict Mode', async () => {
    // GPUBufferUsage stays undefined, so the sieve's compute setup throws, frees its device, returns null and
    // the CPU steps. The canvas has no WebGPU context, so the grid renderer frees its device and stays on
    // Canvas 2D before its own GPUBufferUsage read.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { unmount } = render(inActivity('visible'), { reactStrictMode: true });
    fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));

    const timers = vi.spyOn(globalThis, 'setTimeout');
    const before = gpu.state.maps;
    fireEvent.click(screen.getByRole('button', { name: 'Play sieve animation' }));
    await screen.findByText('1 / 6');
    // Well inside the 500 ms step delay: the first step has landed and its successor waits.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(stepTimers(timers)).toHaveLength(1);
    // Past the delay: the timer's step runs once and schedules one successor, in Strict Mode as outside it.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(screen.getByText('2 / 6')).toBeVisible();
    expect(stepTimers(timers)).toHaveLength(2);
    expect(gpu.state.maps).toBe(before); // no step went through the GPU
    expect(screen.queryByText('GPU Compute')).toBeNull();
    timers.mockRestore();
    unmount();
  });

  // Records the rejections nobody handled while `run` runs; Vitest's own handler fails the file on one too.
  async function unhandledDuring(run: () => Promise<void>): Promise<unknown[]> {
    const rejections: unknown[] = [];
    const record = (reason: unknown) => {
      rejections.push(reason);
    };
    process.on('unhandledRejection', record);
    try {
      await run();
      // A rejection is reported after the microtasks of its turn: let one macrotask pass.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
    } finally {
      process.off('unhandledRejection', record);
    }
    return rejections;
  }

  it('falls back to the Canvas 2D grid and frees its device when a grid buffer cannot be created', async () => {
    stubGpuGlobals();
    // The grid's uniform buffer is the only 32-byte buffer the Sieve tool creates (initSieveGPU).
    gpu.state.failBuffer = ({ size }) => size === 32;
    const from = gpu.devices.length;
    let unmount = () => {};
    const rejections = await unhandledDuring(async () => {
      ({ unmount } = render(inActivity('visible')));
      fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
      await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(2));
      await screen.findByText('GPU Compute'); // the compute setup still succeeds
    });

    expect(gpu.state.failBuffer).toBeNull(); // the grid's buffer creation did throw
    expect(rejections).toEqual([]);
    expect(undestroyed(from)).toHaveLength(1); // the compute device only: the grid freed its own
    expect(screen.getByText('Canvas 2D')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Step forward one prime' }));
    expect(await screen.findByText('1 / 6')).toBeVisible();
    unmount();
  });

  it('steps on the CPU and frees its device when a compute buffer cannot be created', async () => {
    stubGpuGlobals();
    // The compute uniform buffer is the only 8-byte buffer the Sieve tool creates (initSieveComputeGPU).
    gpu.state.failBuffer = ({ size }) => size === 8;
    const from = gpu.devices.length;
    let unmount = () => {};
    const rejections = await unhandledDuring(async () => {
      ({ unmount } = render(inActivity('visible')));
      fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
      await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(2));
      await screen.findByText('WebGPU'); // the grid renderer still succeeds
    });

    expect(gpu.state.failBuffer).toBeNull(); // the compute buffer creation did throw
    expect(rejections).toEqual([]);
    expect(undestroyed(from)).toHaveLength(1); // the grid device only: the compute setup freed its own
    const before = gpu.state.maps;
    fireEvent.click(screen.getByRole('button', { name: 'Step forward one prime' }));
    expect(await screen.findByText('1 / 6')).toBeVisible();
    expect(gpu.state.maps).toBe(before); // no step went through the GPU
    expect(screen.queryByText('GPU Compute')).toBeNull();
    unmount();
  });

  // The bar chart's uniform buffer is the only 16-byte buffer the Fibonacci tool creates (initBarGPU), and
  // the line chart's the only 32-byte buffer the Collatz tool creates (initLineGPU).
  for (const chart of [
    { label: 'Fibonacci', uniformSize: 16 },
    { label: 'Collatz', uniformSize: 32 },
  ] as const) {
    it(`falls back to the Canvas 2D ${chart.label} chart and frees its device when a chart buffer cannot be created`, async () => {
      stubGpuGlobals();
      gpu.state.failBuffer = ({ size }) => size === chart.uniformSize;
      const from = gpu.devices.length;
      let unmount = () => {};
      const rejections = await unhandledDuring(async () => {
        ({ unmount } = render(inActivity('visible')));
        fireEvent.click(screen.getByRole('button', { name: `Open ${chart.label} tool` }));
        fireEvent.click(screen.getByRole('button', { name: 'Compute' }));
        await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(1));
      });

      expect(gpu.state.failBuffer).toBeNull(); // the chart's buffer creation did throw
      expect(rejections).toEqual([]);
      expect(undestroyed(from)).toHaveLength(0);
      expect(screen.getByText('Canvas 2D')).toBeVisible();
      unmount();
    });
  }

  it("frees the grid's device when its canvas has no WebGPU context", async () => {
    const usage = new Proxy({}, { get: () => 1 });
    vi.stubGlobal('GPUBufferUsage', usage);
    vi.stubGlobal('GPUMapMode', usage);
    vi.stubGlobal('GPUTextureUsage', usage);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const from = gpu.devices.length;
    const { unmount } = render(inActivity('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
    await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(2));
    await screen.findByText('GPU Compute'); // the compute setup needs no canvas

    expect(undestroyed(from)).toHaveLength(1); // the compute device only: the grid freed its own
    expect(screen.getByText('Canvas 2D')).toBeVisible();
    unmount();
  });

  it("frees the grid's device when its render pipeline cannot be created", async () => {
    stubGpuGlobals();
    // The grid's render pipeline is the only one the Sieve tool creates (initGPUWithShader).
    gpu.state.failPipeline = true;
    const from = gpu.devices.length;
    let unmount = () => {};
    const rejections = await unhandledDuring(async () => {
      ({ unmount } = render(inActivity('visible')));
      fireEvent.click(screen.getByRole('button', { name: 'Open Sieve tool' }));
      await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(2));
      await screen.findByText('GPU Compute'); // the compute setup still succeeds
    });

    expect(gpu.state.failPipeline).toBe(false); // the pipeline creation did reject
    expect(rejections).toEqual([]);
    expect(undestroyed(from)).toHaveLength(1); // the compute device only: the grid freed its own
    expect(screen.getByText('Canvas 2D')).toBeVisible();
    unmount();
  });

  it('frees a grid or chart device that resolves after the page was hidden', async () => {
    stubGpuGlobals();
    for (const tab of TABS_WITH_GPU) {
      const from = gpu.devices.length;
      const { rerender, unmount } = render(inActivity('visible'));
      fireEvent.click(screen.getByRole('button', { name: `Open ${tab.label} tool` }));
      if (tab.compute) fireEvent.click(screen.getByRole('button', { name: 'Compute' }));
      // The same tick: every device the tool asked for is still being requested.
      act(() => {
        rerender(inActivity('hidden'));
      });

      await waitFor(() => expect(gpu.devices.slice(from)).toHaveLength(tab.devices));
      await waitFor(() => expect(undestroyed(from)).toHaveLength(0));
      unmount();
    }
  });
});
