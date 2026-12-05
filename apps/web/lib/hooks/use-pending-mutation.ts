import type { Cache, DocumentNode, OperationVariables, TypedDocumentNode } from '@apollo/client';
import { useMutation } from '@apollo/client/react';
import { useCallback, useState } from 'react';

/**
 * A busy flag for client work that runs outside any transition.
 *
 * An async function passed to `startTransition` makes an async action, and the React that Next
 * bundles for the browser gives every transition started while one is pending the same lane,
 * finished only when every pending action settles
 * (next/dist/compiled/react-dom/cjs/react-dom-client.production.js, `entangleAsyncAction` and
 * `requestTransitionLane`). Next commits a client navigation in `startTransition`, so a dynamic
 * import or an engine computation awaited in such an action holds the way off the page until it
 * settles. Client work of unbounded length therefore runs outside any transition, and this hook
 * keeps its busy flag.
 *
 * Returns `[pending, track]`. `track(run)` calls `run` and returns its promise unchanged, so a
 * caller's `await` and `try`/`catch` behave as without it. `pending` counts the runs in flight:
 * each call adds one, and each run takes one away when its promise settles, resolved or rejected.
 * React applies those updates to a page hidden under Activity as to a visible one
 * (next/dist/docs/app/guides/preserving-ui-state.md, "State updated while hidden"), so the flag is
 * right on return. `pending` stays true until the last of overlapping runs settles.
 */
export function usePendingTask() {
  const [inFlight, setInFlight] = useState(0);

  const track = useCallback(<T>(run: () => Promise<T>): Promise<T> => {
    const settle = () => setInFlight((count) => count - 1);
    setInFlight((count) => count + 1);
    let result: Promise<T>;
    try {
      result = run();
    } catch (error) {
      settle();
      throw error;
    }
    // A second chain that never rejects; the caller gets the run's own promise, rejection and all.
    result.then(settle, settle);
    return result;
  }, []);

  return [inFlight > 0, track] as const;
}

/**
 * Apollo's `useMutation` with a busy flag that survives an Activity hide.
 *
 * With Cache Components on, a client navigation hides a page under React Activity, and a hide
 * runs every Effect cleanup as an unmount does (next/dist/docs/app/guides/preserving-ui-state.md,
 * "Effect and media cleanup"). The installed `useMutation`
 * (@apollo/client/react/hooks/useMutation.js:98-104) marks itself unmounted in such a cleanup,
 * and stores a result only while it is mounted (:60-63 on resolve, :71-82 on reject). A mutation
 * that settles while the page is hidden therefore leaves its `loading` true for good: the re-run
 * on show only marks the hook mounted again (:100), and nothing replays the dropped result.
 *
 * `pending` is `usePendingTask`'s flag instead, tracking each call until Apollo's promise
 * settles, resolved or rejected, so it is right on return and stays true until the last of
 * overlapping calls settles.
 *
 * Takes the arguments `useMutation` takes; `variables` set in `options` do not make any variable
 * optional at the call, so each call passes its own. Returns `[execute, { pending }]`: `execute` calls Apollo's mutate function and
 * returns its promise unchanged, so a caller's `await`, `try`/`catch`, `onCompleted` and
 * `onError` behave as they do with `useMutation`.
 */
export function usePendingMutation<TData, TVariables extends OperationVariables>(
  mutation: DocumentNode | TypedDocumentNode<TData, TVariables>,
  options?: useMutation.Options<
    NoInfer<TData>,
    NoInfer<TVariables>,
    Cache.Implementation,
    Record<never, never>
  >,
) {
  const [mutate] = useMutation(mutation, options);
  const [pending, track] = usePendingTask();

  const execute = useCallback(
    (...args: Parameters<typeof mutate>): ReturnType<typeof mutate> => track(() => mutate(...args)),
    [mutate, track],
  );

  return [execute, { pending }] as const;
}
