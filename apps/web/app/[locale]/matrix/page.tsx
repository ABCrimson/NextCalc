import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { EigenPanel } from '@/components/calculator/eigen-panel';
import { MatrixFeatureCards } from '@/components/calculator/matrix-feature-cards';
import { MatrixPanel } from '@/components/calculator/matrix-panel';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'matrix' });
  // Bare title: the root layout's title template appends the site name.
  return { title: t('title'), description: t('description') };
}

/** Accent token per feature badge: static class names so Tailwind generates them. */
const BADGE_ACCENTS = {
  lu: 'border-accent-matrix/40 bg-accent-matrix/10 text-accent-matrix-fg',
  eigen: 'border-accent-symbolic/40 bg-accent-symbolic/10 text-accent-symbolic-fg',
  gaussJordan: 'border-accent-solver/40 bg-accent-solver/10 text-accent-solver-fg',
  complex: 'border-accent-complex/40 bg-accent-complex/10 text-accent-complex-fg',
} as const;

/** Card surface: the theme card colour with a faint matrix-accent tint, readable in both themes. */
const EXAMPLE_CARD_BACKGROUND =
  'color-mix(in oklab, var(--color-card), var(--color-accent-matrix) 8%)';

export default async function MatrixPage() {
  const t = await getTranslations('matrix');
  return (
    <div className="relative min-h-screen">
      {/* ─── Animated gradient background ─────────────────────────────── */}
      <div className="fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        {/* Base gradient */}
        <div className="absolute inset-0 bg-linear-to-br/oklab from-background via-background/95 to-background" />

        {/* Noise texture overlay using SVG feTurbulence */}
        <svg
          aria-hidden="true"
          className="absolute inset-0 size-full opacity-[0.025] pointer-events-none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <filter id="matrix-noise">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.65"
              numOctaves="3"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#matrix-noise)" />
        </svg>

        {/* Orb 1 – top-right: blue/indigo */}
        <div
          className="absolute -top-32 -right-32 size-[600px] rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, oklch(0.65 0.22 264 / 0.14) 0%, oklch(0.55 0.27 264 / 0.07) 60%, transparent 100%)',
            animation: 'float 20s ease-in-out infinite',
          }}
        />

        {/* Orb 2 – bottom-left: indigo/purple */}
        <div
          className="absolute -bottom-40 -left-40 size-[700px] rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, oklch(0.60 0.22 290 / 0.12) 0%, oklch(0.55 0.24 290 / 0.06) 60%, transparent 100%)',
            animation: 'float 26s ease-in-out infinite reverse',
          }}
        />

        {/* Orb 3 – center: subtle violet */}
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 size-[500px] rounded-full blur-3xl"
          style={{
            background: 'radial-gradient(circle, oklch(0.62 0.18 275 / 0.08) 0%, transparent 70%)',
            animation: 'float 32s ease-in-out infinite 8s',
          }}
        />

        {/* Subtle dot grid */}
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle, oklch(0.55 0.02 264 / 0.14) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />
      </div>

      {/* ─── Page content ──────────────────────────────────────────────── */}
      <div className="container mx-auto max-w-6xl py-12 px-4 relative">
        {/* Header */}
        <header className="mb-10">
          <div className="flex items-center gap-4 mb-3">
            {/* Icon badge */}
            <div className="p-3 rounded-2xl border border-accent-matrix/40 bg-accent-matrix/15 shrink-0">
              <span
                className="text-3xl font-mono font-bold leading-none select-none text-accent-matrix-fg"
                aria-hidden="true"
              >
                M
              </span>
            </div>

            <div>
              {/* Gradient heading */}
              <h1 className="text-4xl font-bold heading-gradient">{t('pageTitle')}</h1>
              <p className="text-base text-muted-foreground mt-1">{t('pageSubtitle')}</p>
            </div>
          </div>

          {/* Feature badges */}
          <div className="flex flex-wrap gap-2 mt-4">
            {(Object.keys(BADGE_ACCENTS) as (keyof typeof BADGE_ACCENTS)[]).map((key) => (
              <span
                key={key}
                className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border ${BADGE_ACCENTS[key]}`}
              >
                {t(`badge.${key}`)}
              </span>
            ))}
          </div>
        </header>

        {/* Main matrix panel with glass morphism card wrapper */}
        <div className="rounded-xl border border-border backdrop-blur-md bg-card/50 shadow-lg overflow-hidden">
          <MatrixPanel />
        </div>

        {/* Eigenvalue & Eigenvector Section */}
        <section className="mt-10" aria-labelledby="eigen-section-heading">
          <h2
            id="eigen-section-heading"
            className="text-2xl font-semibold mb-4 flex items-center gap-2"
          >
            <span
              className="inline-flex items-center justify-center size-8 rounded-lg bg-accent-matrix text-white text-sm font-bold"
              aria-hidden="true"
            >
              λ
            </span>
            <span className="heading-gradient">{t('eigenSection')}</span>
          </h2>
          {/* Glass morphism wrapper for eigen panel */}
          <div className="rounded-xl border border-border backdrop-blur-md bg-card/50 shadow-lg overflow-hidden">
            <EigenPanel />
          </div>
        </section>

        {/* Features section with staggered Framer Motion cards */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-semibold heading-gradient">{t('features')}</h2>

          {/* Client component: staggered Framer Motion entrance animations */}
          <MatrixFeatureCards />
        </section>

        {/* Example Usage section */}
        <section className="mt-12" aria-labelledby="examples-heading">
          <h2 id="examples-heading" className="text-2xl font-semibold mb-6 heading-gradient">
            {t('exampleUsage')}
          </h2>

          <div className="space-y-3">
            {(
              [
                {
                  key: 'multiplication',
                  label: t('exampleLabels.multiplication'),
                  text: 'text-accent-symbolic-fg',
                  border: 'border-accent-symbolic/30',
                  lines: [
                    { prefix: `${t('matrixA')}:`, value: '[[1, 2], [3, 4]]' },
                    { prefix: `${t('matrixB')}:`, value: '[[5, 6], [7, 8]]' },
                    { prefix: 'A × B:', value: '[[19, 22], [43, 50]]' },
                  ],
                },
                {
                  key: 'determinant',
                  label: t('determinant'),
                  text: 'text-accent-solver-fg',
                  border: 'border-accent-solver/30',
                  lines: [
                    { prefix: `${t('matrixA')}:`, value: '[[1, 2], [3, 4]]' },
                    { prefix: 'det(A):', value: '-2' },
                  ],
                },
                {
                  key: 'inverse',
                  label: t('exampleLabels.inverse'),
                  text: 'text-accent-complex-fg',
                  border: 'border-accent-complex/30',
                  lines: [
                    { prefix: `${t('matrixA')}:`, value: '[[1, 2], [3, 4]]' },
                    { prefix: 'A⁻¹:', value: '[[-2, 1], [1.5, -0.5]]' },
                  ],
                },
              ] as const
            ).map(({ key, label, text, border, lines }) => (
              <div
                key={key}
                className={`group relative p-4 rounded-xl border transition-all duration-200 hover:scale-[1.005] backdrop-blur-md ${border}`}
                style={{ background: EXAMPLE_CARD_BACKGROUND }}
              >
                <span
                  className={`text-xs font-semibold uppercase tracking-wider block mb-2 ${text}`}
                >
                  {label}
                </span>
                {lines.map(({ prefix, value }, i) => (
                  <div
                    key={prefix}
                    className={`font-mono text-sm text-foreground overflow-x-auto whitespace-nowrap ${i > 0 ? 'mt-1' : ''}`}
                  >
                    <span className={`font-semibold ${text}`}>{prefix}</span> {value}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
