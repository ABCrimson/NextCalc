/**
 * Unit tests for arbitrary-model tilde regression (Levenberg-Marquardt)
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { evaluate } from '../parser';
import { buildCannedModel, buildCannedModelSpec, fitModel, parseTildeModel } from './fit';
import { linearRegression } from './regression';

/** Asserts a fit succeeded and narrows the type. */
function expectOk(
  result: ReturnType<typeof fitModel>,
): Extract<ReturnType<typeof fitModel>, { ok: true }> {
  if (!result.ok) {
    throw new Error(`Expected successful fit, got ${result.status}: ${result.message}`);
  }
  return result;
}

describe('parseTildeModel', () => {
  const columns = ['x1', 'y1'];

  it('parses a model with parameters and regressors', () => {
    const parsed = parseTildeModel('y1 ~ a*exp(b*x1)', columns);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.dependent).toBe('y1');
      expect(parsed.parameters).toEqual(['a', 'b']);
      expect(parsed.regressors).toEqual(['x1']);
      expect(parsed.rhsText).toBe('a*exp(b*x1)');
    }
  });

  it('rejects input without a tilde', () => {
    const parsed = parseTildeModel('y1 = a*x1', columns);
    expect(parsed).toMatchObject({ ok: false, code: 'no-tilde' });
  });

  it('rejects input with multiple tildes', () => {
    const parsed = parseTildeModel('y1 ~ a ~ b', columns);
    expect(parsed).toMatchObject({ ok: false, code: 'multiple-tildes' });
  });

  it('rejects a dependent that is not a data column', () => {
    const parsed = parseTildeModel('z ~ a*x1', columns);
    expect(parsed).toMatchObject({ ok: false, code: 'invalid-dependent' });
  });

  it('rejects a dependent that is an expression', () => {
    const parsed = parseTildeModel('2*y1 ~ a*x1', columns);
    expect(parsed).toMatchObject({ ok: false, code: 'invalid-dependent' });
  });

  it('rejects an unparseable right-hand side', () => {
    const parsed = parseTildeModel('y1 ~ a*(x1', columns);
    expect(parsed).toMatchObject({ ok: false, code: 'parse-error' });
  });

  it('rejects a model with no free parameters', () => {
    const parsed = parseTildeModel('y1 ~ x1', columns);
    expect(parsed).toMatchObject({ ok: false, code: 'no-parameters' });
  });

  it('does not treat built-in constants as parameters', () => {
    const parsed = parseTildeModel('y1 ~ a*sin(pi*x1) + b*e', columns);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.parameters).toEqual(['a', 'b']);
    }
  });

  it('rejects a model where a data column name collides with a built-in constant', () => {
    // A column literally named "e" would otherwise be invisible to
    // extractVariables (excluded as the constant Math.E) and silently never
    // become a regressor — the column's actual data would never be used.
    const parsed = parseTildeModel('y1 ~ m*e + b', ['e', 'y1']);
    expect(parsed).toMatchObject({ ok: false, code: 'reserved-name-collision' });
  });
});

describe('buildCannedModel', () => {
  it('emits the exact model string for each family', () => {
    expect(buildCannedModel('linear', 'x1', 'y1')).toBe('y1 ~ m*x1 + b');
    expect(buildCannedModel('quadratic', 'x1', 'y1')).toBe('y1 ~ a*x1^2 + b*x1 + c');
    expect(buildCannedModel('exponential', 'x1', 'y1')).toBe('y1 ~ a*exp(b*x1)');
    expect(buildCannedModel('logarithmic', 'x1', 'y1')).toBe('y1 ~ a + b*ln(x1)');
    expect(buildCannedModel('logistic', 'x1', 'y1')).toBe('y1 ~ L/(1 + exp(-k*(x1 - x0)))');
    expect(buildCannedModel('sinusoidal', 'x1', 'y1')).toBe('y1 ~ a*sin(b*x1 + c) + d');
  });

  it('renames a colliding parameter letter instead of reusing the column name', () => {
    // The y-column renamed to 'b' collides with the linear template's
    // hardcoded intercept letter — parseTildeModel would otherwise silently
    // reclassify 'b' as a regressor bound to the dependent column itself.
    const model = buildCannedModel('linear', 'x1', 'b');
    expect(model).not.toBe('b ~ m*x1 + b');
    const parsed = parseTildeModel(model, ['x1', 'b']);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.dependent).toBe('b');
      expect(parsed.regressors).toEqual(['x1']);
      expect(parsed.parameters).not.toContain('b');
    }
  });

  it('renames a colliding regressor letter (quadratic) instead of reusing the column name', () => {
    // The x-column renamed to 'a' collides with the quadratic template's
    // hardcoded leading-coefficient letter.
    const model = buildCannedModel('quadratic', 'a', 'y1');
    const parsed = parseTildeModel(model, ['a', 'y1']);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.regressors).toEqual(['a']);
      expect(parsed.parameters).toHaveLength(3);
    }
  });
});

describe('fitModel — parameter recovery', () => {
  it('recovers an exact linear fit y = 2x + 1', () => {
    const x1 = [0, 1, 2, 3, 4, 5];
    const y1 = x1.map((x) => 2 * x + 1);
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ m*x1 + b'));
    expect(fit.parameters['m']).toBeCloseTo(2, 8);
    expect(fit.parameters['b']).toBeCloseTo(1, 8);
    expect(fit.r2).toBeCloseTo(1, 8);
    expect(fit.status).toBe('converged');
  });

  it('recovers a quadratic y = 0.5x² − 3x + 2', () => {
    const x1 = [-3, -2, -1, 0, 1, 2, 3, 4];
    const y1 = x1.map((x) => 0.5 * x ** 2 - 3 * x + 2);
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ a*x1^2 + b*x1 + c'));
    expect(fit.parameters['a']).toBeCloseTo(0.5, 6);
    expect(fit.parameters['b']).toBeCloseTo(-3, 6);
    expect(fit.parameters['c']).toBeCloseTo(2, 6);
    expect(fit.status).toBe('converged');
  });

  it('recovers an exponential y = 3·e^(0.5x)', () => {
    const x1 = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
    const y1 = x1.map((x) => 3 * Math.exp(0.5 * x));
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ a*exp(b*x1)'));
    expect(fit.parameters['a']).toBeCloseTo(3, 6);
    expect(fit.parameters['b']).toBeCloseTo(0.5, 6);
    expect(fit.r2).toBeCloseTo(1, 8);
    expect(fit.status).toBe('converged');
  });

  it('recovers a logarithmic y = 1.5 + 2·ln(x)', () => {
    const x1 = [0.5, 1, 2, 3, 5, 8, 13];
    const y1 = x1.map((x) => 1.5 + 2 * Math.log(x));
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ a + b*ln(x1)'));
    expect(fit.parameters['a']).toBeCloseTo(1.5, 6);
    expect(fit.parameters['b']).toBeCloseTo(2, 6);
    expect(fit.status).toBe('converged');
  });

  it('recovers a logistic L=10, k=1.2, x0=2', () => {
    const x1 = Array.from({ length: 25 }, (_, i) => -4 + i * 0.5);
    const y1 = x1.map((x) => 10 / (1 + Math.exp(-1.2 * (x - 2))));
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ L/(1 + exp(-k*(x1 - x0)))'));
    expect(fit.parameters['L']).toBeCloseTo(10, 4);
    expect(fit.parameters['k']).toBeCloseTo(1.2, 4);
    expect(fit.parameters['x0']).toBeCloseTo(2, 4);
    expect(fit.status).toBe('converged');
  });

  it('recovers a sinusoid when given an initial guess', () => {
    const x1 = Array.from({ length: 40 }, (_, i) => i * 0.25);
    const y1 = x1.map((x) => 2.5 * Math.sin(1.5 * x + 0.4) + 1);
    const fit = expectOk(
      fitModel({ x1, y1 }, 'y1 ~ a*sin(b*x1 + c) + d', {
        initialGuess: { a: 2, b: 1.4, c: 0.5, d: 0.8 },
      }),
    );
    expect(fit.parameters['a']).toBeCloseTo(2.5, 4);
    expect(fit.parameters['b']).toBeCloseTo(1.5, 4);
    expect(fit.parameters['c']).toBeCloseTo(0.4, 4);
    expect(fit.parameters['d']).toBeCloseTo(1, 4);
    expect(fit.status).toBe('converged');
  });

  it('matches linearRegression on the same data', () => {
    const x1 = [1, 2, 3, 4, 5, 6];
    const y1 = [2.1, 3.9, 6.2, 7.8, 10.1, 11.7];
    const reference = linearRegression(x1, y1);
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ m*x1 + b'));
    expect(fit.parameters['m']).toBeCloseTo(reference.slope, 6);
    expect(fit.parameters['b']).toBeCloseTo(reference.intercept, 6);
    expect(fit.r2).toBeCloseTo(reference.r2, 6);
  });
});

describe('fitModel — hygiene and honest failure', () => {
  it('reports consistent residuals, predictions and rmse', () => {
    const x1 = [1, 2, 3, 4, 5];
    const y1 = [1.9, 4.2, 5.8, 8.1, 9.9];
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ m*x1 + b'));
    expect(fit.residuals).toHaveLength(5);
    expect(fit.predicted).toHaveLength(5);
    expect(fit.rmse).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 5; i++) {
      expect((fit.predicted[i] ?? Number.NaN) + (fit.residuals[i] ?? Number.NaN)).toBeCloseTo(
        y1[i] ?? Number.NaN,
        10,
      );
    }
  });

  it('drops non-finite rows and records a structured warning', () => {
    const x1 = [0, 1, 2, Number.NaN, 4, 5];
    const y1 = [1, 3, 5, 7, Number.POSITIVE_INFINITY, 11];
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ m*x1 + b'));
    expect(fit.residuals).toHaveLength(4);
    expect(fit.warnings).toContainEqual({ code: 'dropped-rows', count: 2 });
    expect(fit.parameters['m']).toBeCloseTo(2, 6);
    expect(fit.parameters['b']).toBeCloseTo(1, 6);
  });

  it('warns instead of silently truncating ragged (unequal-length) columns', () => {
    // y1 has only 3 values against x1's 5 — the two extra x1 rows must be
    // counted as dropped, not silently discarded with an empty warnings list.
    const fit = expectOk(fitModel({ x1: [1, 2, 3, 4, 5], y1: [2, 4, 6] }, 'y1 ~ m*x1 + b'));
    expect(fit.residuals).toHaveLength(3);
    expect(fit.warnings).toContainEqual({ code: 'dropped-rows', count: 2 });
  });

  it('fails with insufficient-data when rows do not exceed parameters', () => {
    const fit = fitModel({ x1: [1, 2], y1: [2, 4] }, 'y1 ~ m*x1 + b');
    expect(fit).toMatchObject({ ok: false, status: 'insufficient-data' });
  });

  it('fails with invalid-model for unparseable input', () => {
    const fit = fitModel({ x1: [1, 2, 3], y1: [1, 2, 3] }, 'y1 a*x1');
    expect(fit).toMatchObject({ ok: false, status: 'invalid-model' });
  });

  it('fails with diverged when the model is not evaluable at the initial guess', () => {
    // ln(x1) is undefined for negative x — every row fails at any parameter value.
    const fit = fitModel({ x1: [-5, -4, -3, -2], y1: [1, 2, 3, 4] }, 'y1 ~ a + b*ln(x1)');
    expect(fit).toMatchObject({ ok: false, status: 'diverged' });
    if (!fit.ok) {
      expect(fit.message).toContain('row');
    }
  });

  it('never returns ok with non-finite parameters on degenerate data', () => {
    const fit = fitModel({ x1: [5, 5, 5, 5, 5], y1: [1, 2, 3, 4, 5] }, 'y1 ~ m*x1 + b');
    if (fit.ok) {
      for (const value of Object.values(fit.parameters)) {
        expect(Number.isFinite(value)).toBe(true);
      }
      expect(Number.isFinite(fit.r2)).toBe(true);
      expect(Number.isFinite(fit.rmse)).toBe(true);
    } else {
      expect(fit.status).toBe('singular');
    }
  });

  it('reports zero-variance r2 = 0 with a warning on constant y', () => {
    const fit = expectOk(fitModel({ x1: [1, 2, 3, 4], y1: [7, 7, 7, 7] }, 'y1 ~ m*x1 + b'));
    expect(fit.r2).toBe(0);
    expect(fit.warnings).toContainEqual({ code: 'zero-variance' });
  });

  it('clamps parameters to bounds and records a warning', () => {
    const x1 = [0, 1, 2, 3, 4, 5];
    const y1 = x1.map((x) => 2 * x);
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ m*x1 + b', { bounds: { m: { max: 1 } } }));
    expect(fit.parameters['m']).toBeLessThanOrEqual(1);
    expect(fit.warnings).toContainEqual({ code: 'bound-hit', name: 'm' });
  });

  it('predict closure matches predicted[] on training rows', () => {
    const x1 = [0, 1, 2, 3, 4];
    const y1 = x1.map((x) => 3 * Math.exp(0.5 * x));
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ a*exp(b*x1)'));
    x1.forEach((x, i) => {
      expect(fit.predict({ x1: x })).toBeCloseTo(fit.predicted[i] ?? Number.NaN, 10);
    });
  });

  it('predict returns NaN outside the model domain instead of throwing', () => {
    const x1 = [1, 2, 3, 4, 5];
    const y1 = x1.map((x) => 1 + 2 * Math.log(x));
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ a + b*ln(x1)'));
    expect(Number.isNaN(fit.predict({ x1: -1 }))).toBe(true);
  });

  it('identifies a well-posed exact fit even at tiny x-magnitudes (e.g. SI meters)', () => {
    // A perfectly determined line whose x-values happen to be tiny in
    // magnitude (e.g. metres instead of micrometres) must not be
    // misclassified as "singular" merely because of the unit choice.
    const x1 = [1e-7, 2e-7, 3e-7, 4e-7, 5e-7];
    const y1 = x1.map((x) => 2e6 * x + 1);
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ m*x1 + b'));
    expect(fit.parameters['m']).toBeCloseTo(2e6, -2);
    expect(fit.parameters['b']).toBeCloseTo(1, 6);
    expect(fit.r2).toBeCloseTo(1, 6);
  });

  it('reports standard errors when the fit is overdetermined', () => {
    const x1 = [1, 2, 3, 4, 5, 6];
    const y1 = [2.1, 3.9, 6.2, 7.8, 10.1, 11.7];
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ m*x1 + b'));
    expect(fit.standardErrors).toBeDefined();
    expect(fit.standardErrors?.['m']).toBeGreaterThan(0);
    expect(fit.standardErrors?.['b']).toBeGreaterThan(0);
  });
});

describe('fitModel — property-based linear recovery', () => {
  it('recovers arbitrary slope and intercept from noiseless data', async () => {
    const x1 = [-3, -1.5, 0, 1, 2.5, 4, 5.5, 7];
    await fc.assert(
      fc.property(
        fc.double({ min: -10, max: 10, noNaN: true }),
        fc.double({ min: -10, max: 10, noNaN: true }),
        (slope, intercept) => {
          const y1 = x1.map((x) => slope * x + intercept);
          const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ m*x1 + b'));
          expect(fit.parameters['m']).toBeCloseTo(slope, 6);
          expect(fit.parameters['b']).toBeCloseTo(intercept, 6);
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('fitModel — bound-hit warnings (me-numeric-26)', () => {
  it('does not warn for a bound that only a rejected trial step overshot', () => {
    // True b = 0.3 sits inside [-inf, 0.35]. Starting from a = 50, b = 0.01 the
    // first trial steps overshoot the upper bound, are clamped, and are rejected.
    const x1 = Array.from({ length: 12 }, (_, i) => i * 0.4);
    const y1 = x1.map((x, i) => 6 * Math.exp(0.3 * x) + 0.05 * Math.sin(i * 7 + 26));
    const fit = expectOk(
      fitModel({ x1, y1 }, 'y1 ~ a*exp(b*x1)', {
        bounds: { b: { max: 0.35 } },
        initialGuess: { a: 50, b: 0.01 },
      }),
    );
    expect(fit.parameters['b']).toBeLessThan(0.35 - 1e-6);
    expect(fit.warnings.filter((w) => w.code === 'bound-hit')).toEqual([]);
  });

  it('still warns for a parameter that ends pinned at its bound', () => {
    const x1 = [1, 2, 3, 4, 5, 6];
    const y1 = x1.map((x) => 2 * x + 1);
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ m*x1 + b', { bounds: { m: { max: 1.5 } } }));
    expect(fit.parameters['m']).toBe(1.5);
    expect(fit.warnings).toContainEqual({ code: 'bound-hit', name: 'm' });
  });
});

describe('fitModel — smart seeds follow the model shape (me-numeric-27)', () => {
  it('seeds a canned sinusoid whose letters were renamed by a column collision', () => {
    // The x column is named "c", so the canned phase letter becomes "m".
    const c = Array.from({ length: 80 }, (_, i) => (i * 6) / 79);
    const y = c.map((x) => 4 * Math.sin(2.25 * x));
    const model = buildCannedModel('sinusoidal', 'c', 'y');
    expect(model).toBe('y ~ a*sin(b*c + m) + d');
    const fit = expectOk(fitModel({ c, y }, model));
    expect(fit.r2).toBeGreaterThan(0.999999);
    expect(Math.abs(fit.parameters['b'] ?? 0)).toBeCloseTo(2.25, 6);
  });

  it('describes the seed recipe with the letter map', () => {
    const spec = buildCannedModelSpec('logistic', 'x', 'L');
    expect(spec.kind).toBe('logistic');
    expect(spec.model).toBe('L ~ m/(1 + exp(-k*(x - x0)))');
    expect(spec.letters).toEqual({ L: 'm', k: 'k', x0: 'x0' });
  });

  it('does not let the log-linear seed flip the sign of a free-typed decay', () => {
    const x = Array.from({ length: 20 }, (_, i) => i * 0.25);
    const y = x.map((v) => 5 * Math.exp(-0.7 * v));
    const fit = expectOk(fitModel({ x, y }, 'y ~ a*exp(-b*x)'));
    expect(fit.parameters['a']).toBeCloseTo(5, 6);
    expect(fit.parameters['b']).toBeCloseTo(0.7, 6);
  });
});

describe('fitModel — large columns (me-numeric-28)', () => {
  it('seeds a logistic fit over a column too long to spread into Math.max', () => {
    const n = 400_000;
    const x = Array.from({ length: n }, (_, i) => i / n);
    const y = x.map((v) => 5 / (1 + Math.exp(-2 * (v - 0.5))));
    const fit = fitModel({ x, y }, 'y ~ L/(1 + exp(-k*(x - x0)))', { maxIterations: 1 });
    expect(fit.ok).toBe(true);
  }, 60_000);
});

describe('fitModel — convergence needs a flat gradient (me-numeric-29)', () => {
  it('does not declare convergence from a vanishing step at a huge initial damping', () => {
    const x1 = [1, 2, 3, 4, 5, 6, 7, 8];
    const y1 = x1.map((x, i) => 3 * x + 2 + 0.1 * Math.sin(i * 5));
    const fit = expectOk(
      fitModel({ x1, y1 }, 'y1 ~ m*x1 + b', { lambdaInit: 1e12, initialGuess: { m: 0, b: 0 } }),
    );
    // Closed-form least squares for the same data.
    const ls = linearRegression(x1, y1);
    expect(fit.status).toBe('converged');
    expect(fit.parameters['m']).toBeCloseTo(ls.slope, 6);
    expect(fit.parameters['b']).toBeCloseTo(ls.intercept, 6);
  });
});

describe('fitModel — standard errors at tiny magnitudes (me-numeric-30)', () => {
  it('matches the closed-form OLS standard errors for x ~ 1e-9', () => {
    const x1 = [1e-9, 2e-9, 3e-9, 4e-9, 5e-9, 6e-9];
    const noise = [0.01, -0.02, 0.015, -0.01, 0.02, -0.005];
    const y1 = x1.map((x, i) => 2e8 * x + 1 + (noise[i] ?? 0));
    const fit = expectOk(fitModel({ x1, y1 }, 'y1 ~ m*x1 + b'));

    const n = x1.length;
    const xMean = x1.reduce((a, v) => a + v, 0) / n;
    const sxx = x1.reduce((a, v) => a + (v - xMean) ** 2, 0);
    const ssr = fit.residuals.reduce((a, v) => a + v * v, 0);
    const s2 = ssr / (n - 2);
    const seM = Math.sqrt(s2 / sxx);
    const seB = Math.sqrt(s2 * (1 / n + xMean ** 2 / sxx));

    expect(fit.standardErrors).toBeDefined();
    expect((fit.standardErrors?.['m'] ?? 0) / seM).toBeCloseTo(1, 6);
    expect((fit.standardErrors?.['b'] ?? 0) / seB).toBeCloseTo(1, 6);
  });
});

describe('fitModel — compiled model evaluation (me-numeric-31)', () => {
  it('predicts exactly what the evaluator computes for the fitted model', () => {
    const x = Array.from({ length: 24 }, (_, i) => 0.5 + i * 0.3);
    const y = x.map(
      (v) => 1.5 * Math.sin(Math.PI * v) + 2 * Math.sqrt(v) - 0.5 / (1 + v) + v ** 2 * 0.01,
    );
    const model = 'y ~ a*sin(pi*x) + b*sqrt(x) + c/(1 + x) + d*x^2';
    const fit = expectOk(fitModel({ x, y }, model));
    expect(fit.r2).toBeGreaterThan(0.999999);
    fit.predicted.forEach((value, i) => {
      const reference = evaluate(fit.model.rhsAst, {
        variables: { x: x[i] ?? 0, ...fit.parameters },
      });
      expect(reference.success).toBe(true);
      expect(value).toBeCloseTo(Number(reference.success ? reference.value : Number.NaN), 12);
    });
  });

  it('delegates node kinds without a direct closure to the evaluator', () => {
    const x = Array.from({ length: 16 }, (_, i) => 0.1 + i * 0.08);
    const y = x.map((v) => 2 / Math.cos(v) + 1);
    const fit = expectOk(fitModel({ x, y }, 'y ~ a*sec(x) + b'));
    expect(fit.parameters['a']).toBeCloseTo(2, 6);
    expect(fit.parameters['b']).toBeCloseTo(1, 6);
  });

  it('fails as diverged when a row divides by zero', () => {
    const x = [0, 1, 2, 3, 4];
    const y = [1, 2, 3, 4, 5];
    const fit = fitModel({ x, y }, 'y ~ a/x');
    expect(fit.ok).toBe(false);
    if (!fit.ok) expect(fit.status).toBe('diverged');
  });
});
