/**
 * Tests for color utilities
 * @module utils/color.test
 */

import { Color as ThreeColor } from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  getColorFromMap,
  interpolateColor,
  parseColor,
  type RGBA,
  rgbaToHex,
  rgbaToString,
} from './color';

describe('Color Utilities', () => {
  describe('parseColor', () => {
    it('should parse hex colors correctly', () => {
      expect(parseColor('#ff0000')).toEqual({ r: 1, g: 0, b: 0, a: 1 });
      expect(parseColor('#00ff00')).toEqual({ r: 0, g: 1, b: 0, a: 1 });
      expect(parseColor('#0000ff')).toEqual({ r: 0, g: 0, b: 1, a: 1 });
    });

    it('should parse short hex colors', () => {
      expect(parseColor('#f00')).toEqual({ r: 1, g: 0, b: 0, a: 1 });
    });

    it('should parse hex colors with alpha', () => {
      const result = parseColor('#ff0000ff');
      expect(result.r).toBe(1);
      expect(result.g).toBe(0);
      expect(result.b).toBe(0);
      expect(result.a).toBe(1);
    });

    it('should parse RGB colors', () => {
      expect(parseColor('rgb(255, 0, 0)')).toEqual({ r: 1, g: 0, b: 0, a: 1 });
    });

    it('should parse RGBA colors', () => {
      expect(parseColor('rgba(255, 0, 0, 0.5)')).toEqual({ r: 1, g: 0, b: 0, a: 0.5 });
    });

    it('should parse named colors', () => {
      expect(parseColor('red')).toEqual({ r: 1, g: 0, b: 0, a: 1 });
      expect(parseColor('blue')).toEqual({ r: 0, g: 0, b: 1, a: 1 });
    });

    it('should parse object colors', () => {
      expect(parseColor({ r: 255, g: 128, b: 0 })).toEqual({
        r: 1,
        g: 128 / 255,
        b: 0,
        a: 1,
      });
    });
  });

  describe('parseColor — CSS Color 4 syntaxes', () => {
    /** Asserts channel-wise closeness (0–1 range) to an expected RGBA. */
    const expectRGBA = (actual: RGBA, expected: RGBA, digits = 3) => {
      expect(actual.r).toBeCloseTo(expected.r, digits);
      expect(actual.g).toBeCloseTo(expected.g, digits);
      expect(actual.b).toBeCloseTo(expected.b, digits);
      expect(actual.a).toBeCloseTo(expected.a, digits);
    };

    it('parses #RGBA shorthand', () => {
      expect(parseColor('#f008')).toEqual({ r: 1, g: 0, b: 0, a: 0x88 / 255 });
    });

    it('parses space-separated rgb() with a slash alpha and percentages', () => {
      expect(parseColor('rgb(255 0 0 / 50%)')).toEqual({ r: 1, g: 0, b: 0, a: 0.5 });
      expect(parseColor('rgb(100% 50% 0%)')).toEqual({ r: 1, g: 0.5, b: 0, a: 1 });
      expect(parseColor('rgba(0 0 255 / 0.25)')).toEqual({ r: 0, g: 0, b: 1, a: 0.25 });
    });

    it('parses hsl() in legacy and modern syntax (CSS Color 4 §7 reference values)', () => {
      expectRGBA(parseColor('hsl(0, 100%, 50%)'), { r: 1, g: 0, b: 0, a: 1 });
      // hsl(120 100% 25%) is the CSS keyword `green` (#008000)
      expectRGBA(parseColor('hsl(120 100% 25%)'), { r: 0, g: 128 / 255, b: 0, a: 1 }, 2);
      expectRGBA(parseColor('hsla(240deg 100% 50% / 0.5)'), { r: 0, g: 0, b: 1, a: 0.5 });
      expectRGBA(parseColor('hsl(0.5turn 100% 50%)'), { r: 0, g: 1, b: 1, a: 1 });
    });

    it('parses hwb()', () => {
      expectRGBA(parseColor('hwb(0 0% 0%)'), { r: 1, g: 0, b: 0, a: 1 });
      expectRGBA(parseColor('hwb(0 60% 60%)'), { r: 0.5, g: 0.5, b: 0.5, a: 1 });
    });

    it('parses oklch()/oklab(): spec reference red and achromatic end points', () => {
      // CSS Color 4 §8: oklch(62.8% 0.2577 29.23) is sRGB red
      expectRGBA(parseColor('oklch(62.8% 0.2577 29.23)'), { r: 1, g: 0, b: 0, a: 1 }, 2);
      expectRGBA(parseColor('oklab(1 0 0)'), { r: 1, g: 1, b: 1, a: 1 });
      expectRGBA(parseColor('oklch(0% 0 0 / 40%)'), { r: 0, g: 0, b: 0, a: 0.4 });
    });

    it('oklab() inverts Ottosson’s published linear-sRGB → OKLab transform', () => {
      // Independent forward transform (Björn Ottosson, "A perceptual color
      // space for image processing", 2020) applied to an arbitrary sRGB colour
      const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      const [r, g, b] = [0.2, 0.6, 0.9].map(toLinear) as [number, number, number];
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
      const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
      const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
      const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

      expectRGBA(parseColor(`oklab(${L} ${A} ${B})`), { r: 0.2, g: 0.6, b: 0.9, a: 1 }, 6);
      const C = Math.hypot(A, B);
      const h = (Math.atan2(B, A) * 180) / Math.PI;
      expectRGBA(parseColor(`oklch(${L} ${C} ${h}deg)`), { r: 0.2, g: 0.6, b: 0.9, a: 1 }, 6);
    });

    it('parses color(srgb …) and color(srgb-linear …)', () => {
      expectRGBA(parseColor('color(srgb 1 0.5 0 / 0.5)'), { r: 1, g: 0.5, b: 0, a: 0.5 });
      expectRGBA(parseColor('color(srgb-linear 0.214041 0 1)'), { r: 0.5, g: 0, b: 1, a: 1 });
    });

    it('parses transparent and is case- and whitespace-insensitive', () => {
      expect(parseColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
      expect(parseColor('  RED ')).toEqual({ r: 1, g: 0, b: 0, a: 1 });
    });

    it('knows every CSS named colour (cross-checked against three.js Color.NAMES)', () => {
      const names = Object.entries(ThreeColor.NAMES);
      expect(names).toHaveLength(148);
      for (const [name, hex] of names) {
        const expected = {
          r: ((hex >> 16) & 0xff) / 255,
          g: ((hex >> 8) & 0xff) / 255,
          b: (hex & 0xff) / 255,
          a: 1,
        };
        expect(parseColor(name), name).toEqual(expected);
      }
    });

    it('never throws mid-frame: an unparseable colour warns once and falls back', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(parseColor('not-a-colour(1 2 3)')).toEqual({ r: 0.5, g: 0.5, b: 0.5, a: 1 });
      expect(parseColor('not-a-colour(1 2 3)')).toEqual({ r: 0.5, g: 0.5, b: 0.5, a: 1 });
      expect(parseColor('#12', { r: 1, g: 1, b: 1, a: 1 })).toEqual({ r: 1, g: 1, b: 1, a: 1 });
      expect(warn).toHaveBeenCalledTimes(2);
    });

    it('resolves syntaxes it does not parse itself through a 2D canvas when one exists', () => {
      const fillRect = vi.fn();
      class FakeOffscreenCanvas {
        getContext() {
          let style = '#000000';
          return {
            get fillStyle() {
              return style;
            },
            set fillStyle(value: string) {
              if (value.startsWith('lab(') || value.startsWith('#')) style = value;
            },
            clearRect: vi.fn(),
            fillRect,
            getImageData: () => ({ data: new Uint8ClampedArray([255, 0, 0, 255]) }),
          };
        }
      }
      vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
      try {
        expect(parseColor('lab(54.29% 80.8 69.89)')).toEqual({ r: 1, g: 0, b: 0, a: 1 });
        expect(fillRect).toHaveBeenCalledOnce();
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('rgbaToString', () => {
    it('should convert RGBA to string', () => {
      expect(rgbaToString({ r: 1, g: 0, b: 0, a: 1 })).toBe('rgb(255, 0, 0)');
      expect(rgbaToString({ r: 1, g: 0, b: 0, a: 0.5 })).toBe('rgba(255, 0, 0, 0.5)');
    });
  });

  describe('rgbaToHex', () => {
    it('should convert RGBA to hex', () => {
      expect(rgbaToHex({ r: 1, g: 0, b: 0, a: 1 })).toBe('#ff0000');
      expect(rgbaToHex({ r: 0, g: 1, b: 0, a: 1 })).toBe('#00ff00');
    });

    it('should include alpha in hex', () => {
      expect(rgbaToHex({ r: 1, g: 0, b: 0, a: 0.5 })).toBe('#ff000080');
    });
  });

  describe('interpolateColor', () => {
    it('should interpolate between two colors', () => {
      const c1 = '#ff0000'; // red
      const c2 = '#0000ff'; // blue

      const mid = interpolateColor(c1, c2, 0.5);
      expect(mid.r).toBeCloseTo(0.5, 1);
      expect(mid.g).toBeCloseTo(0, 1);
      expect(mid.b).toBeCloseTo(0.5, 1);
    });

    it('should return first color at t=0', () => {
      const result = interpolateColor('#ff0000', '#0000ff', 0);
      expect(result.r).toBe(1);
      expect(result.g).toBe(0);
      expect(result.b).toBe(0);
    });

    it('should return second color at t=1', () => {
      const result = interpolateColor('#ff0000', '#0000ff', 1);
      expect(result.r).toBe(0);
      expect(result.g).toBe(0);
      expect(result.b).toBe(1);
    });
  });

  describe('getColorFromMap', () => {
    it('should return colors from viridis map', () => {
      const color1 = getColorFromMap('viridis', 0);
      const color2 = getColorFromMap('viridis', 0.5);
      const color3 = getColorFromMap('viridis', 1);

      expect(color1.r).toBeLessThan(color3.r);
      expect([color1, color2, color3].every((c) => c.r >= 0 && c.r <= 1)).toBe(true);
    });

    it('should clamp values to [0, 1]', () => {
      expect(() => getColorFromMap('viridis', -0.5)).not.toThrow();
      expect(() => getColorFromMap('viridis', 1.5)).not.toThrow();
    });
  });
});
