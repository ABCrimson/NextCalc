/**
 * Helpers of the Activity cleanup tests (`*.activity.test.tsx`, spec 6.6 A2). Each test renders a module under
 * `<Activity mode="visible">`, hides it, and reads what the module left running. A test that calls `queueFrames`
 * or `trackListeners(window)` restores the globals with `afterEach(() => { vi.unstubAllGlobals(); })`, because
 * the web project's `restoreMocks` restores spies and leaves stubbed globals in place.
 */
import { vi } from 'vitest';

export type FrameQueue = {
  /** Queued frames; with `name`, only those whose callback has that function name (motion queues its own). */
  queued: (name?: string) => number;
  /** Runs each queued frame once; a loop queues its next frame from inside its callback. */
  step: (now?: number) => void;
};

/**
 * Replaces requestAnimationFrame with a queue the test reads: a frame still queued after the hide is a frame the
 * component did not cancel. happy-dom's own frames run on timers a test cannot inspect. Vitest's happy-dom
 * environment makes `window` the global object and `vi.stubGlobal` defines the value on `globalThis`, so one stub
 * covers both `requestAnimationFrame(...)` and `window.requestAnimationFrame(...)`. It records only the frames
 * requested after the call, so a test calls it before its first render.
 */
export function queueFrames(): FrameQueue {
  const queued = new Map<number, FrameRequestCallback>();
  let lastId = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    lastId += 1;
    queued.set(lastId, callback);
    return lastId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queued.delete(id);
  });
  return {
    queued: (name) =>
      name === undefined
        ? queued.size
        : [...queued.values()].filter((callback) => callback.name === name).length,
    step(now = 16) {
      const due = [...queued.values()];
      queued.clear();
      for (const callback of due) callback(now);
    },
  };
}

export type ListenerLedger = {
  /** Live listeners of `type`; with `where`, only those whose target it accepts. */
  count: (type: string, where?: (target: EventTarget) => boolean) => number;
};

type LiveListener = {
  target: EventTarget;
  type: string;
  listener: EventListenerOrEventListenerObject;
  capture: boolean;
};

/**
 * Counts the listeners added through `host` and not yet removed, keyed as the DOM keys them (type, listener,
 * capture flag), so a re-add after a removal is one listener and the count after a hide is exactly what the
 * component failed to remove. `host` is an instance such as `document`, or a prototype such as
 * `HTMLCanvasElement.prototype` that elements inherit. It records only the listeners added after the call, so a
 * test calls it before its first render; removing a listener it never saw changes no count.
 */
export function trackListeners(host: EventTarget): ListenerLedger {
  const live: LiveListener[] = [];
  const add = host.addEventListener;
  const remove = host.removeEventListener;
  const captureOf = (options?: boolean | EventListenerOptions) =>
    typeof options === 'boolean' ? options : options?.capture === true;
  const indexOf = (target: EventTarget, type: string, listener: unknown, capture: boolean) =>
    live.findIndex(
      (entry) =>
        entry.target === target &&
        entry.type === type &&
        entry.listener === listener &&
        entry.capture === capture,
    );
  function tracedAdd(
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) {
    const capture = captureOf(options);
    if (listener !== null && indexOf(this, type, listener, capture) === -1) {
      live.push({ target: this, type, listener, capture });
    }
    add.call(this, type, listener, options);
  }
  function tracedRemove(
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ) {
    const at = indexOf(this, type, listener, captureOf(options));
    if (at !== -1) live.splice(at, 1);
    remove.call(this, type, listener, options);
  }
  if (host === window) {
    // Vitest's happy-dom environment defines window's members as getters on the global object (populateGlobal), so
    // the ledger replaces them with vi.stubGlobal, which vi.unstubAllGlobals() undoes.
    vi.stubGlobal('addEventListener', tracedAdd);
    vi.stubGlobal('removeEventListener', tracedRemove);
  } else {
    vi.spyOn(host, 'addEventListener').mockImplementation(tracedAdd);
    vi.spyOn(host, 'removeEventListener').mockImplementation(tracedRemove);
  }
  return {
    count: (type, where = () => true) =>
      live.filter((entry) => entry.type === type && where(entry.target)).length,
  };
}

/**
 * The MediaQueryList objects of test/setup.ts's matchMedia mock that had a listener added: the queries the module
 * watches. Each carries its own addEventListener and removeEventListener spies. The mock's call history starts
 * empty in every test (the web project's `mockReset`), so a test may read it at any point of the case.
 */
export function watchedQueries(): MediaQueryList[] {
  return vi
    .mocked(window.matchMedia)
    .mock.results.flatMap((result) =>
      result.type === 'return' && vi.mocked(result.value.addEventListener).mock.calls.length > 0
        ? [result.value]
        : [],
    );
}

/** True when every watched query had each listener it was given removed again. */
export function everyWatchReleased(): boolean {
  return watchedQueries().every((query) => {
    const added = vi.mocked(query.addEventListener).mock.calls.map(([, listener]) => listener);
    const removed = vi.mocked(query.removeEventListener).mock.calls.map(([, listener]) => listener);
    return added.every((listener) => removed.includes(listener));
  });
}
