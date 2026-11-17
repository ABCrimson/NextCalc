import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComputeManager } from './compute-manager';

class FakeWorker {
  static instances: FakeWorker[] = [];
  static failConstruction = false;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  posted: unknown[] = [];
  terminated = false;

  constructor() {
    if (FakeWorker.failConstruction) throw new Error('no worker support');
    FakeWorker.instances.push(this);
  }

  postMessage(message: unknown): void {
    this.posted.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  emit(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }

  fail(): void {
    this.onerror?.({} as ErrorEvent);
  }
}

const lastWorker = (): FakeWorker => FakeWorker.instances[FakeWorker.instances.length - 1]!;

describe('ComputeManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWorker.instances = [];
    FakeWorker.failConstruction = false;
    vi.stubGlobal('Worker', FakeWorker);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('evaluates on the main thread when Worker construction fails', async () => {
    FakeWorker.failConstruction = true;
    using manager = new ComputeManager();
    await expect(manager.evaluate('2+3')).resolves.toBe(5);
  });

  it('falls back to the main thread when the worker never signals ready', async () => {
    using manager = new ComputeManager();
    const result = manager.evaluate('2+3');
    await vi.advanceTimersByTimeAsync(5000);
    await expect(result).resolves.toBe(5);
    expect(lastWorker().terminated).toBe(true);
  });

  it('routes requests through a ready worker', async () => {
    using manager = new ComputeManager();
    lastWorker().emit({ type: 'ready' });
    const result = manager.evaluate('2+3');
    await vi.advanceTimersByTimeAsync(0);
    const request = lastWorker().posted[0] as { id: string; type: string };
    expect(request.type).toBe('evaluate');
    lastWorker().emit({ id: request.id, type: 'success', result: 42 });
    await expect(result).resolves.toBe(42);
  });

  it('terminates and respawns the worker when an evaluation times out', async () => {
    using manager = new ComputeManager();
    const first = lastWorker();
    first.emit({ type: 'ready' });
    const result = manager.evaluate('loop');
    const rejection = expect(result).rejects.toThrow('Computation timeout');
    await vi.advanceTimersByTimeAsync(10000);
    await rejection;
    expect(first.terminated).toBe(true);

    await vi.advanceTimersByTimeAsync(100);
    expect(FakeWorker.instances).toHaveLength(2);
  });

  it('stops restarting after repeated crashes and computes on the main thread', async () => {
    using manager = new ComputeManager();
    const early = manager.evaluate('2+3');
    for (let crash = 0; crash < 4; crash++) {
      lastWorker().fail();
      await vi.advanceTimersByTimeAsync(1000);
    }
    // Initial worker plus three restarts; the fourth crash is not restarted.
    expect(FakeWorker.instances).toHaveLength(4);
    await expect(manager.evaluate('2+3')).resolves.toBe(5);
    await expect(early).resolves.toBe(5);
  });

  it('a request issued before a pre-ready crash is served by the respawned worker', async () => {
    using manager = new ComputeManager();
    const result = manager.evaluate('2+3');
    await vi.advanceTimersByTimeAsync(0);
    lastWorker().fail();
    await vi.advanceTimersByTimeAsync(100);
    lastWorker().emit({ type: 'ready' });
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeWorker.instances).toHaveLength(2);
    const request = lastWorker().posted[0] as { id: string };
    lastWorker().emit({ id: request.id, type: 'success', result: 42 });
    await expect(result).resolves.toBe(42);
  });

  it('rejects pending requests when terminated', async () => {
    const manager = new ComputeManager();
    lastWorker().emit({ type: 'ready' });
    const result = manager.evaluate('2+3');
    const rejection = expect(result).rejects.toThrow('Worker terminated');
    await vi.advanceTimersByTimeAsync(0);
    manager.terminate();
    await rejection;
  });
});
