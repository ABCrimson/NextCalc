/**
 * Calculator store: reducer actions, evaluation, dispatch ordering and
 * localStorage persistence.
 */

import { act, renderHook } from '@testing-library/react';
import { print } from 'graphql';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_CALCULATION_MUTATION } from '@/lib/graphql/operations';
import type { HistoryEntry } from '@/types/calculator';

const mockEvaluate = vi.fn();
vi.mock('@/lib/workers/compute-manager', () => ({
  getComputeManager: () => ({ evaluate: mockEvaluate }),
}));
// Stub global fetch so persistCalculation (fire-and-forget) never hits the network
vi.stubGlobal(
  'fetch',
  vi.fn(async () => ({ ok: true })),
);

import {
  resetCalculatorStore,
  useCalculatorAngleMode,
  useCalculatorDispatch,
  useCalculatorExpression,
  useCalculatorHistory,
  useCalculatorMemory,
  useCalculatorMode,
  useCalculatorResult,
  useCalculatorState,
  useCalculatorStore,
} from './calculator-store';

const STORAGE_KEY = 'calculator-storage';
const state = () => useCalculatorStore.getState().state;
const dispatch = useCalculatorStore.getState().dispatch;

const entry: HistoryEntry = { id: 'h1', expression: '6*7', result: '42', timestamp: 1 };

beforeEach(() => {
  localStorage.clear();
  resetCalculatorStore();
  mockEvaluate.mockReset();
  mockEvaluate.mockResolvedValue(42);
  vi.mocked(fetch).mockClear();
});

describe('initial state', () => {
  it('starts empty, approximate, in degrees, with no memory', () => {
    expect(state()).toEqual({
      current: '',
      result: null,
      history: [],
      mode: 'approximate',
      angleMode: 'deg',
      memory: null,
    });
    expect(useCalculatorStore.getState().status).toBe('idle');
  });
});

describe('KEY_PRESS / BUTTON_CLICK', () => {
  it('appends a normal character via KEY_PRESS', async () => {
    await dispatch({ type: 'KEY_PRESS', payload: '5' });
    expect(state().current).toBe('5');
  });

  it('appends a normal character via BUTTON_CLICK', async () => {
    await dispatch({ type: 'BUTTON_CLICK', payload: '7' });
    expect(state().current).toBe('7');
  });

  it('Backspace removes the last character', async () => {
    for (const key of ['1', '2', '3']) await dispatch({ type: 'KEY_PRESS', payload: key });
    await dispatch({ type: 'BUTTON_CLICK', payload: 'Backspace' });
    expect(state().current).toBe('12');
  });

  it('Backspace on an empty string stays empty', async () => {
    await dispatch({ type: 'KEY_PRESS', payload: 'Backspace' });
    expect(state().current).toBe('');
  });

  it('Escape clears current and result', async () => {
    useCalculatorStore.setState({ state: { ...state(), current: '9', result: 99 } });
    await dispatch({ type: 'KEY_PRESS', payload: 'Escape' });
    expect(state().current).toBe('');
    expect(state().result).toBeNull();
  });

  it('Enter triggers evaluation via KEY_PRESS', async () => {
    mockEvaluate.mockResolvedValue(10);
    for (const key of ['5', '+', '5', 'Enter']) await dispatch({ type: 'KEY_PRESS', payload: key });

    expect(mockEvaluate).toHaveBeenCalledWith('5+5', { mode: 'approximate', angleMode: 'deg' });
    expect(state().result).toBe(10);
    expect(state().history).toHaveLength(1);
    expect(state().history[0]).toMatchObject({ expression: '5+5', result: '10' });
  });

  it('= triggers evaluation via BUTTON_CLICK', async () => {
    mockEvaluate.mockResolvedValue(7);
    for (const key of ['3', '+', '4', '=']) await dispatch({ type: 'BUTTON_CLICK', payload: key });

    expect(mockEvaluate).toHaveBeenCalledWith('3+4', { mode: 'approximate', angleMode: 'deg' });
    expect(state().result).toBe(7);
  });
});

describe('CLEAR', () => {
  it('resets current and result and keeps history, mode, angle mode and memory', async () => {
    useCalculatorStore.setState({
      state: {
        ...state(),
        current: 'anything',
        result: 99,
        mode: 'exact',
        angleMode: 'rad',
        memory: 7,
        history: [entry],
      },
    });

    await dispatch({ type: 'CLEAR' });

    expect(state()).toEqual({
      current: '',
      result: null,
      mode: 'exact',
      angleMode: 'rad',
      memory: 7,
      history: [entry],
    });
  });
});

describe('SET_MODE / SET_ANGLE_MODE', () => {
  it('sets the compute mode without touching the expression or result', async () => {
    await dispatch({ type: 'KEY_PRESS', payload: '5' });
    await dispatch({ type: 'SET_MODE', payload: 'exact' });
    expect(state().mode).toBe('exact');
    expect(state().current).toBe('5');
    expect(state().result).toBeNull();
    await dispatch({ type: 'SET_MODE', payload: 'approximate' });
    expect(state().mode).toBe('approximate');
  });

  it('sets the angle mode without touching the expression', async () => {
    await dispatch({ type: 'KEY_PRESS', payload: '3' });
    await dispatch({ type: 'SET_ANGLE_MODE', payload: 'rad' });
    expect(state().angleMode).toBe('rad');
    expect(state().current).toBe('3');
    await dispatch({ type: 'SET_ANGLE_MODE', payload: 'deg' });
    expect(state().angleMode).toBe('deg');
  });
});

describe('MEMORY_ADD / MEMORY_RECALL / MEMORY_CLEAR', () => {
  it('MEMORY_ADD stores the current result in memory', async () => {
    useCalculatorStore.setState({ state: { ...state(), result: 42 } });
    await dispatch({ type: 'MEMORY_ADD' });
    expect(state().memory).toBe(42);
  });

  it('MEMORY_ADD adds to existing memory', async () => {
    useCalculatorStore.setState({ state: { ...state(), memory: 10, result: 5 } });
    await dispatch({ type: 'MEMORY_ADD' });
    expect(state().memory).toBe(15);
  });

  it('MEMORY_ADD uses the current expression when the result is null', async () => {
    await dispatch({ type: 'KEY_PRESS', payload: '8' });
    await dispatch({ type: 'MEMORY_ADD' });
    expect(state().memory).toBe(8);
  });

  it('MEMORY_ADD treats a non-numeric current expression as 0', async () => {
    await dispatch({ type: 'KEY_PRESS', payload: 'a' });
    await dispatch({ type: 'MEMORY_ADD' });
    expect(state().memory).toBe(0);
  });

  it('MEMORY_ADD after a failed evaluation (null result) falls back to the current expression', async () => {
    mockEvaluate.mockRejectedValue(new Error('parse failure'));
    useCalculatorStore.getState().setExpression('7');
    await dispatch({ type: 'EVALUATE' });
    expect(useCalculatorStore.getState().status).toBe('error');

    await dispatch({ type: 'MEMORY_ADD' });
    expect(state().memory).toBe(7);
  });

  it('MEMORY_RECALL appends the memory value to the current expression', async () => {
    useCalculatorStore.setState({ state: { ...state(), memory: 25, current: '3+' } });
    await dispatch({ type: 'MEMORY_RECALL' });
    expect(state().current).toBe('3+25');
  });

  it('MEMORY_RECALL does nothing when memory is null', async () => {
    await dispatch({ type: 'KEY_PRESS', payload: '5' });
    await dispatch({ type: 'MEMORY_RECALL' });
    expect(state().current).toBe('5');
  });

  it('MEMORY_CLEAR resets memory to null', async () => {
    useCalculatorStore.setState({ state: { ...state(), memory: 100 } });
    await dispatch({ type: 'MEMORY_CLEAR' });
    expect(state().memory).toBeNull();
  });
});

describe('LOAD_HISTORY', () => {
  it('loads a history entry into current and result', async () => {
    await dispatch({
      type: 'LOAD_HISTORY',
      payload: { id: 'hist-1', expression: '2*3', result: '6', timestamp: 1000 },
    });

    expect(state().current).toBe('2*3');
    expect(state().result).toBe('6');
  });
});

describe('EVALUATE', () => {
  it('evaluates the current expression via the compute manager', async () => {
    mockEvaluate.mockResolvedValue(42);
    useCalculatorStore.setState({ state: { ...state(), current: '6*7' } });

    await dispatch({ type: 'EVALUATE' });

    expect(mockEvaluate).toHaveBeenCalledWith('6*7', { mode: 'approximate', angleMode: 'deg' });
    expect(state().result).toBe(42);
  });

  it('passes the current mode and angle mode to the compute manager', async () => {
    mockEvaluate.mockResolvedValue('x^2');
    useCalculatorStore.setState({
      state: { ...state(), current: 'x*x', mode: 'exact', angleMode: 'rad' },
    });

    await dispatch({ type: 'EVALUATE' });

    expect(mockEvaluate).toHaveBeenCalledWith('x*x', { mode: 'exact', angleMode: 'rad' });
    expect(state().result).toBe('x^2');
  });

  it('adds the result to history', async () => {
    mockEvaluate.mockResolvedValue(100);
    useCalculatorStore.setState({ state: { ...state(), current: '10^2' } });

    await dispatch({ type: 'EVALUATE' });

    const { history } = state();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ expression: '10^2', result: '100' });
    expect(history[0]?.id).toBeTypeOf('string');
    expect(history[0]?.timestamp).toBeTypeOf('number');
  });

  it('converts bigint results to strings', async () => {
    mockEvaluate.mockResolvedValue(BigInt('9007199254740993'));
    useCalculatorStore.setState({ state: { ...state(), current: 'bignum' } });

    await dispatch({ type: 'EVALUATE' });

    expect(state().result).toBe('9007199254740993');
  });

  it('keeps only the last 100 history entries, newest first', async () => {
    const existingHistory = Array.from({ length: 100 }, (_, i) => ({
      id: `old-${i}`,
      expression: `${i}`,
      result: `${i}`,
      timestamp: i,
    }));
    useCalculatorStore.setState({
      state: { ...state(), current: '101', history: existingHistory },
    });

    mockEvaluate.mockResolvedValue(101);
    await dispatch({ type: 'EVALUATE' });

    const { history } = state();
    expect(history).toHaveLength(100);
    expect(history[0]).toMatchObject({ expression: '101', result: '101' });
    // slice(0, 100) keeps [new, old-0, ..., old-98]
    expect(history.find((e) => e.id === 'old-99')).toBeUndefined();
    expect(history.find((e) => e.id === 'old-0')).toBeDefined();
  });

  it('persists the calculation through the GraphQL API after a successful evaluation when server sync is on', async () => {
    mockEvaluate.mockResolvedValue(5);
    useCalculatorStore.getState().setServerSync(true);
    useCalculatorStore.setState({ state: { ...state(), current: '2+3' } });

    await dispatch({ type: 'EVALUATE' });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      '/api/graphql',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const init = vi.mocked(fetch).mock.calls[0]?.[1];
    const body = JSON.parse(String(init?.body));
    // The request carries the codegen document, so schema drift fails codegen.
    expect(body.query).toBe(print(SAVE_CALCULATION_MUTATION));
    // The saved result is the one the calculator displayed and put in its history.
    expect(body.variables).toEqual({
      input: { expression: '2+3', result: '5', mode: 'approximate' },
    });
    expect(state().history[0]).toMatchObject({ expression: '2+3', result: '5' });
    // The stub keeps its resolved value after the per-test mock clear
    await expect(vi.mocked(fetch).mock.results[0]?.value).resolves.toEqual({ ok: true });
  });

  it('sends a bigint result as its exact decimal string, as the history shows it', async () => {
    mockEvaluate.mockResolvedValue(BigInt('9007199254740993'));
    useCalculatorStore.getState().setServerSync(true);
    useCalculatorStore.setState({ state: { ...state(), current: '9007199254740992+1' } });

    await dispatch({ type: 'EVALUATE' });

    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0]?.[1]?.body));
    expect(body.variables.input.result).toBe('9007199254740993');
    expect(state().history[0]?.result).toBe('9007199254740993');
  });

  it('does not contact the API while server sync is off (anonymous users)', async () => {
    mockEvaluate.mockResolvedValue(99);
    useCalculatorStore.setState({ state: { ...state(), current: '99' } });

    await dispatch({ type: 'EVALUATE' });

    expect(useCalculatorStore.getState().serverSync).toBe(false);
    expect(state().result).toBe(99);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not persist a failed evaluation', async () => {
    useCalculatorStore.getState().setServerSync(true);
    mockEvaluate.mockRejectedValue(new Error('parse failure'));
    useCalculatorStore.setState({ state: { ...state(), current: 'invalid$$' } });

    await dispatch({ type: 'EVALUATE' });

    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('dispatch ordering', () => {
  it('applies non-evaluating actions synchronously, so a loop of dispatches keeps every key', () => {
    for (const char of '12+34') {
      void dispatch({ type: 'BUTTON_CLICK', payload: char });
    }
    expect(state().current).toBe('12+34');
  });

  it('setExpression replaces the expression and clears the result in one step', () => {
    void dispatch({ type: 'BUTTON_CLICK', payload: '9' });
    useCalculatorStore.getState().setExpression('2+3*4');
    expect(state().current).toBe('2+3*4');
    expect(state().result).toBeNull();
  });

  it('evaluates the expression as it was when evaluation started', async () => {
    let resolve: (value: number) => void = () => {};
    mockEvaluate.mockImplementation(
      () =>
        new Promise<number>((r) => {
          resolve = r;
        }),
    );
    useCalculatorStore.getState().setExpression('6*7');
    const pending = dispatch({ type: 'EVALUATE' });
    expect(state().result).toBeNull();
    expect(useCalculatorStore.getState().status).toBe('evaluating');
    expect(mockEvaluate).toHaveBeenCalledWith('6*7', { mode: 'approximate', angleMode: 'deg' });

    // Typing while the worker runs is kept; the result still lands in history.
    void dispatch({ type: 'BUTTON_CLICK', payload: '+' });
    resolve(42);
    await pending;

    expect(state().current).toBe('6*7+');
    expect(state().history[0]).toMatchObject({ expression: '6*7', result: '42' });
  });

  it('leaves state unchanged for an unknown action type', async () => {
    await dispatch({ type: 'KEY_PRESS', payload: '5' });
    const before = state();

    // Force an unknown action past the type system to exercise the default branch
    await dispatch({ type: 'NONEXISTENT' } as never);

    expect(state()).toEqual(before);
  });
});

describe('persistence', () => {
  it('writes history, angle mode, compute mode and memory', () => {
    void dispatch({ type: 'SET_ANGLE_MODE', payload: 'rad' });
    void dispatch({ type: 'SET_MODE', payload: 'exact' });
    useCalculatorStore.setState((s) => ({ state: { ...s.state, history: [entry], memory: 5 } }));

    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    expect(stored.state).toEqual({ history: [entry], angleMode: 'rad', mode: 'exact', memory: 5 });
  });

  it('restores the persisted values into the nested state on rehydrate', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { history: [entry], angleMode: 'rad', mode: 'exact', memory: 5 },
        version: 0,
      }),
    );

    await useCalculatorStore.persist.rehydrate();

    expect(state()).toMatchObject({
      history: [entry],
      angleMode: 'rad',
      mode: 'exact',
      memory: 5,
      current: '',
      result: null,
    });
    // No stray top-level copies next to `state`
    expect(Object.keys(useCalculatorStore.getState()).sort()).toEqual([
      'clearHistory',
      'dispatch',
      'serverSync',
      'setExpression',
      'setServerSync',
      'state',
      'status',
    ]);
  });

  it('writes the envelope at version 1 and leaves server sync out of storage', () => {
    useCalculatorStore.getState().setServerSync(true);
    void dispatch({ type: 'SET_ANGLE_MODE', payload: 'rad' });

    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    expect(stored.version).toBe(1);
    expect(stored.state).not.toHaveProperty('serverSync');
  });

  it('migrates a version-0 envelope of the same shape and rewrites it at version 1', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { history: [entry, { id: 7 }], angleMode: 'rad', mode: 'exact', memory: 5 },
        version: 0,
      }),
    );

    await useCalculatorStore.persist.rehydrate();

    expect(state()).toMatchObject({ history: [entry], angleMode: 'rad', mode: 'exact', memory: 5 });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null').version).toBe(1);
  });

  it('keeps the initial state for an envelope from an unknown version', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { history: [entry], angleMode: 'rad', mode: 'exact', memory: 5 },
        version: 99,
      }),
    );

    await useCalculatorStore.persist.rehydrate();

    expect(state()).toMatchObject({
      history: [],
      angleMode: 'deg',
      mode: 'approximate',
      memory: null,
    });
  });

  it('round-trips through localStorage', async () => {
    void dispatch({ type: 'SET_ANGLE_MODE', payload: 'rad' });
    const saved = localStorage.getItem(STORAGE_KEY) ?? '';
    // A fresh page load: in-memory defaults, the saved entry still on disk.
    resetCalculatorStore();
    localStorage.setItem(STORAGE_KEY, saved);
    expect(state().angleMode).toBe('deg');

    await useCalculatorStore.persist.rehydrate();

    expect(state().angleMode).toBe('rad');
  });

  it('ignores malformed persisted values', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { history: 'nope', angleMode: 'grad', mode: 42, memory: 'x' },
        version: 0,
      }),
    );

    await useCalculatorStore.persist.rehydrate();

    expect(state()).toMatchObject({
      history: [],
      angleMode: 'deg',
      mode: 'approximate',
      memory: null,
    });
  });
});

describe('postfix factorial', () => {
  it.each([
    ['5!', 120],
    ['(2+3)!', 120],
    ['10!', 3628800],
    ['5!+6', 126],
    ['((2+3)*2)!', 3628800],
    ['3!+2', 8],
    ['2^3!', 64],
    ['(2)!!', 2],
  ])(
    'hands %s to the engine untouched so its parser owns the operator',
    async (expression, value) => {
      const { evaluate } = await import('@nextcalc/math-engine');
      mockEvaluate.mockImplementation(async (expr: string) => {
        const outcome = evaluate(expr);
        if (!outcome.success) throw new Error('engine rejected');
        return outcome.value;
      });
      useCalculatorStore.getState().setExpression(expression);

      await dispatch({ type: 'EVALUATE' });

      expect(mockEvaluate).toHaveBeenCalledWith(expression, {
        mode: 'approximate',
        angleMode: 'deg',
      });
      expect(state().result).toBe(value);
    },
  );
});

describe('evaluation status', () => {
  it('is evaluating while the engine runs, with no sentinel in the result', async () => {
    let resolve: (value: number) => void = () => {};
    mockEvaluate.mockImplementation(
      () =>
        new Promise<number>((r) => {
          resolve = r;
        }),
    );
    useCalculatorStore.getState().setExpression('1+1');
    const pending = dispatch({ type: 'EVALUATE' });
    expect(useCalculatorStore.getState().status).toBe('evaluating');
    expect(state().result).toBeNull();
    resolve(2);
    await pending;
    expect(useCalculatorStore.getState().status).toBe('idle');
    expect(state().result).toBe(2);
  });

  it('is error with a null result when the engine throws, and Escape clears it', async () => {
    mockEvaluate.mockRejectedValue(new Error('parse failure'));
    useCalculatorStore.getState().setExpression('invalid$$');
    await dispatch({ type: 'EVALUATE' });
    expect(useCalculatorStore.getState().status).toBe('error');
    expect(state().result).toBeNull();
    expect(state().history).toHaveLength(0);

    await dispatch({ type: 'KEY_PRESS', payload: 'Escape' });
    expect(useCalculatorStore.getState().status).toBe('idle');
  });

  it('keeps a result that arrives after CLEAR out of the display', async () => {
    let resolve: (value: number) => void = () => {};
    mockEvaluate.mockImplementation(
      () =>
        new Promise<number>((r) => {
          resolve = r;
        }),
    );
    useCalculatorStore.getState().setExpression('1+1');
    const pending = dispatch({ type: 'EVALUATE' });
    void dispatch({ type: 'CLEAR' });
    resolve(2);
    await pending;
    expect(state().result).toBeNull();
    expect(useCalculatorStore.getState().status).toBe('idle');
  });
});

describe('resetCalculatorStore', () => {
  it('resets every field to its initial value', () => {
    useCalculatorStore.setState({
      state: {
        current: 'dirty',
        result: 999,
        history: [entry],
        mode: 'exact',
        angleMode: 'rad',
        memory: 55,
      },
      status: 'error',
    });

    resetCalculatorStore();

    expect(state()).toEqual({
      current: '',
      result: null,
      history: [],
      mode: 'approximate',
      angleMode: 'deg',
      memory: null,
    });
    expect(useCalculatorStore.getState().status).toBe('idle');
  });
});

describe('selector hooks', () => {
  it('each hook returns its slice of the live store', async () => {
    useCalculatorStore.setState({
      state: { ...state(), current: '2+2', result: 4, history: [entry], memory: 9 },
    });
    await dispatch({ type: 'SET_MODE', payload: 'exact' });
    await dispatch({ type: 'SET_ANGLE_MODE', payload: 'rad' });

    expect(renderHook(() => useCalculatorState()).result.current).toBe(state());
    expect(renderHook(() => useCalculatorDispatch()).result.current).toBe(
      useCalculatorStore.getState().dispatch,
    );
    expect(renderHook(() => useCalculatorExpression()).result.current).toBe('2+2');
    expect(renderHook(() => useCalculatorResult()).result.current).toBe(4);
    expect(renderHook(() => useCalculatorHistory()).result.current).toEqual([entry]);
    expect(renderHook(() => useCalculatorMode()).result.current).toBe('exact');
    expect(renderHook(() => useCalculatorAngleMode()).result.current).toBe('rad');
    expect(renderHook(() => useCalculatorMemory()).result.current).toBe(9);
  });

  it('useCalculatorAngleMode follows SET_ANGLE_MODE dispatches', async () => {
    const { result } = renderHook(() => useCalculatorAngleMode());
    expect(result.current).toBe('deg');
    await act(async () => {
      await dispatch({ type: 'SET_ANGLE_MODE', payload: 'rad' });
    });
    expect(result.current).toBe('rad');
  });

  it('useCalculatorAngleMode does not re-render when an unrelated slice changes', async () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useCalculatorAngleMode();
    });
    const before = renders;

    await act(async () => {
      await dispatch({ type: 'KEY_PRESS', payload: '7' });
      await dispatch({ type: 'SET_MODE', payload: 'exact' });
    });

    expect(state().current).toBe('7');
    expect(result.current).toBe('deg');
    expect(renders).toBe(before);
  });
});
