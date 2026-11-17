'use client';

import { Cpu, Shield, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ZKPComputeVisualizer } from '@/components/algorithms/ZKPComputeVisualizer';
import { ZKPDemo } from '@/components/algorithms/ZKPDemo';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

/** Glass-morphism card style used across NextCalc chaos/algorithm pages. */
const GLASS_CARD =
  'bg-linear-to-br/oklab from-background/60 via-card/50 to-background/60 ' +
  'backdrop-blur-md border border-border ' +
  'shadow-[0_8px_32px_0_oklch(0_0_0_/_0.37)]';

export function ZeroKnowledgeContent() {
  const t = useTranslations('algorithms.zkp');
  const [activeTab, setActiveTab] = useState<'interactive' | 'gpu'>('interactive');

  return (
    <div className="space-y-6">
      {/* GPU acceleration callout */}
      <div
        className={`${GLASS_CARD} rounded-2xl p-4 flex items-start gap-3`}
        role="note"
        aria-label={t('webgpuAvailable')}
      >
        <div className="p-2 rounded-lg bg-indigo-500/15 border border-indigo-500/25 shrink-0">
          <Zap className="size-4 text-indigo-700 dark:text-indigo-400" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">{t('webgpuAvailable')}</p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            {t('webgpuDescription')}
          </p>
        </div>
      </div>

      {/* Main tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'interactive' | 'gpu')}>
        <TabsList
          className="grid w-full grid-cols-2 h-auto p-1 rounded-xl"
          style={{
            background: 'linear-gradient(135deg, rgba(10,8,28,0.55) 0%, rgba(18,14,42,0.55) 100%)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(90,70,180,0.25)',
            boxShadow: '0 4px 16px oklch(0 0 0 / 0.28), inset 0 1px 1px oklch(1 0 0 / 0.06)',
          }}
        >
          <TabsTrigger
            value="interactive"
            className="flex items-center gap-1.5 py-2.5 text-xs sm:text-sm rounded-lg data-[state=active]:bg-white/10 data-[state=active]:text-foreground data-[state=active]:shadow-md data-[state=inactive]:text-muted-foreground"
          >
            <Shield className="size-3.5 shrink-0" aria-hidden="true" />
            {t('interactiveProtocols')}
          </TabsTrigger>
          <TabsTrigger
            value="gpu"
            className="flex items-center gap-1.5 py-2.5 text-xs sm:text-sm rounded-lg data-[state=active]:bg-white/10 data-[state=active]:text-foreground data-[state=active]:shadow-md data-[state=inactive]:text-muted-foreground"
          >
            <Zap className="size-3.5 shrink-0" aria-hidden="true" />
            {t('gpuAcceleration')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="interactive" className="mt-6">
          <ZKPDemo />
        </TabsContent>

        <TabsContent value="gpu" className="mt-6">
          <ZKPComputeVisualizer roundCount={64} injectFailures={true} />

          {/* Backend comparison info */}
          <div className="mt-6 grid sm:grid-cols-2 gap-4">
            <section
              className={`${GLASS_CARD} rounded-xl p-4`}
              aria-label={t('webgpuBackendLabel')}
            >
              <div className="flex items-center gap-2 mb-2">
                <Zap className="size-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span className="text-sm font-semibold text-foreground">{t('webgpuPrimary')}</span>
              </div>
              <ul className="space-y-1 text-xs text-muted-foreground list-none">
                <li className="flex items-start gap-1.5">
                  <span
                    className="text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  >
                    •
                  </span>
                  {t.rich('webgpuBullet1', {
                    code: (chunks) => (
                      <code className="text-emerald-800 dark:text-emerald-300">{chunks}</code>
                    ),
                  })}
                </li>
                <li className="flex items-start gap-1.5">
                  <span
                    className="text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  >
                    •
                  </span>
                  {t('webgpuBullet2')}
                </li>
                <li className="flex items-start gap-1.5">
                  <span
                    className="text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  >
                    •
                  </span>
                  {t('webgpuBullet3')}
                </li>
                <li className="flex items-start gap-1.5">
                  <span
                    className="text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  >
                    •
                  </span>
                  {t('webgpuBullet4')}
                </li>
                <li className="flex items-start gap-1.5">
                  <span
                    className="text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  >
                    •
                  </span>
                  {t.rich('webgpuBullet5', {
                    code: (chunks) => (
                      <code className="text-emerald-800 dark:text-emerald-300">{chunks}</code>
                    ),
                  })}
                </li>
              </ul>
            </section>

            <section className={`${GLASS_CARD} rounded-xl p-4`} aria-label={t('cpuBackendLabel')}>
              <div className="flex items-center gap-2 mb-2">
                <Cpu className="size-4 text-amber-800 dark:text-amber-400" aria-hidden="true" />
                <span className="text-sm font-semibold text-foreground">{t('cpuFallback')}</span>
              </div>
              <ul className="space-y-1 text-xs text-muted-foreground list-none">
                <li className="flex items-start gap-1.5">
                  <span
                    className="text-amber-800 dark:text-amber-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  >
                    •
                  </span>
                  {t('cpuBullet1')}
                </li>
                <li className="flex items-start gap-1.5">
                  <span
                    className="text-amber-800 dark:text-amber-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  >
                    •
                  </span>
                  {t('cpuBullet2')}
                </li>
                <li className="flex items-start gap-1.5">
                  <span
                    className="text-amber-800 dark:text-amber-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  >
                    •
                  </span>
                  {t('cpuBullet3')}
                </li>
                <li className="flex items-start gap-1.5">
                  <span
                    className="text-amber-800 dark:text-amber-400 mt-0.5 shrink-0"
                    aria-hidden="true"
                  >
                    •
                  </span>
                  {t('cpuBullet4')}
                </li>
              </ul>
            </section>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
