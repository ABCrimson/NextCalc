'use client';

/**
 * The Read-as line (spec 4.3): the parsed input as maths in muted ink after "Read as", each rewrite
 * with a hairline underline and its sentence; or the input error sentence; or why the input is not
 * supported, with a link for units and matrices.
 * @module components/line/read-as
 */

import type { Classification } from '@nextcalc/math-engine/intent';
import { useTranslations } from 'next-intl';
import type { ReactElement } from 'react';
import { MathTex } from '@/components/math/math';
import { Link } from '@/i18n/navigation';
import { useLineTranslator } from '@/lib/line/messages';

export interface ReadAsProps {
  readonly classification: Classification | null;
}

/** The `position` an error message selects on (ruling 108 f): 1-based, or 'none' when there is none. */
export const errorPosition = (at: number | null): 'none' | number =>
  at === null ? 'none' : at + 1;

/** spec 5.6 Links: ink, a 1 px ink-muted underline at 0.2em, ink at 2 px on hover and focus. */
const LINK_CLASS =
  'underline decoration-1 decoration-muted-foreground underline-offset-[0.2em] hover:decoration-foreground hover:decoration-2 focus-visible:decoration-foreground focus-visible:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export function ReadAs({ classification }: ReadAsProps): ReactElement | null {
  const t = useTranslations('line');
  const lt = useLineTranslator();
  if (classification === null) return null;
  const { intent, rewrites, readAs } = classification;
  switch (intent.kind) {
    case 'empty':
      return null;
    case 'error':
      return (
        <p
          data-testid="line-error"
          data-error-code={intent.code}
          className="text-sm text-foreground"
        >
          {lt(`errors.${intent.code}`, {
            position: errorPosition(intent.at),
            ...(intent.hint === undefined ? {} : { hint: intent.hint }),
          })}
        </p>
      );
    case 'unsupported':
      return (
        <p
          data-testid="line-unsupported"
          data-unsupported-reason={intent.reason}
          className="text-sm text-foreground"
        >
          {intent.reason === 'units'
            ? t.rich('unsupported.units', {
                link: (chunks) => (
                  <Link href="/units" className={LINK_CLASS}>
                    {chunks}
                  </Link>
                ),
              })
            : intent.reason === 'matrix'
              ? t.rich('unsupported.matrix', {
                  link: (chunks) => (
                    <Link href="/matrix" className={LINK_CLASS}>
                      {chunks}
                    </Link>
                  ),
                })
              : lt(`unsupported.${intent.reason}`)}
        </p>
      );
    default:
      return (
        <div data-testid="line-read-as" className="flex flex-col gap-1 text-muted-foreground">
          <p className="flex flex-wrap items-baseline gap-2 text-sm">
            <span className="[font-variant-caps:all-small-caps]">{t('readAs')}</span>
            <MathTex tex={readAs} />
          </p>
          {rewrites.length > 0 && (
            <ul className="flex flex-col gap-0.5 text-xs">
              {rewrites.map((rewrite) => (
                <li
                  key={`${rewrite.at}:${rewrite.reason}`}
                  data-rewrite-reason={rewrite.reason}
                  className="underline decoration-1 decoration-muted-foreground underline-offset-4"
                >
                  {lt(`rewrites.${rewrite.reason}`, { from: rewrite.from, to: rewrite.to })}
                </li>
              ))}
            </ul>
          )}
        </div>
      );
  }
}
