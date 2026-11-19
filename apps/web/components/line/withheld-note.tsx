'use client';

/**
 * The quiet note of withheld views (spec 4.3 Withheld, P7): "N results withheld" as a disclosure
 * listing each view's name and reason, never a value. The S5 "Report this" link is not drawn in S3.
 * @module components/line/withheld-note
 */

import { useTranslations } from 'next-intl';
import type { ReactElement } from 'react';
import { useLineTranslator } from '@/lib/line/messages';
import type { Withheld } from '@/lib/line/use-line';

export interface WithheldNoteProps {
  readonly withheld: readonly Withheld[];
}

export function WithheldNote({ withheld }: WithheldNoteProps): ReactElement | null {
  const t = useTranslations('line');
  const lt = useLineTranslator();
  if (withheld.length === 0) return null;
  return (
    <details data-testid="line-withheld" className="text-sm text-muted-foreground">
      <summary className="cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {t('withheld.summary', { count: withheld.length })}
      </summary>
      <ul className="mt-1 flex flex-col gap-0.5 ps-4">
        {withheld.map((item) => (
          <li
            key={item.id}
            data-withheld-view={item.id}
            data-withheld-reason={item.reason}
            className="flex flex-wrap gap-2"
          >
            <span className="text-foreground">{lt(`views.${item.id}.title`)}</span>
            <span>{lt(`withheld.${item.reason}`)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
