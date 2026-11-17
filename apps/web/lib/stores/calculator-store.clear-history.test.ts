/**
 * clearHistory: the one way to empty the calculation history, in memory and in
 * the persisted copy.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { resetCalculatorStore, useCalculatorStore } from './calculator-store';

const store = () => useCalculatorStore.getState();

beforeEach(() => {
  localStorage.clear();
  resetCalculatorStore();
});

describe('clearHistory', () => {
  it('empties the history and the persisted copy, and keeps the other settings', () => {
    void store().dispatch({ type: 'SET_ANGLE_MODE', payload: 'rad' });
    useCalculatorStore.setState((s) => ({
      state: { ...s.state, history: [{ id: 'h1', expression: '1+1', result: '2', timestamp: 1 }] },
    }));
    expect(store().state.history).toHaveLength(1);

    store().clearHistory();

    expect(store().state.history).toEqual([]);
    expect(store().state.angleMode).toBe('rad');
    const stored = JSON.parse(localStorage.getItem('calculator-storage') ?? 'null');
    expect(stored.state.history).toEqual([]);
    expect(stored.state.angleMode).toBe('rad');
  });
});
