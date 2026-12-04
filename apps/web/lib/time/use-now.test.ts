import { Activity, act, createElement, type ReactNode } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW_TICK_MS, useNow } from './use-now';

const NOON = '2026-11-19T12:00:00.000Z';
const FIVE_PAST = '2026-11-19T12:05:00.000Z';

/** Every value a Probe rendered, in order; `null` is the string 'null'. */
const seen: string[] = [];
/** Every Date object a Probe rendered, for identity checks. */
const dates: (Date | null)[] = [];
const roots: Root[] = [];
const containers: HTMLElement[] = [];

function Probe({ label }: { readonly label?: string }) {
  const now = useNow();
  const text = now?.toISOString() ?? 'null';
  seen.push(text);
  dates.push(now);
  return createElement('span', { 'data-label': label }, text);
}

function mount(): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  containers.push(container);
  return container;
}

async function render(node: ReactNode): Promise<{ root: Root; container: HTMLElement }> {
  const container = mount();
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(node);
  });
  return { root, container };
}

describe('useNow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOON));
    seen.length = 0;
    dates.length = 0;
  });

  afterEach(async () => {
    await act(async () => {
      for (const root of roots.splice(0)) root.unmount();
    });
    for (const container of containers.splice(0)) container.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('is null on the server, hydrates without a mismatch, then reads the clock', async () => {
    const html = renderToString(createElement(Probe));
    expect(html).toContain('null');
    const container = mount();
    container.innerHTML = html;
    const errors: unknown[] = [];
    await act(async () => {
      roots.push(
        hydrateRoot(container, createElement(Probe), {
          onRecoverableError: (error) => errors.push(error),
        }),
      );
    });
    expect(errors).toEqual([]);
    expect(container.textContent).toBe(NOON);
  });

  it('returns the system time after a client mount', async () => {
    const { container } = await render(createElement(Probe));
    expect(container.textContent).toBe(NOON);
  });

  it('returns the same Date object between ticks', async () => {
    const { root } = await render(createElement(Probe, { label: 'a' }));
    await act(async () => {
      root.render(createElement(Probe, { label: 'b' }));
    });
    await act(async () => {
      root.render(createElement(Probe, { label: 'c' }));
    });
    const [first, second, third] = dates.slice(-3);
    expect(first).toBeInstanceOf(Date);
    expect(second).toBe(first);
    expect(third).toBe(first);
  });

  it('gives a new Date after NOW_TICK_MS', async () => {
    const { container } = await render(createElement(Probe));
    const before = dates.at(-1);
    await act(async () => {
      vi.advanceTimersByTime(NOW_TICK_MS);
    });
    expect(container.textContent).toBe('2026-11-19T12:01:00.000Z');
    expect(dates.at(-1)).not.toBe(before);
  });

  it('starts one interval for two subscribers', async () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    await render(createElement('div', null, createElement(Probe), createElement(Probe)));
    const ours = setIntervalSpy.mock.calls.filter((call) => call[1] === NOW_TICK_MS);
    expect(ours).toHaveLength(1);
  });

  it('stops the timer and keeps the last time, then refreshes on resubscribe', async () => {
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
    const { root } = await render(createElement(Probe));
    await act(async () => {
      root.unmount();
    });
    roots.splice(roots.indexOf(root), 1);
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date(FIVE_PAST));
    seen.length = 0;
    const { container } = await render(createElement(Probe));
    expect(seen).toEqual([NOON, FIVE_PAST]);
    expect(container.textContent).toBe(FIVE_PAST);
  });

  it('shows the kept time, never null, when Activity shows a page again', async () => {
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
    const page = (mode: 'visible' | 'hidden') =>
      createElement(Activity, {
        mode,
        children: [
          createElement(Probe, { key: 'a', label: 'a' }),
          createElement(Probe, { key: 'b', label: 'b' }),
        ],
      });
    const { root, container } = await render(page('visible'));
    expect(container.textContent).toBe(NOON + NOON);
    await act(async () => {
      root.render(page('hidden'));
    });
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date(FIVE_PAST));
    seen.length = 0;
    await act(async () => {
      root.render(page('visible'));
    });
    expect(seen).not.toContain('null');
    expect(seen.length).toBeGreaterThan(0);
    expect(container.textContent).toBe(FIVE_PAST + FIVE_PAST);
  });
});
