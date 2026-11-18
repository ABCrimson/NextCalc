'use client';

/**
 * Functional verdict seal (S1; the drawn seal arrives in S4): an inline-SVG glyph and the verdict
 * word, never colour alone (P12). Pending shows nothing for 150 ms, then a static dotted ring and
 * the word "Checking" (controller ruling 94).
 */
import type { Verdict } from '@nextcalc/math-engine/verify';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { useWitnessTranslator } from '@/lib/witness/use-witness-translator';
import { Check, Cross, Diamond, DottedRing } from './glyphs';

export interface VerdictSealProps {
  readonly verdict: Verdict | 'pending';
  readonly summary?: string;
  readonly size?: 'sm' | 'md';
}

const TONE: Readonly<Record<Verdict, string>> = {
  proved: 'text-green-700 dark:text-green-400',
  checked: 'text-blue-700 dark:text-blue-400',
  unverified: 'text-muted-foreground',
  refuted: 'text-red-700 dark:text-red-400',
};

const GLYPH = { proved: Diamond, checked: Check, unverified: DottedRing, refuted: Cross } as const;

export function VerdictSeal({ verdict, summary, size = 'md' }: VerdictSealProps) {
  const t = useWitnessTranslator();
  const [showPending, setShowPending] = useState(false);

  useEffect(() => {
    if (verdict !== 'pending') return;
    const timer = setTimeout(() => setShowPending(true), 150);
    return () => {
      clearTimeout(timer);
      // A later pending starts its 150 ms again instead of showing the ring at once.
      setShowPending(false);
    };
  }, [verdict]);

  const text = size === 'sm' ? 'text-xs' : 'text-sm';
  if (verdict === 'pending') {
    if (!showPending) return null;
    return (
      <output
        aria-busy="true"
        aria-label={t('verdict.pending.label')}
        className={cn('inline-flex items-center gap-1.5 text-muted-foreground', text)}
      >
        <DottedRing />
        <span>{t('verdict.pending.label')}</span>
      </output>
    );
  }
  const word = t(`verdict.${verdict}.label`);
  const label = summary === undefined ? word : `${word} · ${summary}`;
  const Glyph = GLYPH[verdict];
  return (
    <output
      aria-label={label}
      className={cn('inline-flex items-center gap-1.5 font-medium', TONE[verdict], text)}
    >
      <Glyph />
      <span>{word}</span>
      {summary === undefined ? null : (
        <>
          {' '}
          <span className="font-normal text-muted-foreground">· {summary}</span>
        </>
      )}
    </output>
  );
}
