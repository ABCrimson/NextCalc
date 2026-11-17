/**
 * Calculator Store
 *
 * State management using:
 * - Zustand for state management
 * - Immer for immutable state updates
 *
 * @see https://zustand.pmnd.rs/
 * @see https://immerjs.github.io/immer/
 */

import type { CalculatorAction, CalculatorState, HistoryEntry } from '@nextcalc/types';
import type { WritableDraft } from 'immer';
import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { getComputeManager } from '@/lib/workers/compute-manager';

// ---------------------------------------------------------------------------
// GraphQL mutation (inline to avoid an Apollo hard-dependency in the store)
// ---------------------------------------------------------------------------

const SAVE_CALCULATION_MUTATION = `
  mutation SaveCalculation($input: CalculationInput!) {
    saveCalculation(input: $input) {
      id
      expression
      result
      timestamp
    }
  }
`;

/**
 * Persist a completed calculation to the database via the GraphQL API.
 *
 * Fire-and-forget: failures are silently swallowed so that a network or auth
 * error never disrupts the local calculator UX. The local in-memory history
 * entry is always committed first, before this function is called.
 *
 * Only executed in browser environments. Unauthenticated users receive a
 * GraphQL UNAUTHENTICATED error which is silently ignored — local history
 * continues to work for all users.
 */
async function persistCalculation(
  expression: string,
  mode: CalculatorState['mode'],
): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    await fetch('/api/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operationName: 'SaveCalculation',
        query: SAVE_CALCULATION_MUTATION,
        variables: { input: { expression, mode } },
      }),
    });
  } catch {
    // Network unavailable or server error — silently ignore.
  }
}

/** Lifecycle of the latest evaluation. Components render the label for it. */
export type EvaluationStatus = 'idle' | 'evaluating' | 'error';

interface CalculatorStore {
  state: CalculatorState;
  /**
   * `'evaluating'` from the moment an evaluation starts until its result is
   * committed, `'error'` when the expression could not be evaluated (the
   * result is then `null`), `'idle'` otherwise. Not persisted.
   */
  status: EvaluationStatus;
  /**
   * Applies an action. Every action except evaluation commits its state
   * synchronously, so consecutive dispatches never read a stale state.
   * Evaluation (`EVALUATE`, or `Enter`/`=` as a key) sets `status` to
   * `'evaluating'` at once; the returned promise settles when its result is
   * committed.
   */
  dispatch: (action: CalculatorAction) => Promise<void>;
  /** Replaces the whole expression and clears the result (share-link restore). */
  setExpression: (expression: string) => void;
  /** Empties the calculation history; the persisted copy follows the store. */
  clearHistory: () => void;
}

const initialState: CalculatorState = {
  current: '',
  result: null,
  history: [],
  mode: 'approximate',
  angleMode: 'deg',
  memory: null,
};

/** The part of {@link CalculatorState} kept in localStorage. */
type PersistedCalculatorState = Pick<CalculatorState, 'history' | 'angleMode' | 'mode' | 'memory'>;

/**
 * Apply all CalculatorState fields onto an Immer WritableDraft.
 * Using explicit property assignment satisfies exactOptionalPropertyTypes
 * because we never pass `undefined` to a required field.
 */
function applyToImmerDraft(draft: WritableDraft<CalculatorStore>, next: CalculatorState): void {
  draft.state.current = next.current;
  draft.state.result = next.result;
  // Spread the readonly tuple into a mutable array for Immer
  draft.state.history = [...next.history];
  draft.state.mode = next.mode;
  draft.state.angleMode = next.angleMode;
  draft.state.memory = next.memory;
}

/** Whether the action discards the shown result (and any evaluation error). */
function discardsResult(action: CalculatorAction): boolean {
  switch (action.type) {
    case 'CLEAR':
    case 'LOAD_HISTORY':
      return true;
    case 'KEY_PRESS':
    case 'BUTTON_CLICK':
      return action.payload === 'Escape';
    default:
      return false;
  }
}

/** Whether the action starts an evaluation of the current expression. */
function isEvaluation(action: CalculatorAction): boolean {
  switch (action.type) {
    case 'EVALUATE':
      return true;
    case 'KEY_PRESS':
    case 'BUTTON_CLICK':
      return action.payload === 'Enter' || action.payload === '=';
    default:
      return false;
  }
}

/** Next state for every action except evaluation (see {@link isEvaluation}). */
function reduce(state: CalculatorState, action: CalculatorAction): CalculatorState {
  switch (action.type) {
    case 'KEY_PRESS':
    case 'BUTTON_CLICK': {
      const key = action.payload;

      if (key === 'Backspace') {
        return { ...state, current: state.current.slice(0, -1) };
      }

      if (key === 'Escape') {
        return { ...state, current: '', result: null };
      }

      return { ...state, current: state.current + key };
    }

    case 'CLEAR':
      return { ...state, current: '', result: null };

    case 'SET_MODE':
      return { ...state, mode: action.payload };

    case 'SET_ANGLE_MODE':
      return { ...state, angleMode: action.payload };

    case 'MEMORY_ADD': {
      // Parse the current result (or current expression value) and add to memory.
      const currentNumeric = state.result !== null ? Number(state.result) : Number(state.current);
      const addend = Number.isFinite(currentNumeric) ? currentNumeric : 0;
      const existing = state.memory ?? 0;
      return { ...state, memory: existing + addend };
    }

    case 'MEMORY_RECALL':
      // Append the memory value to the current expression string.
      if (state.memory === null) return state;
      return { ...state, current: state.current + String(state.memory) };

    case 'MEMORY_CLEAR':
      return { ...state, memory: null };

    case 'LOAD_HISTORY':
      return {
        ...state,
        current: action.payload.expression,
        result: action.payload.result,
      };

    default:
      return state;
  }
}

/** Whether a stored value has the shape of a {@link HistoryEntry}. */
function isHistoryEntry(item: unknown): item is HistoryEntry {
  if (typeof item !== 'object' || item === null) return false;
  const { id, expression, result, timestamp } = item as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    typeof expression === 'string' &&
    (typeof result === 'string' || typeof result === 'number') &&
    typeof timestamp === 'number'
  );
}

/**
 * Reads the localStorage payload back under `state`, keeping only
 * well-formed values; anything else keeps the current value.
 */
function mergePersisted(persisted: unknown, current: CalculatorStore): CalculatorStore {
  if (typeof persisted !== 'object' || persisted === null) return current;
  const saved = persisted as Partial<Record<keyof PersistedCalculatorState, unknown>>;
  const { history, angleMode, mode, memory } = saved;

  return {
    ...current,
    state: {
      ...current.state,
      history: Array.isArray(history) ? history.filter(isHistoryEntry) : current.state.history,
      angleMode: angleMode === 'deg' || angleMode === 'rad' ? angleMode : current.state.angleMode,
      mode: mode === 'exact' || mode === 'approximate' ? mode : current.state.mode,
      memory:
        memory === null || (typeof memory === 'number' && Number.isFinite(memory))
          ? memory
          : current.state.memory,
    },
  };
}

/** Outcome of one evaluation: a result with its history entry, or a failure. */
type Evaluation =
  | {
      readonly ok: true;
      readonly result: NonNullable<CalculatorState['result']>;
      readonly entry: HistoryEntry;
    }
  | { readonly ok: false };

async function evaluateExpression(state: CalculatorState): Promise<Evaluation> {
  try {
    // Use compute worker for evaluation (non-blocking)
    const computeManager = getComputeManager();
    const result = await computeManager.evaluate(state.current, {
      mode: state.mode,
      angleMode: state.angleMode,
    });

    const resultStr = typeof result === 'bigint' ? result.toString() : String(result);

    // Persist to the database asynchronously — fire-and-forget.
    // This does not block the local state update and silently swallows any
    // network or auth errors so the calculator always responds immediately.
    void persistCalculation(state.current, state.mode);

    return {
      ok: true,
      result: typeof result === 'bigint' ? result.toString() : result,
      entry: {
        id: crypto.randomUUID(),
        expression: state.current,
        result: resultStr,
        timestamp: Date.now(),
      },
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Calculator Store
 *
 * Zustand with Immer middleware for the state updates, persisted to
 * localStorage under `calculator-storage`.
 */
export const useCalculatorStore = create<CalculatorStore>()(
  devtools(
    persist(
      immer((set, get) => {
        // Only the latest evaluation may write its result; an older one that
        // settles late adds its history entry and leaves the display alone.
        let latestEvaluation = 0;

        return {
          state: initialState,
          status: 'idle',
          dispatch: async (action) => {
            const before = get().state;

            if (!isEvaluation(action)) {
              const next = reduce(before, action);
              set((draft) => {
                applyToImmerDraft(draft, next);
                if (discardsResult(action)) {
                  draft.status = 'idle';
                }
              });
              return;
            }

            latestEvaluation += 1;
            const ticket = latestEvaluation;
            set((draft) => {
              draft.state.result = null;
              draft.status = 'evaluating';
            });

            const evaluation = await evaluateExpression(before);

            set((draft) => {
              if (evaluation.ok) {
                draft.state.history = [evaluation.entry, ...draft.state.history].slice(0, 100); // Keep last 100
              }
              // Input typed meanwhile stays; Escape or CLEAR meanwhile wins.
              if (ticket === latestEvaluation && draft.status === 'evaluating') {
                draft.state.result = evaluation.ok ? evaluation.result : null;
                draft.status = evaluation.ok ? 'idle' : 'error';
              }
            });
          },
          setExpression: (expression) => {
            set((draft) => {
              draft.state.current = expression;
              draft.state.result = null;
              draft.status = 'idle';
            });
          },
          clearHistory: () => {
            set((draft) => {
              draft.state.history = [];
            });
          },
        };
      }),
      {
        name: 'calculator-storage',
        // The store nests its data under `state`; storage keeps the flat
        // persisted fields and `merge` puts them back under `state`.
        partialize: (store): PersistedCalculatorState => ({
          history: store.state.history,
          angleMode: store.state.angleMode,
          mode: store.state.mode,
          memory: store.state.memory,
        }),
        merge: mergePersisted,
      },
    ),
    {
      name: 'calculator-store',
      enabled: process.env.NODE_ENV === 'development',
    },
  ),
);

// Performance-optimized selector hooks (prevents unnecessary re-renders)
export const useCalculatorState = (): CalculatorState => useCalculatorStore((store) => store.state);
export const useCalculatorDispatch = () => useCalculatorStore((store) => store.dispatch);
export const useCalculatorSetExpression = () => useCalculatorStore((store) => store.setExpression);
export const useCalculatorClearHistory = () => useCalculatorStore((store) => store.clearHistory);
export const useCalculatorExpression = () => useCalculatorStore((store) => store.state.current);
export const useCalculatorResult = () => useCalculatorStore((store) => store.state.result);
export const useCalculatorHistory = () => useCalculatorStore((store) => store.state.history);
export const useCalculatorMode = () => useCalculatorStore((store) => store.state.mode);
export const useCalculatorAngleMode = () => useCalculatorStore((store) => store.state.angleMode);
export const useCalculatorStatus = () => useCalculatorStore((store) => store.status);
export const useCalculatorMemory = () => useCalculatorStore((store) => store.state.memory);

// Reset function for testing - resets store to initial state
export const resetCalculatorStore = () => {
  useCalculatorStore.setState({ state: initialState, status: 'idle' });
};
