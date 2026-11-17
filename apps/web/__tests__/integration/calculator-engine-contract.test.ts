/**
 * Store -> compute manager -> math-engine contract. The engine is not mocked:
 * Worker is stubbed absent, so the compute manager evaluates on the main
 * thread through the real `@nextcalc/math-engine`; only fetch (fire-and-forget
 * persistence) and console.error are stubbed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCalculatorStore, useCalculatorStore } from '@/lib/stores/calculator-store';

const dispatch = useCalculatorStore.getState().dispatch;
const state = () => useCalculatorStore.getState().state;

async function evaluate(expression: string): Promise<void> {
  await dispatch({ type: 'CLEAR' });
  for (const key of expression) await dispatch({ type: 'BUTTON_CLICK', payload: key });
  await dispatch({ type: 'EVALUATE' });
}

describe('calculator store with the real math engine', () => {
  beforeEach(() => {
    localStorage.clear();
    resetCalculatorStore();
    vi.stubGlobal('Worker', undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true })),
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('evaluates arithmetic exactly and records one history entry', async () => {
    await evaluate('6+4');
    expect(state().result).toBe(10);
    expect(state().history).toHaveLength(1);
    expect(state().history[0]).toMatchObject({ expression: '6+4', result: '10' });
  });

  it('respects operator precedence', async () => {
    await evaluate('2+3*4');
    expect(state().result).toBe(14);
  });

  it('honours angleMode: sin(90) is 1 in degrees and sin(pi/2) is 1 in radians', async () => {
    await dispatch({ type: 'SET_ANGLE_MODE', payload: 'deg' });
    await evaluate('sin(90)');
    expect(Number(state().result)).toBeCloseTo(1, 12);

    await dispatch({ type: 'SET_ANGLE_MODE', payload: 'rad' });
    await evaluate('sin(pi/2)');
    expect(Number(state().result)).toBeCloseTo(1, 12);
    await evaluate('sin(90)');
    expect(Number(state().result)).toBeCloseTo(Math.sin(90), 12);
  });

  it('reports an invalid expression as status "error" with a null result and no history', async () => {
    await evaluate('+');
    expect(useCalculatorStore.getState().status).toBe('error');
    expect(state().result).toBeNull();
    expect(state().history).toHaveLength(0);
  });
});
