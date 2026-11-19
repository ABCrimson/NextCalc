'use client';

/**
 * The try-chips under the Line (spec 4.3 Empty): the same expressions in every locale, with localized
 * labels. S3 shows the first TRY_CHIPS_SHOWN (two); the third appears with the check view in S4. A pick
 * sets the input and commits (the caller does both).
 * @module components/line/try-chips
 */

import { useTranslations } from 'next-intl';
import type { ReactElement } from 'react';
import { TRY_CHIP_INPUTS, TRY_CHIPS_SHOWN } from '@/lib/line/messages';

export interface TryChipsProps {
  readonly onPick: (input: string) => void;
}

export function TryChips({ onPick }: TryChipsProps): ReactElement {
  const t = useTranslations('line');
  const labels = [t('tryChips.1.label'), t('tryChips.2.label'), t('tryChips.3.label')];
  return (
    <ul data-testid="line-try-chips" className="flex flex-wrap gap-2">
      {TRY_CHIP_INPUTS.slice(0, TRY_CHIPS_SHOWN).map((input, index) => (
        <li key={input}>
          <button
            type="button"
            data-try-chip={index + 1}
            onClick={() => onPick(input)}
            className="inline-flex items-baseline gap-2 rounded-md border border-border px-3 py-1 text-sm text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span>{labels[index]}</span>
            <code className="font-mono text-xs text-muted-foreground">{input}</code>
          </button>
        </li>
      ))}
    </ul>
  );
}
