/** The one token probe of ruling 98 (E15): tokens to the rgb form, re-resolved on scheme change. */
import { parseColor, rgbaToString } from '@nextcalc/plot-engine';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { plexMono, plexSans } from '@/styles/fonts';
import { PLOT_TOKENS, readPlotTheme, usePlotTheme } from './plot-theme';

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
});
