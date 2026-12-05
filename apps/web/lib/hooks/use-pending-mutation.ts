import type { Cache, DocumentNode, OperationVariables, TypedDocumentNode } from '@apollo/client';
import { useMutation } from '@apollo/client/react';
import { useCallback, useState } from 'react';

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
 * `pending` is this hook's own state instead. It counts the calls in flight: each call adds one,
 * and each call takes one away when Apollo's promise settles, resolved or rejected. React applies
 * those updates to a hidden page as to a visible one (preserving-ui-state.md, "State updated
 * while hidden"), so the flag is right on return. `pending` stays true until the last of
 * overlapping calls settles.
 *
 * Takes the arguments `useMutation` takes, except that `options` sets no `variables`: each call
 * passes its own. Returns `[execute, { pending }]`: `execute` calls Apollo's mutate function and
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
  const [inFlight, setInFlight] = useState(0);

  const execute = useCallback(
    (...args: Parameters<typeof mutate>): ReturnType<typeof mutate> => {
      const settle = () => setInFlight((count) => count - 1);
      setInFlight((count) => count + 1);
      let result: ReturnType<typeof mutate>;
      try {
        result = mutate(...args);
      } catch (error) {
        settle();
        throw error;
      }
      // A second chain that never rejects; the caller gets Apollo's own promise, rejection and all.
      result.then(settle, settle);
      return result;
    },
    [mutate],
  );

  return [execute, { pending: inFlight > 0 }] as const;
}
