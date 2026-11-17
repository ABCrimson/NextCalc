import { Loader2 } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

export default async function Loading() {
  const t = await getTranslations('common');

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div role="status">
        <Loader2
          className="size-8 text-muted-foreground motion-safe:animate-spin"
          aria-hidden="true"
        />
        <span className="sr-only">{t('loading')}</span>
      </div>
    </div>
  );
}
