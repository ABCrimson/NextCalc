'use client';

import type { CalculatorAction } from '@nextcalc/types';
import { BarChart3, Sigma } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { parseShareParams } from '@/lib/share';
import {
  useCalculatorAngleMode,
  useCalculatorDispatch,
  useCalculatorMemory,
  useCalculatorSetExpression,
  useCalculatorState,
  useCalculatorStatus,
} from '@/lib/stores/calculator-store';
import { Display } from './display';
import { History } from './history';
import { Keyboard } from './keyboard';
import { ShortcutsModal } from './shortcuts-modal';

export function Calculator() {
  const t = useTranslations('calc');
  // Performance-optimized selectors (prevents unnecessary re-renders)
  const state = useCalculatorState();
  const status = useCalculatorStatus();
  const dispatch = useCalculatorDispatch();
  const setExpression = useCalculatorSetExpression();
  const angleMode = useCalculatorAngleMode();
  const memory = useCalculatorMemory();

  // -------------------------------------------------------------------------
  // URL share param restoration
  //
  // On first mount, read `?expr=`, `?result=`, `?mode=`, `?angle=` (or the
  // opaque `?share=` blob) from the URL and pre-populate the calculator store.
  //
  // `useSearchParams` is safe here because this component is always wrapped
  // in <Suspense> by page.tsx — required by Next.js 16+ App Router.
  // -------------------------------------------------------------------------
  const searchParams = useSearchParams();
  const hasRestoredRef = useRef(false);

  // React 19.3 Effect Event: the share-param restore reads `searchParams`,
  // `dispatch` and `setExpression` non-reactively, so the mount Effect below
  // keeps a genuinely empty dependency list with no suppression. Reading the
  // initial URL once is exactly an "effect event" — latest values, not a
  // reactive trigger.
  const restoreFromShareParams = useEffectEvent(() => {
    // Only restore once per mount (guard against React 19 Strict Mode double-invoke)
    if (hasRestoredRef.current) return;
    hasRestoredRef.current = true;

    const parsed = parseShareParams(new URLSearchParams(searchParams.toString()));
    if (parsed.format === 'none') return;

    const { data } = parsed;

    // Restore mode before loading the expression so the engine uses it.
    // TypeScript narrows data.mode to ShareMode ('exact' | 'approximate') which
    // is structurally identical to the SET_MODE payload — no cast needed.
    if (data.mode !== undefined) {
      const mode = data.mode; // narrowed to 'exact' | 'approximate'
      void dispatch({ type: 'SET_MODE', payload: mode });
    }

    // Restore angle mode — ShareAngleMode ('deg' | 'rad') === AngleMode.
    if (data.angle !== undefined) {
      const angle = data.angle; // narrowed to 'deg' | 'rad'
      void dispatch({ type: 'SET_ANGLE_MODE', payload: angle });
    }

    // If a pre-computed result was shared, restore it via LOAD_HISTORY so the
    // display shows the expression + result without re-evaluating.
    if (data.result !== undefined) {
      const sharedResult = data.result; // narrowed to string
      void dispatch({
        type: 'LOAD_HISTORY',
        payload: {
          id: 'shared',
          expression: data.expression,
          result: sharedResult,
          timestamp: Date.now(),
        },
      });
      return;
    }

    // Otherwise restore the whole expression in one update so the user can
    // interact with it.
    if (data.expression) {
      setExpression(data.expression);
    }
  });

  // Run only on mount — the restore itself reads the (then-current) initial URL.
  useEffect(() => {
    restoreFromShareParams();
  }, []);

  const handleInput = (action: CalculatorAction) => {
    void dispatch(action);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 p-6">
      <Display
        expression={state.current}
        // Display reads the 'Error' result as its failure marker; the store keeps the
        // failure in `status`, so the marker exists only at this boundary.
        result={status === 'error' ? 'Error' : state.result}
        isPending={status === 'evaluating'}
        mode={state.mode}
        angle={state.angleMode}
      />
      <Keyboard onInput={handleInput} angleMode={angleMode} memory={memory} />

      {/* Quick Actions */}
      <div className="flex gap-3 justify-center">
        <Link href="/plot" className="flex-1 max-w-xs">
          <Button
            variant="outline"
            className="w-full bg-linear-to-r/oklab from-blue-600/10 to-indigo-600/10 hover:from-blue-600/20 hover:to-indigo-600/20 border-blue-500/30 hover:border-blue-500/50 transition-all"
            size="lg"
          >
            <BarChart3 className="size-5 mr-2" />
            <span className="font-semibold">{t('plotFunctions')}</span>
          </Button>
        </Link>

        <Link href="/symbolic" className="flex-1 max-w-xs">
          <Button
            variant="outline"
            className="w-full bg-linear-to-r/oklab from-purple-600/10 to-pink-600/10 hover:from-purple-600/20 hover:to-pink-600/20 border-purple-500/30 hover:border-purple-500/50 transition-all"
            size="lg"
          >
            <Sigma className="size-5 mr-2" />
            <span className="font-semibold">{t('symbolicMath')}</span>
          </Button>
        </Link>
      </div>

      <History
        entries={state.history}
        onSelect={(entry) => {
          void dispatch({ type: 'LOAD_HISTORY', payload: entry });
        }}
      />

      {/* Keyboard shortcuts modal — floating ? button + global hotkey */}
      <ShortcutsModal />
    </div>
  );
}
