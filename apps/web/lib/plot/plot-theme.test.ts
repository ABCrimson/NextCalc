/**
 * The one token probe of ruling 98 (E15): tokens to the rgb form, re-resolved on scheme change;
 * under forced colours the system colours of ruling 144 a, re-resolved when forced colours change.
 */
import { parseColor, rgbaToString } from '@nextcalc/plot-engine';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DARK_QUERY } from '@/lib/theme-constants';
import { plexMono, plexSans } from '@/styles/fonts';
import { FORCED_COLORS_QUERY, PLOT_TOKENS, readPlotTheme, usePlotTheme } from './plot-theme';

const FONTS = { sans: 'Plex Sans, sans-serif', mono: 'Plex Mono, monospace' };

/** getComputedStyle by the token the probe holds (`color: var(<token>)`) and the `<html>` scheme. */
function stubComputed(colourOf: (token: string, scheme: string) => string) {
  return vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
    if (!(element instanceof HTMLElement)) throw new Error('readPlotTheme probes an HTMLElement');
    const declared = element.style.color;
    const token = /var\((--[a-z0-9-]+)\)/.exec(declared)?.[1] ?? '';
    const scheme = document.documentElement.getAttribute('data-theme') ?? 'light';
    return { color: colourOf(token, scheme) } as CSSStyleDeclaration;
  });
}

/** A system colour the stubbed getComputedStyle hands back for a keyword set as the probe's colour. */
const SYSTEM: Readonly<Record<string, string>> = {
  Canvas: 'rgb(255, 255, 255)',
  CanvasText: 'rgb(0, 0, 0)',
  GrayText: 'rgb(109, 109, 109)',
  LinkText: 'rgb(0, 0, 238)',
};

/**
 * happy-dom drops a system colour keyword set as `color` (it parses none), so the forced-colours
 * cases give every element a plain style record that keeps the colour the probe was asked for, and
 * a getComputedStyle that answers from it: a token's own colour, else the keyword's system colour.
 */
function stubDeclaredStyle(tokenColour: (token: string) => string | undefined) {
  const declared: string[] = [];
  const styles = new WeakMap<HTMLElement, Record<string, string>>();
  const record = (element: HTMLElement): Record<string, string> => {
    const style = styles.get(element) ?? {};
    styles.set(element, style);
    return style;
  };
  vi.spyOn(HTMLElement.prototype, 'style', 'get').mockImplementation(function (this: HTMLElement) {
    const style = record(this);
    // A Proxy that records each colour assigned; readPlotTheme only assigns and reads plain
    // properties, so the record stands in for a CSSStyleDeclaration (the cast says so).
    return new Proxy(style, {
      set(target, key, value) {
        if (typeof key === 'string' && typeof value === 'string') {
          target[key] = value;
          if (key === 'color') declared.push(value);
        }
        return true;
      },
    }) as unknown as CSSStyleDeclaration;
  });
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
    if (!(element instanceof HTMLElement)) throw new Error('readPlotTheme probes an HTMLElement');
    const colour = record(element)['color'] ?? '';
    const token = /var\((--[a-z0-9-]+)\)/.exec(colour)?.[1];
    const resolved = token === undefined ? SYSTEM[colour] : tokenColour(token);
    // The stub hands back only the one property readPlotTheme reads.
    return { color: resolved ?? 'rgb(1, 2, 3)' } as CSSStyleDeclaration;
  });
  return declared;
}

/**
 * matchMedia as test/setup.ts mocks it, except that `(forced-colors: active)` matches while
 * `forced()` is true; `fire()` runs the change listeners added for that query.
 */
function stubForcedColours(forced: () => boolean) {
  const changes = new Set<EventListenerOrEventListenerObject>();
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: query === FORCED_COLORS_QUERY && forced(),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
      if (query === FORCED_COLORS_QUERY) changes.add(listener);
    },
    removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
      changes.delete(listener);
    },
    dispatchEvent: vi.fn(() => true),
  }));
  return {
    listening: () => changes.size,
    fire: () => {
      const event = new Event('change');
      for (const listener of changes) {
        if (typeof listener === 'function') listener(event);
        else listener.handleEvent(event);
      }
    },
  };
}

beforeEach(() => {
  document.documentElement.setAttribute('data-theme', 'light');
});
afterEach(() => {
  cleanup();
  document.documentElement.setAttribute('data-theme', 'light');
  Reflect.deleteProperty(document, 'fonts');
});

describe('readPlotTheme', () => {
  it('reads every token through one probe and returns the rgb form parseColor reads', () => {
    stubComputed((token) =>
      token === PLOT_TOKENS.paper
        ? 'oklch(0.985 0.004 95)'
        : token.startsWith('--color-series-')
          ? `rgb(${token.slice(-1)}0, 0, 0)`
          : 'rgb(1, 2, 3)',
    );
    const host = document.createElement('div');
    document.body.append(host);
    const theme = readPlotTheme(host, FONTS);
    expect(theme.paper).toBe(rgbaToString(parseColor('oklch(0.985 0.004 95)')));
    expect(theme.paper.startsWith('rgb')).toBe(true);
    expect(theme.grid).toBe('rgb(1, 2, 3)');
    expect(theme.gridMajor).toBe('rgb(1, 2, 3)');
    expect(theme.axisInk).toBe('rgb(1, 2, 3)');
    expect(theme.labelInk).toBe('rgb(1, 2, 3)');
    expect(theme.series).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => `rgb(${n}0, 0, 0)`));
    expect(theme.fonts).toBe(FONTS);
    expect(theme.scheme).toBe('light');
    expect(host.children).toHaveLength(0); // the probe is removed
    host.remove();
  });

  it('paints a colour parseColor cannot read on a 1x1 canvas and reads it back', () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    stubComputed(() => 'color(display-p3 1 0 0)');
    const fake = {
      fillStyle: '',
      fillRect: vi.fn(),
      getImageData: vi.fn(() => ({ data: Uint8ClampedArray.of(255, 0, 0, 255) })),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fake as never);
    const theme = readPlotTheme(document.body, FONTS);
    expect(theme.paper).toBe('rgb(255, 0, 0)');
    expect(fake.fillRect).toHaveBeenCalledWith(0, 0, 1, 1);
    vi.unstubAllGlobals();
  });

  it('reads each token, not the one before it, when every element transitions colour (reduced motion)', () => {
    // globals.css under prefers-reduced-motion gives every element `transition-duration: 0.01ms`, and
    // `transition-property` defaults to `all`: a colour change then starts a transition, and
    // getComputedStyle returns its start value (the colour computed before the change) until it ends.
    // The stub models that for a probe whose inline transition-property is not `none`.
    const started = new WeakMap<Element, string>();
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
      if (!(element instanceof HTMLElement)) throw new Error('readPlotTheme probes an HTMLElement');
      const style = element.style;
      const token = /var\((--[a-z0-9-]+)\)/.exec(style.color)?.[1] ?? '';
      const own = token === PLOT_TOKENS.paper ? 'rgb(250, 250, 247)' : 'rgb(1, 2, 3)';
      const previous = started.get(element);
      const colour = previous !== undefined && style.transitionProperty !== 'none' ? previous : own;
      started.set(element, colour);
      // The stub hands back only the one property readPlotTheme reads.
      return { color: colour } as CSSStyleDeclaration;
    });
    const theme = readPlotTheme(document.body, FONTS);
    expect(theme.paper).toBe('rgb(250, 250, 247)');
    expect(theme.grid).toBe('rgb(1, 2, 3)');
    expect(theme.axisInk).toBe('rgb(1, 2, 3)');
    expect(theme.series[0]).toBe('rgb(1, 2, 3)');
  });

  it('reads the dark scheme from the <html> attribute lib/theme.ts paints', () => {
    stubComputed(() => 'rgb(0, 0, 0)');
    document.documentElement.setAttribute('data-theme', 'dark');
    expect(readPlotTheme(document.body, FONTS).scheme).toBe('dark');
  });

  it('asks the probe for the system colours, not the tokens, under forced colours (ruling 144 a)', () => {
    // Under forced colours the browser forces the probe's `color` to CanvasText, so every token,
    // the paper included, would read as one colour and the canvas would be drawn blank.
    stubForcedColours(() => true);
    const declared = stubDeclaredStyle(() => 'rgb(1, 2, 3)');
    const theme = readPlotTheme(document.body, FONTS);
    expect(declared).toEqual([
      'Canvas',
      'GrayText',
      'GrayText',
      'CanvasText',
      'CanvasText',
      ...Array<string>(4).fill('CanvasText'),
      ...Array<string>(4).fill('LinkText'),
    ]);
    expect(theme.paper).toBe('rgb(255, 255, 255)');
    expect(theme.grid).toBe('rgb(109, 109, 109)');
    expect(theme.gridMajor).toBe('rgb(109, 109, 109)');
    expect(theme.axisInk).toBe('rgb(0, 0, 0)');
    expect(theme.labelInk).toBe('rgb(0, 0, 0)');
    expect(theme.series).toEqual([
      ...Array<string>(4).fill('rgb(0, 0, 0)'),
      ...Array<string>(4).fill('rgb(0, 0, 238)'),
    ]);
    // The series that share a dash pattern (spec 5.6: 1/8, 2/7, 3/6, 4/5) differ in colour.
    for (const [a, b] of [
      [0, 7],
      [1, 6],
      [2, 5],
      [3, 4],
    ] as const) {
      expect(theme.series[a]).not.toBe(theme.series[b]);
    }
    expect(theme.fonts).toBe(FONTS);
  });
});

describe('usePlotTheme', () => {
  it('is null before mount (the server snapshot)', () => {
    function Probe() {
      return createElement('span', null, usePlotTheme() === null ? 'none' : 'theme');
    }
    expect(renderToString(createElement(Probe))).toBe('<span>none</span>');
  });

  it('re-resolves when the scheme attribute flips, without a reload (acceptance 9)', async () => {
    stubComputed((token, scheme) =>
      token === PLOT_TOKENS.paper
        ? scheme === 'dark'
          ? 'rgb(20, 22, 30)'
          : 'rgb(250, 250, 248)'
        : 'rgb(0, 0, 0)',
    );
    const { result, unmount } = renderHook(() => usePlotTheme());
    await waitFor(() => expect(result.current?.paper).toBe('rgb(250, 250, 248)'));
    expect(result.current?.fonts).toEqual({
      sans: plexSans.style.fontFamily,
      mono: plexMono.style.fontFamily,
    });
    act(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await waitFor(() => expect(result.current?.paper).toBe('rgb(20, 22, 30)'));
    expect(result.current?.scheme).toBe('dark');
    unmount();
  });

  it('re-resolves once document.fonts.ready settles (carry A4)', async () => {
    let settle: () => void = () => {};
    const ready = new Promise<void>((resolve) => {
      settle = resolve;
    });
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready } });
    let paper = 'rgb(1, 1, 1)';
    stubComputed((token) => (token === PLOT_TOKENS.paper ? paper : 'rgb(0, 0, 0)'));
    const { result, unmount } = renderHook(() => usePlotTheme());
    await waitFor(() => expect(result.current?.paper).toBe('rgb(1, 1, 1)'));
    paper = 'rgb(2, 2, 2)';
    await act(async () => {
      settle();
      await ready;
    });
    await waitFor(() => expect(result.current?.paper).toBe('rgb(2, 2, 2)'));
    unmount();
  });

  it('keeps the same snapshot object when a scheme event resolves the same colours', async () => {
    const spy = stubComputed(() => 'rgb(9, 9, 9)');
    const { result, unmount } = renderHook(() => usePlotTheme());
    await waitFor(() => expect(result.current).not.toBeNull());
    const first = result.current;
    const reads = spy.mock.calls.length;
    act(() => {
      document.documentElement.setAttribute('data-theme', 'light'); // same value: a mutation, no change
    });
    await waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(reads));
    expect(result.current).toBe(first);
    unmount();
  });

  it('re-resolves when (forced-colors: active) starts and stops matching, without a reload', async () => {
    let forced = false;
    const media = stubForcedColours(() => forced);
    stubDeclaredStyle((token) => (token === PLOT_TOKENS.paper ? 'rgb(250, 250, 248)' : undefined));
    const { result, unmount } = renderHook(() => usePlotTheme());
    await waitFor(() => expect(result.current?.paper).toBe('rgb(250, 250, 248)'));
    expect(media.listening()).toBe(1);
    forced = true;
    act(() => media.fire());
    await waitFor(() => expect(result.current?.paper).toBe('rgb(255, 255, 255)'));
    expect(result.current?.series[4]).toBe('rgb(0, 0, 238)');
    forced = false;
    act(() => media.fire());
    await waitFor(() => expect(result.current?.paper).toBe('rgb(250, 250, 248)'));
    unmount();
    expect(media.listening()).toBe(0);
  });

  it('releases the scheme listener, the forced-colours listener and the data-theme observer on unmount', async () => {
    const changes = new Map<string, Set<unknown>>();
    const registered = (query: string) => changes.get(query)?.size;
    vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_type: string, listener: unknown) => {
        changes.set(query, (changes.get(query) ?? new Set()).add(listener));
      },
      removeEventListener: (_type: string, listener: unknown) => {
        changes.get(query)?.delete(listener);
      },
      dispatchEvent: vi.fn(() => true),
    }));
    stubComputed(() => 'rgb(1, 2, 3)');
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const { result, unmount } = renderHook(() => usePlotTheme());
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(registered(DARK_QUERY)).toBe(1);
    expect(registered(FORCED_COLORS_QUERY)).toBe(1);
    // waitFor's own observer also disconnects, so count the delta across the unmount.
    const before = disconnect.mock.calls.length;
    unmount();
    expect(registered(DARK_QUERY)).toBe(0);
    expect(registered(FORCED_COLORS_QUERY)).toBe(0);
    expect(disconnect.mock.calls.length - before).toBe(1);
  });
});
