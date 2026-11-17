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

import { print } from 'graphql';
import type { WritableDraft } from 'immer';
import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import type { SaveCalculationMutationVariables } from '@/lib/graphql/generated/graphql';
import { SAVE_CALCULATION_MUTATION } from '@/lib/graphql/operations';
import { getComputeManager } from '@/lib/workers/compute-manager';
import type { CalculatorAction, CalculatorState, HistoryEntry } from '@/types/calculator';

/** The codegen SaveCalculation document as the query string sent over fetch. */
const SAVE_CALCULATION_QUERY = print(SAVE_CALCULATION_MUTATION);

/**
 * Saves a completed calculation, with the result the calculator displayed, to
 * the signed-in user's server history via the GraphQL API. The store calls it only while `serverSync` is on, which
 * the session provider sets for authenticated sessions, so anonymous users
 * never contact the API.
 *
 * Fire-and-forget: a network or server error is swallowed, so it never
 * disturbs the calculator. The local history entry is committed regardless.
 * Browser only.
 */
async function persistCalculation(
  expression: string,
  result: string,
  mode: CalculatorState['mode'],
): Promise<void> {
  if (typeof window === 'undefined') return;

  const variables: SaveCalculationMutationVariables = { input: { expression, result, mode } };
  try {
    await fetch('/api/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operationName: 'SaveCalculation',
        query: SAVE_CALCULATION_QUERY,
        variables,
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
   * Whether successful evaluations are also saved to the server history.
   * On only for an authenticated session; not persisted.
   */
  serverSync: boolean;
  /** Turns saving evaluations to the server history on or off. */
  setServerSync: (enabled: boolean) => void;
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

/** Version of the `calculator-storage` envelope; bump it with a `migrate` step. */
const CALCULATOR_STORAGE_VERSION = 1;

/**
 * Reads a stored payload field by field, keeping only well-formed values;
 * any other field takes its value from `fallback`.
 */
function readPersisted(
  persisted: unknown,
  fallback: PersistedCalculatorState,
): PersistedCalculatorState {
  if (typeof persisted !== 'object' || persisted === null) return fallback;
  const saved: Partial<Record<keyof PersistedCalculatorState, unknown>> = persisted;
  const { history, angleMode, mode, memory } = saved;

  return {
    history: Array.isArray(history) ? history.filter(isHistoryEntry) : fallback.history,
    angleMode: angleMode === 'deg' || angleMode === 'rad' ? angleMode : fallback.angleMode,
    mode: mode === 'exact' || mode === 'approximate' ? mode : fallback.mode,
    memory:
      memory === null || (typeof memory === 'number' && Number.isFinite(memory))
        ? memory
        : fallback.memory,
  };
}

function persistedPart(state: CalculatorState): PersistedCalculatorState {
  return {
    history: state.history,
    angleMode: state.angleMode,
    mode: state.mode,
    memory: state.memory,
  };
}

/**
 * Upgrades an envelope written at an older version. Version 0 (written
 * before versioning) has today's shape and is read field by field; an
 * unknown version yields the initial values.
 */
function migratePersisted(persisted: unknown, fromVersion: number): PersistedCalculatorState {
  const initial = persistedPart(initialState);
  return fromVersion === 0 ? readPersisted(persisted, initial) : initial;
}

/**
 * Reads the localStorage payload back under `state`, keeping only
 * well-formed values; anything else keeps the current value.
 */
function mergePersisted(persisted: unknown, current: CalculatorStore): CalculatorStore {
  return {
    ...current,
    state: { ...current.state, ...readPersisted(persisted, persistedPart(current.state)) },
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

/**
 * Evaluates `state.current` on the compute worker. With `serverSync` on, a
 * successful result is also saved to the server history.
 */
async function evaluateExpression(
  state: CalculatorState,
  serverSync: boolean,
): Promise<Evaluation> {
  try {
    // Use compute worker for evaluation (non-blocking)
    const computeManager = getComputeManager();
    const result = await computeManager.evaluate(state.current, {
      mode: state.mode,
      angleMode: state.angleMode,
    });

    const resultStr = typeof result === 'bigint' ? result.toString() : String(result);

    // Fire-and-forget: the local state update never waits for the server.
    if (serverSync) {
      void persistCalculation(state.current, resultStr, state.mode);
    }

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
          serverSync: false,
          setServerSync: (enabled) => {
            set((draft) => {
              draft.serverSync = enabled;
            });
          },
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

            const evaluation = await evaluateExpression(before, get().serverSync);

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
        // persisted fields and `merge` puts them back under `state`. `status`
        // and `serverSync` stay out of storage.
        partialize: (store): PersistedCalculatorState => persistedPart(store.state),
        version: CALCULATOR_STORAGE_VERSION,
        migrate: migratePersisted,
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
  useCalculatorStore.setState({ state: initialState, status: 'idle', serverSync: false });
};
