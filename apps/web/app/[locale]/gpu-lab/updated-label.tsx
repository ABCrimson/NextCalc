'use client';
/**
 * The "Updated {time}" footer of a gpu-lab card. The time is relative to the
 * browser's clock once it is known (useNow), and the absolute date before, so
 * the server HTML and the hydration render agree. An instant the Date
 * constructor cannot parse renders nothing; one after the browser's clock
 * reads as now.
 */
import { useFormatter, useTranslations } from 'next-intl';
import { ABSOLUTE_DATE } from '@/components/ui/relative-time';
import { useNow } from '@/lib/time/use-now';

export function UpdatedLabel({ date }: { readonly date: string }): string | null {
  const t = useTranslations('gpuLab');
  const format = useFormatter();
  const now = useNow();
  const instant = new Date(date);
  if (Number.isNaN(instant.getTime())) return null;
  const past = now !== null && instant.getTime() > now.getTime() ? now : instant;
  const time =
    now === null ? format.dateTime(instant, ABSOLUTE_DATE) : format.relativeTime(past, { now });
  return t('updated', { time });
}
