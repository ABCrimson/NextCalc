'use client';

/**
 * The Line (spec 4.2, 4.3): one input whose views are computed and checked in the compute worker
 * through useLine and drawn only when Proved or Checked (P7). It owns the page keys `/` and Escape
 * (E19: one document keydown listener in the capture phase; `/` is left alone in editable fields
 * and inside the Keypad disclosure), the one polite status region `#line-status` (spec 4.5), the
 * visible status line, the assumption chips (spec:1309) and the STIX Two Math warm-up on the first
 * focus or pointer entry (spec 5.3). It dims the views of an earlier run while a newer run is pending
 * or running (spec 4.3 Stale views, ruling 108 h).
 * @module components/line/line
 */

import type { ViewResult } from '@nextcalc/math-engine/intent';
import type { AssumptionId } from '@nextcalc/math-engine/verify';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactElement, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { warmMathFont } from '@/components/math/math';
import { isEditableTarget } from '@/components/plots/is-editable-target';
import { useLineTranslator } from '@/lib/line/messages';
import { LINE_ANNOUNCE_MIN_INTERVAL_MS, LINE_STATUS_DELAY_MS, useLine } from '@/lib/line/use-line';
import { cn } from '@/lib/utils';
import { LINE_INPUT_ID, LineInput } from './line-input';
import { errorPosition, ReadAs } from './read-as';
import { TryChips } from './try-chips';
import { isShownView, ViewList } from './view-list';
import { WithheldNote } from './withheld-note';

export interface LineProps {
  readonly initialInput?: string;
  readonly angleUnit: 'rad' | 'deg';
}

/** The Keypad disclosure (Task 27); `/` typed inside it belongs to the keypad (E19). */
const KEYPAD_SELECTOR = '#keypad-disclosure';

type ChipId = Extract<AssumptionId, 'angle.radians' | 'angle.degrees' | 'log.natural'>;

/** spec:1309: the angle chip and the log chip, each from the first receipt of the run that lists it. */
function assumptionChips(views: readonly ViewResult[]): ChipId[] {
  const first = (wanted: readonly ChipId[]): ChipId | undefined => {
    for (const view of views) {
      for (const assumption of view.receipt.assumptions) {
        const match = wanted.find((id) => id === assumption.id);
        if (match !== undefined) return match;
      }
    }
    return undefined;
  };
  const chips: ChipId[] = [];
  const angle = first(['angle.radians', 'angle.degrees']);
  if (angle !== undefined) chips.push(angle);
  const log = first(['log.natural']);
  if (log !== undefined) chips.push(log);
  return chips;
}

export function Line({ initialInput, angleUnit }: LineProps): ReactElement {
  const t = useTranslations('line');
  const tWitness = useTranslations('witness');
  const lt = useLineTranslator();
  const locale = useLocale();
  const { input, setInput: setLineInput, commit, state, compositionProps } = useLine({ angleUnit });
  const rootRef = useRef<HTMLDivElement>(null);
  const readAsId = useId();
  const statusTextId = useId();
  // Whether the visitor (or initialInput) has set the input: from then on nothing is reserved (row 34 below).
  const [edited, setEdited] = useState(initialInput !== undefined && initialInput !== '');
  const setInput = (value: string) => {
    setEdited(true);
    setLineInput(value);
  };

  // initialInput runs once, as typed input (replacing the example run).
  const initialRef = useRef(initialInput);
  const runInitial = useEffectEvent(() => {
    const value = initialRef.current;
    initialRef.current = undefined;
    if (value === undefined || value === '') return;
    setInput(value);
    commit();
  });
  useEffect(() => {
    runInitial();
  }, []);

  // spec 5.3: start the STIX Two Math load on the first focus or pointer entry, once.
  useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    const warm = () => {
      warmMathFont();
      root.removeEventListener('focusin', warm);
      root.removeEventListener('pointerenter', warm);
    };
    root.addEventListener('focusin', warm);
    root.addEventListener('pointerenter', warm);
    return () => {
      root.removeEventListener('focusin', warm);
      root.removeEventListener('pointerenter', warm);
    };
  }, []);

  // E19: `/` focuses the Line from anywhere but a field or the Keypad; Escape clears, then blurs.
  const onDocumentKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const field = document.getElementById(LINE_INPUT_ID);
    if (!(field instanceof HTMLTextAreaElement)) return;
    const { target } = event;
    if (
      event.code === 'Slash' &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      if (isEditableTarget(target)) return;
      if (target instanceof Element && target.closest(KEYPAD_SELECTOR) !== null) return;
      event.preventDefault();
      field.focus();
      return;
    }
    if (event.key === 'Escape' && target === field) {
      if (input === '') field.blur();
      else setInput('');
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onDocumentKeyDown(event);
    document.addEventListener('keydown', listener, { capture: true });
    return () => document.removeEventListener('keydown', listener, { capture: true });
  }, []);

  // "Checking" only after 300 ms of running (spec 4.3 Status line); never a pulse (H12).
  const [checkingShown, setCheckingShown] = useState(false);
  useEffect(() => {
    if (state.status !== 'running') return;
    const timer = setTimeout(() => setCheckingShown(true), LINE_STATUS_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setCheckingShown(false);
    };
  }, [state.status]);

  const shownViews = state.views.filter((view) => isShownView(view, state.withheld));
  const names = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
    shownViews.map((view) => lt(`views.${view.id}.title`)),
  );
  const settledText = t('status.settled', { count: shownViews.length, names });
  const statusText =
    state.status === 'settled'
      ? settledText
      : state.status === 'running' && checkingShown
        ? t('status.checking')
        : '';

  // What #line-status says for this run (spec 4.5); null: nothing to say.
  const intent = state.classification?.intent;
  let desired: string | null = null;
  if (!state.example) {
    if (state.status === 'settled') {
      const rewrites =
        state.classification?.rewrites.map((rewrite) =>
          lt(`rewrites.${rewrite.reason}`, { from: rewrite.from, to: rewrite.to }),
        ) ?? [];
      desired = [...rewrites, settledText].join(' ');
    } else if (state.status === 'error' && intent?.kind === 'error') {
      desired = lt(`errors.${intent.code}`, {
        position: errorPosition(intent.at),
        ...(intent.hint === undefined ? {} : { hint: intent.hint }),
      });
    } else if (state.status === 'unsupported' && intent?.kind === 'unsupported') {
      desired =
        intent.reason === 'units'
          ? t.markup('unsupported.units', { link: (chunks) => chunks })
          : intent.reason === 'matrix'
            ? t.markup('unsupported.matrix', { link: (chunks) => chunks })
            : lt(`unsupported.${intent.reason}`);
    }
  }

  // Once per run, at most once per LINE_ANNOUNCE_MIN_INTERVAL_MS; a newer run replaces a pending one.
  // Keyed by run, so a settled run whose sentence repeats the previous one still mounts a new node and is heard.
  const [announcement, setAnnouncement] = useState<{
    readonly runId: number;
    readonly text: string;
  } | null>(null);
  const lastAnnounced = useRef<{ runId: number | null; at: number }>({
    runId: null,
    at: Number.NEGATIVE_INFINITY,
  });
  useEffect(() => {
    const runId = state.runId;
    if (desired === null || runId === null || lastAnnounced.current.runId === runId) return;
    const wait = Math.max(0, lastAnnounced.current.at + LINE_ANNOUNCE_MIN_INTERVAL_MS - Date.now());
    const timer = setTimeout(() => {
      lastAnnounced.current = { runId, at: Date.now() };
      setAnnouncement({ runId, text: desired });
    }, wait);
    return () => clearTimeout(timer);
  }, [desired, state.runId]);

  const chips = assumptionChips(shownViews);
  const chipLabel = (id: ChipId): string =>
    id === 'angle.radians'
      ? t('angle.rad')
      : id === 'angle.degrees'
        ? t('angle.deg')
        : tWitness('assumptions.log.natural');

  // Ruling 108 h: the views are stale while status is pending or running and their run is not state.runId.
  // useLine replaces state.views only together with the runId it belongs to (an event of the current run,
  // clearing, the first input after the example, a hard timeout), so the runId seen with a new views array is
  // the views' run; it is kept from the render that first saw the array (the "previous value in state, updated
  // conditionally" pattern, so no ref is read during render).
  const [viewsOf, setViewsOf] = useState({ views: state.views, runId: state.runId });
  if (viewsOf.views !== state.views) setViewsOf({ views: state.views, runId: state.runId });
  const viewsRunId = viewsOf.views === state.views ? viewsOf.runId : state.runId;
  const stale =
    (state.status === 'pending' || state.status === 'running') && viewsRunId !== state.runId;

  // Register row 34: from the first HTML until the example run settles, the example's frame holds the space its
  // Read-as line and views take when settled, so nothing in view moves when they land. Released when the run
  // settles or the visitor edits; a cleared Line reserves nothing. Heights measured on the production build
  // (2026-11-19, 8 locales, widths 360 to 1536 px): the Read-as line 21.31 px everywhere; the views region
  // (Graph 426 + Roots 136 + Derivative 107.22 + two 24 px gaps) 717.22 px at every width from 640 px, and
  // 717.22 to 757.22 px from 360 to 390 px, where a locale's Roots or Derivative wraps a line. Rounded down,
  // so releasing the reservation never moves anything up.
  const reserving =
    !edited &&
    input === '' &&
    state.status !== 'settled' &&
    (state.example || (state.status === 'empty' && state.runId === null));

  return (
    <div
      ref={rootRef}
      data-testid="line"
      data-line-status={state.status}
      data-example={state.example ? 'true' : 'false'}
      className="flex flex-col gap-4"
    >
      <LineInput
        value={input}
        onChange={setInput}
        onCommit={commit}
        errorAt={intent?.kind === 'error' ? (intent.at ?? 0) : null}
        describedBy={`${readAsId} ${statusTextId}`}
        compositionProps={compositionProps}
      />
      <div id={readAsId} className={cn('flex flex-col gap-1', reserving && 'min-h-[21px]')}>
        <ReadAs classification={state.classification} />
        {chips.length > 0 && (
          <ul data-testid="line-assumptions" className="flex flex-wrap gap-2">
            {chips.map((id) => (
              <li
                key={id}
                data-assumption={id}
                className="rounded-sm border border-border px-1.5 text-xs text-muted-foreground"
              >
                {chipLabel(id)}
              </li>
            ))}
          </ul>
        )}
      </div>
      <TryChips
        onPick={(value) => {
          setInput(value);
          commit();
        }}
      />
      <p
        id={statusTextId}
        data-testid="line-status-text"
        className="min-h-5 text-sm text-muted-foreground"
      >
        {statusText}
      </p>
      <div id="line-status" role="status" aria-live="polite" className="sr-only">
        {announcement !== null && <span key={announcement.runId}>{announcement.text}</span>}
      </div>
      {((state.example && shownViews.length > 0) || reserving) && (
        <p
          data-testid="line-example"
          className="text-xs text-muted-foreground [font-variant-caps:all-small-caps]"
        >
          {t('example')}
        </p>
      )}
      {/* group/views: a stale Graph view's box dims with the text (graph-view.tsx, spec 4.3 Stale views). */}
      <div
        aria-busy={stale}
        className={cn(
          'group/views',
          stale && '**:text-muted-foreground',
          reserving && 'min-h-[717px]',
        )}
      >
        <ViewList views={state.views} withheld={state.withheld} />
      </div>
      {state.status === 'settled' && <WithheldNote withheld={state.withheld} />}
    </div>
  );
}
