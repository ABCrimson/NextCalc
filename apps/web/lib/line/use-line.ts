/**
 * useLine: the Line's state (spec 4.2, 4.3). It debounces input (80 ms), holds runs back during an IME
 * composition that the textarea reports through compositionProps (ruling 108 g; the hook adds no DOM
 * listener), starts every run through the compute manager (the Line's only way to
 * the worker), cancels the previous run, drops events of any run that is not current (and any event type it
 * does not know), runs the example
 * of the empty home screen on mount, and runs the kept input again when Activity shows the page after a hide
 * cut its run or its debounce short. Performance marks: line:input:<n> per input event, line:run:<runId> at
 * dispatch, line:first-view:<runId> after the render that first shows a view of that run.
 */
import type { Classification, ViewId, ViewResult } from '@nextcalc/math-engine/intent';
import type { Receipt } from '@nextcalc/math-engine/verify';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { TRY_CHIP_INPUTS } from '@/lib/line/messages';
import { getComputeManager } from '@/lib/workers/compute-manager';
import type { LineEvent, LineRunHandle } from '@/lib/workers/line-protocol';

export interface Withheld {
  readonly id: ViewId;
  readonly reason: 'unverified' | 'refuted' | 'budget' | 'error';
  readonly receipt: Receipt | null;
}
export interface LineState {
  readonly status: 'empty' | 'pending' | 'running' | 'settled' | 'error' | 'unsupported';
  readonly runId: number | null;
  readonly classification: Classification | null;
  readonly views: readonly ViewResult[]; // arrival order
  readonly withheld: readonly Withheld[];
  /** true while the views come from the example run (4.3, Empty); `status` then follows that run like any other.
   *  false from the first input event or chip pick on. */
  readonly example: boolean;
}

/** Trailing debounce after the last input event (spec 4.3 Debounce). */
export const LINE_DEBOUNCE_MS = 80;
/** The status line says "Checking" only after this much running (spec 4.3 Status line). */
export const LINE_STATUS_DELAY_MS = 300;
/** The polite region announces at most once per this interval (spec 4.5). */
export const LINE_ANNOUNCE_MIN_INTERVAL_MS = 1000;

const EMPTY: LineState = {
  status: 'empty',
  runId: null,
  classification: null,
  views: [],
  withheld: [],
  example: false,
};

interface Model {
  readonly state: LineState;
  /** The run the views on screen belong to (set by its line.classified, or by its hard timeout before one);
   *  the first-view mark waits for a view of it. */
  readonly viewsRunId: number | null;
}

type Action =
  | { readonly type: 'pending' }
  | { readonly type: 'cleared' }
  | { readonly type: 'dispatched'; readonly runId: number; readonly example: boolean }
  | { readonly type: 'event'; readonly event: LineEvent }
  | { readonly type: 'timedOut'; readonly runId: number };

function reduce(model: Model, action: Action): Model {
  const { state } = model;
  switch (action.type) {
    case 'pending':
      // The first input event replaces the example run (spec 4.3 Empty): its views go with the label.
      return state.example
        ? {
            viewsRunId: null,
            state: {
              ...state,
              status: 'pending',
              example: false,
              classification: null,
              views: [],
              withheld: [],
            },
          }
        : { ...model, state: { ...state, status: 'pending', example: false } };
    case 'cleared':
      return { state: EMPTY, viewsRunId: null };
    case 'dispatched':
      return {
        ...model,
        state: { ...state, status: 'running', runId: action.runId, example: action.example },
      };
    case 'timedOut':
      // No line.done will come for a run past its hard timeout; its undelivered views stay silent. When its
      // line.classified never came, the views on screen are the previous run's: they go, so no answer to an
      // older input reads as settled for this one (ruling 110 f).
      if (action.runId !== state.runId || state.status !== 'running') return model;
      return model.viewsRunId === action.runId
        ? { ...model, state: { ...state, status: 'settled' } }
        : {
            viewsRunId: action.runId,
            state: { ...state, status: 'settled', classification: null, views: [], withheld: [] },
          };
    case 'event': {
      const { event } = action;
      // Abort (spec 4.3): an event of any run but the current one is dropped (W1).
      if (!('runId' in event) || event.runId !== state.runId) return model;
      switch (event.type) {
        case 'line.classified': {
          const { kind } = event.classification.intent;
          // A newer input is waiting (pending): keep saying so; its own run decides the status.
          const status =
            state.status === 'pending'
              ? 'pending'
              : kind === 'error' || kind === 'unsupported'
                ? kind
                : state.status;
          return {
            viewsRunId: event.runId,
            state: {
              ...state,
              status,
              classification: event.classification,
              views: [],
              withheld: [],
            },
          };
        }
        case 'line.view':
          return { ...model, state: { ...state, views: [...state.views, event.view] } };
        case 'line.withheld': {
          const entry: Withheld = { id: event.id, reason: event.reason, receipt: event.receipt };
          return { ...model, state: { ...state, withheld: [...state.withheld, entry] } };
        }
        case 'line.done':
          return state.status === 'running'
            ? { ...model, state: { ...state, status: 'settled' } }
            : model;
        default:
          // A member of the union without a case above is a type error here; at run time isLineEvent
          // still admits any 'line.' type, so the arm returns the model unchanged.
          event satisfies never;
          return model;
      }
    }
  }
}

export function useLine(opts: { readonly angleUnit: 'rad' | 'deg' }): {
  readonly input: string;
  readonly setInput: (value: string) => void; // debounced run
  readonly commit: () => void; // run now
  readonly state: LineState;
  /** Spread on the Line's textarea (ruling 108 g): no run while a composition is open. */
  readonly compositionProps: {
    readonly onCompositionStart: () => void;
    readonly onCompositionEnd: () => void;
  };
} {
  const { angleUnit } = opts;
  const [input, setInputValue] = useState('');
  const [model, dispatch] = useReducer(reduce, { state: EMPTY, viewsRunId: null });
  const latestInput = useRef('');
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const composing = useRef(false);
  const changedWhileComposing = useRef(false);
  const handle = useRef<LineRunHandle | null>(null);
  const lastRun = useRef<{ readonly input: string; readonly example: boolean } | null>(null);
  const inputEvents = useRef(0);
  const angleUnitRef = useRef(angleUnit);
  const firstViewMarked = useRef<number | null>(null);
  /** The run whose `done` has not settled yet, or null. */
  const liveRunId = useRef<number | null>(null);
  /** True when the last hide cut a run or a pending debounce short. */
  const interrupted = useRef(false);
  const mountedOnce = useRef(false);

  /** Starts a run now: cancels the pending debounce and the previous run (spec 4.3 Commit, Abort). */
  const run = useCallback((value: string, example: boolean) => {
    clearTimeout(debounceTimer.current);
    debounceTimer.current = undefined;
    handle.current?.cancel();
    lastRun.current = { input: value, example };
    const next = getComputeManager().runLine(
      value,
      { angleUnit: angleUnitRef.current },
      (event) => {
        dispatch({ type: 'event', event });
      },
    );
    handle.current = next;
    liveRunId.current = next.runId;
    performance.mark(`line:run:${next.runId}`);
    dispatch({ type: 'dispatched', runId: next.runId, example });
    void next.done.then((outcome) => {
      if (liveRunId.current === next.runId) liveRunId.current = null;
      if (outcome === 'timeout') dispatch({ type: 'timedOut', runId: next.runId });
    });
  }, []);

  const setInput = useCallback(
    (value: string) => {
      inputEvents.current += 1;
      performance.mark(`line:input:${inputEvents.current}`);
      latestInput.current = value;
      setInputValue(value);
      clearTimeout(debounceTimer.current);
      debounceTimer.current = undefined;
      // The first input event replaces the example run (spec 4.3 Empty).
      if (lastRun.current?.example === true) {
        handle.current?.cancel();
        handle.current = null;
        lastRun.current = null;
      }
      if (value.trim() === '') {
        // Clearing shows the empty state with the chips, not the example.
        handle.current?.cancel();
        handle.current = null;
        lastRun.current = null;
        changedWhileComposing.current = false;
        dispatch({ type: 'cleared' });
        return;
      }
      dispatch({ type: 'pending' });
      if (composing.current) {
        changedWhileComposing.current = true;
        return;
      }
      debounceTimer.current = setTimeout(() => run(latestInput.current, false), LINE_DEBOUNCE_MS);
    },
    [run],
  );

  const commit = useCallback(() => {
    const value = latestInput.current;
    if (value.trim() === '') return;
    changedWhileComposing.current = false;
    run(value, false);
  }, [run]);

  // Activity runs this cleanup on every hide and on unmount (preserving-ui-state.md:540): it cancels the run
  // and the pending debounce. Every show runs the setup again (:105, :600): it runs the kept input again when
  // the hide cut its run or its debounce short. The example (spec 4.3 Empty) runs on first mount, and again
  // only if a hide cut it short.
  useEffect(() => {
    const resume = interrupted.current;
    interrupted.current = false;
    if (latestInput.current.trim() !== '') {
      if (resume && !composing.current) run(latestInput.current, false);
    } else if (!mountedOnce.current || (resume && lastRun.current?.example === true)) {
      run(TRY_CHIP_INPUTS[0], true);
    }
    mountedOnce.current = true;
    return () => {
      interrupted.current = liveRunId.current !== null || debounceTimer.current !== undefined;
      clearTimeout(debounceTimer.current);
      debounceTimer.current = undefined;
      handle.current?.cancel();
      handle.current = null;
    };
  }, [run]);

  // No run while an IME composition is open in the Line; one LINE_DEBOUNCE_MS after it ends, if the input
  // changed meanwhile. The textarea calls these through compositionProps (ruling 108 g).
  const onCompositionStart = useCallback(() => {
    composing.current = true;
  }, []);
  const onCompositionEnd = useCallback(() => {
    composing.current = false;
    if (!changedWhileComposing.current) return;
    changedWhileComposing.current = false;
    clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => run(latestInput.current, false), LINE_DEBOUNCE_MS);
  }, [run]);

  // A new angle unit re-runs the last dispatched input, unless a newer input is about to run anyway.
  useEffect(() => {
    if (angleUnitRef.current === angleUnit) return;
    angleUnitRef.current = angleUnit;
    const last = lastRun.current;
    if (last === null || debounceTimer.current !== undefined || changedWhileComposing.current)
      return;
    run(last.input, last.example);
  }, [angleUnit, run]);

  // line:first-view:<runId> after the commit that first renders a view of that run (spec 4.3, E12).
  const { state, viewsRunId } = model;
  const viewCount = state.views.length;
  useEffect(() => {
    if (viewsRunId === null || viewCount === 0 || firstViewMarked.current === viewsRunId) return;
    firstViewMarked.current = viewsRunId;
    performance.mark(`line:first-view:${viewsRunId}`);
  }, [viewsRunId, viewCount]);

  return {
    input,
    setInput,
    commit,
    state,
    compositionProps: { onCompositionStart, onCompositionEnd },
  };
}
