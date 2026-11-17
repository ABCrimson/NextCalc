/**
 * SurfaceEditor3D custom-equation tests: the equation is compiled by the math
 * engine (no `new Function` eval sink, which the production CSP forbids), and a
 * bad equation is reported from the memoised compile result, not by a state
 * update during render.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compileSurfaceEquation, SurfaceEditor3D } from './SurfaceEditor3D';

const seenConfigs: Array<{ fn: (x: number, y: number) => number; title?: string }> = [];

vi.mock('./Plot3D', () => ({
  Plot3D: ({ config }: { config: { fn: (x: number, y: number) => number; title?: string } }) => {
    seenConfigs.push(config);
    return null;
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  seenConfigs.length = 0;
});

describe('compileSurfaceEquation', () => {
  it('evaluates x and y through the math engine', () => {
    const { fn, error } = compileSurfaceEquation('sin(sqrt(x*x + y*y))');
    expect(error).toBeNull();
    // Closed form: sin(sqrt(3^2 + 4^2)) = sin(5)
    expect(fn?.(3, 4)).toBeCloseTo(Math.sin(5), 12);
    expect(fn?.(0, 0)).toBe(0);
  });

  it('knows the built-in constants and power operator', () => {
    const { fn, error } = compileSurfaceEquation('x^2 - y^2 + pi');
    expect(error).toBeNull();
    expect(fn?.(2, 1)).toBeCloseTo(3 + Math.PI, 12);
  });

  it('maps domain failures to NaN holes instead of rejecting the surface', () => {
    const { fn, error } = compileSurfaceEquation('sqrt(x)');
    expect(error).toBeNull();
    expect(fn?.(4, 0)).toBe(2);
    expect(Number.isNaN(fn?.(-1, 0))).toBe(true);
  });

  it('rejects JavaScript that is not a math expression', () => {
    const result = compileSurfaceEquation('constructor.constructor("return globalThis")()');
    expect(result.fn).toBeNull();
    expect(result.error).not.toBeNull();
  });

  it('rejects variables other than x and y', () => {
    const result = compileSurfaceEquation('x + q');
    expect(result.fn).toBeNull();
    expect(result.error).toEqual({ kind: 'variables', names: 'q' });
  });
});

describe('SurfaceEditor3D custom equation', () => {
  it('plots the custom equation when the CSP forbids eval', async () => {
    // Production CSP has no 'unsafe-eval': the Function constructor throws.
    vi.stubGlobal(
      'Function',
      vi.fn(() => {
        throw new EvalError('Refused to evaluate a string as JavaScript');
      }),
    );
    const user = userEvent.setup();
    render(<SurfaceEditor3D />);

    await user.click(screen.getByRole('button', { name: 'surfaceEditor.use' }));

    const config = seenConfigs.at(-1);
    expect(config?.title).toBe('surfaceEditor.customSurface');
    expect(config?.fn(3, 4)).toBeCloseTo(Math.sin(5), 12);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a localized error for an invalid equation and falls back to the preset', async () => {
    const user = userEvent.setup();
    render(<SurfaceEditor3D />);

    const input = screen.getByLabelText('surfaceEditor.customEquation');
    await user.clear(input);
    await user.type(input, 'x + q');
    await user.click(screen.getByRole('button', { name: 'surfaceEditor.use' }));

    expect(screen.getByRole('alert')).toHaveTextContent('surfaceEditor.unknownVariables');
    // Sinc preset is the fallback: sinc(0) = 1.
    expect(seenConfigs.at(-1)?.fn(0, 0)).toBe(1);
  });
});

describe('SurfaceEditor3D slider names', () => {
  it('names the resolution slider thumb', () => {
    render(<SurfaceEditor3D />);
    expect(screen.getByRole('slider', { name: 'surfaceEditor.resolution' })).toBeInTheDocument();
  });
});
