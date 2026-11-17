import { getTranslations } from 'next-intl/server';

export default async function Loading() {
  const t = await getTranslations('common');

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div role="status" className="text-center space-y-6">
        <div className="flex justify-center" aria-hidden="true">
          <div className="size-16 rounded-full border-4 border-primary/30 border-t-primary motion-safe:animate-spin" />
        </div>
        <div>
          <h2 className="mb-2 text-xl font-semibold text-foreground">{t('loadingApp')}</h2>
          <p className="text-muted-foreground">{t('initializing')}</p>
        </div>
      </div>
    </div>
  );
}
