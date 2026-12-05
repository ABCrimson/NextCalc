'use client';

import { worksheetJsonReplacer } from '@nextcalc/contracts';
import { Loader2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import {
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Button } from '@/components/ui/button';
import type { ActionResult } from '@/lib/actions/types';
import type {
  LoadWorksheetResult,
  SaveWorksheetResult,
  WorksheetErrorCode,
} from '@/lib/actions/worksheet';
import { loadWorksheet, saveWorksheet } from '@/lib/actions/worksheet';
import { useWorksheetStore, type WorksheetDocument } from '@/lib/stores/worksheet-store';

function EditorLoading() {
  const t = useTranslations('worksheet');
  return (
    <div className="flex items-center justify-center min-h-[60vh]" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4 text-muted-foreground rounded-2xl border border-border/50 px-10 py-8 bg-card">
        <Loader2 className="size-8 animate-spin" aria-hidden="true" />
        <p className="text-sm">{t('loadingEditor')}</p>
      </div>
    </div>
  );
}

const WorksheetEditor = dynamic(
  () =>
    import('@/components/worksheet/worksheet-editor').then((m) => ({
      default: m.WorksheetEditor,
    })),
  { ssr: false, loading: EditorLoading },
);

interface WorksheetClientWrapperProps {
  worksheetId?: string;
}

const initialSaveState: ActionResult<SaveWorksheetResult> = { success: false };
const initialLoadState: ActionResult<LoadWorksheetResult> = { success: false };

/** Autosave delay after the last edit. */
const AUTOSAVE_DEBOUNCE_MS = 1500;

/** Message key under `worksheet.autosave` for each save/load failure code. */
const ERROR_KEYS = {
  INVALID: 'invalid',
  UNAUTHENTICATED: 'signIn',
  CONFLICT: 'conflict',
  NOT_FOUND: 'notFound',
  FAILED: 'failed',
} as const satisfies Record<WorksheetErrorCode, string>;

function isWorksheetErrorCode(code: string | undefined): code is WorksheetErrorCode {
  return code !== undefined && Object.hasOwn(ERROR_KEYS, code);
}

/**
 * Loads a stored worksheet into the editor and autosaves edits.
 *
 * Autosave runs one save at a time. A save records the document it sends; on
 * success the store is marked clean only if the document is still that one,
 * otherwise it adopts the new version and saves again. Edits
 * made while a save is in flight are queued, never sent with a stale version.
 * Failures are shown; a version conflict (the worksheet changed in another
 * tab or session) pauses autosave until the user reloads, overwrites, or
 * saves a copy.
 */
export function WorksheetClientWrapper({
  worksheetId: initialWorksheetId,
}: WorksheetClientWrapperProps) {
  const t = useTranslations('worksheet.autosave');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saveState, saveAction, savePending] = useActionState(saveWorksheet, initialSaveState);
  const [loadState, loadAction] = useActionState(loadWorksheet, initialLoadState);
  // A save or load failure belongs to the visit that saw it: hiding the page (Activity) dismisses the
  // result on screen (preserving-ui-state.md, "Resetting stale status messages"), and a result that
  // arrives later is a new object, so it shows, also one that settles while the page is hidden.
  // Dismissal is by result identity, so a save or load in flight never brings the old alert back.
  // In development, Strict Mode runs this cleanup again when the page is shown (preserving-ui-state.md,
  // "State updated while hidden"), so there a failure that settled while hidden is dismissed too.
  // The conflict banner is not dismissed: it pauses autosave until the user chooses.
  const [dismissedSave, setDismissedSave] = useState<ActionResult<SaveWorksheetResult> | null>(
    null,
  );
  const [dismissedLoad, setDismissedLoad] = useState<ActionResult<LoadWorksheetResult> | null>(
    null,
  );
  const onScreenRef = useRef({ save: saveState, load: loadState });
  useLayoutEffect(() => {
    onScreenRef.current = { save: saveState, load: loadState };
  }, [saveState, loadState]);
  useLayoutEffect(
    () => () => {
      setDismissedSave(onScreenRef.current.save);
      setDismissedLoad(onScreenRef.current.load);
    },
    [],
  );
  /**
   * The document object the in-flight save carries, or null when idle. The
   * store replaces the object on every change, so identity tells whether the
   * document changed after dispatch.
   */
  const inFlightRef = useRef<WorksheetDocument | null>(null);
  /** An edit arrived while a save was in flight */
  const queuedRef = useRef(false);
  /** A version conflict pauses autosave; the ref is read by the debounced save */
  const [conflict, setConflictState] = useState<{ serverVersion: number } | null>(null);
  const conflictRef = useRef<{ serverVersion: number } | null>(null);
  const setConflict = useCallback((next: { serverVersion: number } | null) => {
    conflictRef.current = next;
    setConflictState(next);
  }, []);

  // Stable module-level Zustand store reference — never changes identity, so it is
  // intentionally omitted from the effect/callback dependency lists below.
  const store = useWorksheetStore;

  const requestLoad = useCallback(
    (worksheetId: string) => {
      const fd = new FormData();
      fd.set('worksheetId', worksheetId);
      startTransition(() => loadAction(fd));
    },
    [loadAction],
  );

  // Load worksheet from DB if ID provided
  useEffect(() => {
    if (initialWorksheetId) requestLoad(initialWorksheetId);
  }, [initialWorksheetId, requestLoad]);

  // Hydrate store when load completes.
  // Fork-on-open: non-owners get a detached local draft (worksheetId null,
  // version 0) so their edits autosave as a NEW worksheet they own instead of
  // 409-conflicting against the owner's row.
  // Each load result is applied once, because Activity re-runs this effect on
  // show with the kept useActionState result (preserving-ui-state.md,
  // "Tracking whether an Effect has run before"); a reload is a new result and
  // still applies.
  const appliedLoadRef = useRef(loadState);
  useEffect(() => {
    if (appliedLoadRef.current === loadState) return;
    appliedLoadRef.current = loadState;
    if (loadState.success && loadState.data) {
      const { worksheetId, title, cells, version, isOwner, visibility } = loadState.data;
      store.getState().hydrate({
        worksheetId,
        title,
        cells,
        version,
        visibility,
        ...(isOwner ? {} : { fork: true }),
      });
      setConflict(null);
    }
  }, [loadState, setConflict]);

  /** Sends the current document unless a save is already in flight (then queues). */
  const dispatchSave = useCallback(
    (expectedVersion?: number) => {
      const state = store.getState();
      if (!state.isDirty) return;
      if (inFlightRef.current !== null) {
        queuedRef.current = true;
        return;
      }
      const fd = new FormData();
      if (state.worksheetId) fd.set('worksheetId', state.worksheetId);
      fd.set('title', state.worksheet.title);
      fd.set('cells', JSON.stringify(state.worksheet.cells, worksheetJsonReplacer));
      fd.set('expectedVersion', String(expectedVersion ?? state.version));
      inFlightRef.current = state.worksheet;
      startTransition(() => saveAction(fd));
    },
    [saveAction],
  );

  const doSave = useCallback(() => {
    if (conflictRef.current === null) dispatchSave();
  }, [dispatchSave]);

  const onSaveSettled = useEffectEvent((result: ActionResult<SaveWorksheetResult>) => {
    const dispatched = inFlightRef.current;
    if (dispatched === null) return;
    inFlightRef.current = null;

    if (result.success && result.data) {
      const { version, worksheetId } = result.data;
      if (store.getState().worksheet === dispatched) {
        store.getState().markClean(version, worksheetId);
      } else {
        // Edited while saving: keep the row and its new version, stay dirty
        store.setState({ version, worksheetId });
        queuedRef.current = true;
      }
    } else if (result.code === 'CONFLICT' && result.data?.serverVersion !== undefined) {
      queuedRef.current = false;
      setConflict({ serverVersion: result.data.serverVersion });
      return;
    }

    if (queuedRef.current) {
      queuedRef.current = false;
      doSave();
    }
  });

  useEffect(() => {
    onSaveSettled(saveState);
  }, [saveState]);

  // Autosave: debounce on document changes
  useEffect(() => {
    const unsub = store.subscribe((state, prevState) => {
      if (state.isDirty && state.worksheet.updatedAt !== prevState.worksheet.updatedAt) {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(doSave, AUTOSAVE_DEBOUNCE_MS);
      }
    });
    return () => {
      unsub();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [doSave]);

  const handleReload = () => {
    const worksheetId = store.getState().worksheetId;
    if (worksheetId) requestLoad(worksheetId);
  };

  const handleOverwrite = () => {
    if (!conflict) return;
    setConflict(null);
    dispatchSave(conflict.serverVersion);
  };

  const handleSaveCopy = () => {
    const state = store.getState();
    state.hydrate({
      worksheetId: state.worksheetId ?? '',
      title: state.worksheet.title,
      cells: state.worksheet.cells,
      version: 0,
      fork: true,
    });
    store.setState({ isDirty: true });
    setConflict(null);
    dispatchSave();
  };

  const saveErrorCode =
    saveState !== dismissedSave &&
    !saveState.success &&
    saveState.code !== 'CONFLICT' &&
    isWorksheetErrorCode(saveState.code)
      ? saveState.code
      : null;
  const loadErrorCode =
    loadState !== dismissedLoad && !loadState.success && isWorksheetErrorCode(loadState.code)
      ? loadState.code
      : null;

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite">
        {savePending ? t('saving') : ''}
      </div>
      {loadErrorCode !== null && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-foreground"
        >
          {t('loadFailed')} {t(ERROR_KEYS[loadErrorCode])}
        </p>
      )}
      {saveErrorCode !== null && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-foreground"
        >
          {t('notSaved')} {t(ERROR_KEYS[saveErrorCode])}
        </p>
      )}
      {conflict !== null && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm"
        >
          <p className="flex-1">{t('conflict')}</p>
          <Button size="sm" variant="outline" onClick={handleReload}>
            {t('reload')}
          </Button>
          <Button size="sm" variant="outline" onClick={handleOverwrite}>
            {t('overwrite')}
          </Button>
          <Button size="sm" onClick={handleSaveCopy}>
            {t('saveCopy')}
          </Button>
        </div>
      )}
      <WorksheetEditor />
    </>
  );
}
