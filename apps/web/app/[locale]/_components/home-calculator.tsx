'use client';

import dynamic from 'next/dynamic';

/** Placeholder shown while the client-only calculator chunk loads. */
function CalculatorSkeleton() {
  return (
    <div className="max-w-3xl mx-auto p-6">
      <div className="animate-pulse space-y-6">
        <div className="h-32 bg-muted rounded-xl" />
        <div className="grid grid-cols-5 gap-3">
          {Array.from({ length: 25 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length skeleton grid; positional index is the stable identity
            <div key={i} className="aspect-square bg-muted rounded-2xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

// Client-only rendering keeps Radix UI tabs from generating different IDs on server vs client.
const Calculator = dynamic(
  () => import('@/components/calculator/calculator').then((mod) => ({ default: mod.Calculator })),
  { ssr: false, loading: CalculatorSkeleton },
);

const InstallPWA = dynamic(
  () => import('@/components/install-pwa').then((mod) => ({ default: mod.InstallPWA })),
  { ssr: false },
);

/** Client island that mounts the client-only calculator, showing CalculatorSkeleton while its chunk loads. */
export function HomeCalculator() {
  return <Calculator />;
}

/** Client island that mounts the PWA install prompt. */
export function HomeInstallPrompt() {
  return <InstallPWA />;
}
