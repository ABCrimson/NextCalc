'use client';

import { m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { SolverPanel } from '@/components/calculator/solver-panel';

// ---------------------------------------------------------------------------
// Animation variants
// ---------------------------------------------------------------------------

const containerVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.15,
    },
  },
} as const;

const itemVariants = {
  hidden: { opacity: 0, y: 24, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.45, ease: [0.25, 0.46, 0.45, 0.94] },
  },
} as const;

const headerVariants = {
  hidden: { opacity: 0, y: -16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] },
  },
} as const;

// ---------------------------------------------------------------------------
// Theme accents
// ---------------------------------------------------------------------------

/** Feature accent tokens defined in globals.css (`--color-accent-<name>` and `-fg`). */
type Accent = 'solver' | 'plot' | 'symbolic' | 'algorithms' | 'complex';

/** Fill tint of a surface: the card colour with a faint accent wash, legible in both themes. */
const tint = (accent: Accent, percent: number) =>
  `color-mix(in oklab, var(--color-card), var(--color-accent-${accent}) ${percent}%)`;

/** Border or glow colour: the accent fill token at a given opacity. */
const edge = (accent: Accent, percent: number) =>
  `color-mix(in oklab, var(--color-accent-${accent}) ${percent}%, transparent)`;

/** Accent text colour (4.5:1 on background and card in both themes). */
const ink = (accent: Accent) => `var(--color-accent-${accent}-fg)`;

// ---------------------------------------------------------------------------
// Feature card data
// ---------------------------------------------------------------------------

interface FeatureCard {
  /** Key under `solver.page.cards`. */
  id: 'linear' | 'quadratic' | 'transcendental' | 'complex';
  formula: string;
  accent: Accent;
}

const featureCards: readonly FeatureCard[] = [
  { id: 'linear', formula: 'ax + b = c', accent: 'solver' },
  { id: 'quadratic', formula: 'ax² + bx + c = 0', accent: 'symbolic' },
  { id: 'transcendental', formula: 'f(x) = 0', accent: 'algorithms' },
  { id: 'complex', formula: 'x = a + bi', accent: 'complex' },
];

const featureBadges = [
  { id: 'linearQuadratic', accent: 'solver' },
  { id: 'newtonRaphson', accent: 'algorithms' },
  { id: 'complexRoots', accent: 'symbolic' },
  { id: 'stepByStep', accent: 'complex' },
] as const satisfies readonly { id: string; accent: Accent }[];

// ---------------------------------------------------------------------------
// Example row data
// ---------------------------------------------------------------------------

const examples = [
  { id: 'linear', accent: 'solver', equation: '2*x + 5 = 13', solution: 'x = 4' },
  { id: 'quadratic', accent: 'symbolic', equation: 'x^2 − 5*x + 6 = 0', solution: 'x = 2, x = 3' },
  { id: 'complex', accent: 'complex', equation: 'x^2 + 1 = 0', solution: 'x = i, x = −i' },
  { id: 'transcendental', accent: 'algorithms', equation: 'sin(x) − 0.5 = 0', solution: null },
] as const satisfies readonly {
  id: string;
  accent: Accent;
  equation: string;
  solution: string | null;
}[];

const tipIds = ['format', 'variable', 'complex', 'precision'] as const;

// ---------------------------------------------------------------------------
// Feature card component
// ---------------------------------------------------------------------------

function FeatureCard({ card }: { card: FeatureCard }) {
  const t = useTranslations('solver.page.cards');
  const { id, formula, accent } = card;

  return (
    <m.div
      variants={itemVariants}
      whileHover={{ scale: 1.025, y: -3 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="group relative p-6 rounded-xl overflow-hidden border backdrop-blur-md cursor-default"
      style={{
        background: tint(accent, 8),
        borderColor: edge(accent, 40),
        boxShadow: `0 0 20px ${edge(accent, 15)}`,
      }}
    >
      <div className="relative min-w-0">
        {/* Accent dot + formula */}
        <div className="flex items-center gap-2 mb-3">
          <div
            className="size-2 rounded-full shrink-0"
            style={{ background: `var(--color-accent-${accent})` }}
            aria-hidden="true"
          />
          <div className="overflow-x-auto">
            <h3
              className="text-lg font-semibold font-mono whitespace-nowrap"
              style={{ color: ink(accent) }}
            >
              {formula}
            </h3>
          </div>
        </div>

        {/* Type badge */}
        <p
          className="text-xs font-semibold mb-2 px-2 py-0.5 rounded-full inline-block border"
          style={{
            background: tint(accent, 14),
            borderColor: edge(accent, 40),
            color: ink(accent),
          }}
        >
          {t(`${id}.title`)}
        </p>

        {/* Description */}
        <p className="text-sm mt-2 text-foreground">{t(`${id}.description`)}</p>
      </div>
    </m.div>
  );
}

// ---------------------------------------------------------------------------
// Main exported component
// ---------------------------------------------------------------------------

export function SolverPageContent() {
  const t = useTranslations('solver');
  return (
    <div className="relative min-h-screen">
      {/* ------------------------------------------------------------------ */}
      {/* Animated background                                                  */}
      {/* ------------------------------------------------------------------ */}
      <div className="fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        {/* Base gradient */}
        <div className="absolute inset-0 bg-linear-to-br/oklab from-background via-background/95 to-background" />

        {/* Orb 1 — emerald, top-right */}
        <m.div
          className="absolute -top-32 -right-32 size-[600px] rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, oklch(0.65 0.18 155 / 0.13) 0%, oklch(0.55 0.14 155 / 0.06) 60%, transparent 100%)',
          }}
          animate={{ y: [0, -20, 0], x: [0, 10, 0] }}
          transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
        />

        {/* Orb 2 — teal/cyan, bottom-left */}
        <m.div
          className="absolute -bottom-40 -left-40 size-[700px] rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, oklch(0.65 0.20 200 / 0.13) 0%, oklch(0.58 0.16 200 / 0.06) 60%, transparent 100%)',
          }}
          animate={{ y: [0, 25, 0], x: [0, -12, 0] }}
          transition={{ duration: 26, repeat: Infinity, ease: 'easeInOut', delay: 4 }}
        />

        {/* Orb 3 — purple, center */}
        <m.div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 size-[500px] rounded-full blur-3xl"
          style={{
            background: 'radial-gradient(circle, oklch(0.60 0.14 300 / 0.07) 0%, transparent 70%)',
          }}
          animate={{ scale: [1, 1.1, 1], opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 32, repeat: Infinity, ease: 'easeInOut', delay: 8 }}
        />

        {/* Noise texture overlay via SVG feTurbulence */}
        <svg
          aria-hidden="true"
          className="absolute inset-0 size-full opacity-[0.03] mix-blend-overlay pointer-events-none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <filter id="solver-noise">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.9"
              numOctaves={4}
              stitchTiles="stitch"
            />
          </filter>
          <rect width="100%" height="100%" filter="url(#solver-noise)" />
        </svg>

        {/* Subtle dot grid */}
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle, oklch(0.55 0.02 200 / 0.15) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Page content                                                         */}
      {/* ------------------------------------------------------------------ */}
      <div className="container mx-auto max-w-4xl py-12 px-4 relative">
        {/* Header */}
        <m.header className="mb-10" variants={headerVariants} initial="hidden" animate="visible">
          <div className="flex items-center gap-4 mb-3">
            {/* Icon badge */}
            <div
              className="p-3 rounded-2xl border shrink-0"
              style={{ background: tint('solver', 15), borderColor: edge('solver', 40) }}
            >
              <span
                className="text-3xl font-mono leading-none select-none"
                style={{ color: ink('solver') }}
                aria-hidden="true"
              >
                &#x3D;
              </span>
            </div>

            <div>
              <h1 className="text-4xl font-bold font-serif text-foreground">{t('title')}</h1>
              <p className="text-base text-muted-foreground mt-1">{t('page.subtitle')}</p>
            </div>
          </div>

          {/* Feature badges */}
          <div className="flex flex-wrap gap-2 mt-4">
            {featureBadges.map(({ id, accent }) => (
              <span
                key={id}
                className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border"
                style={{
                  background: tint(accent, 10),
                  borderColor: edge(accent, 40),
                  color: ink(accent),
                }}
              >
                {t(`page.badges.${id}`)}
              </span>
            ))}
          </div>
        </m.header>

        {/* Solver panel — wrapped for entry animation */}
        <m.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.25, ease: [0.25, 0.46, 0.45, 0.94] }}
        >
          <SolverPanel />
        </m.div>

        {/* ---------------------------------------------------------------- */}
        {/* Supported equation types                                          */}
        {/* ---------------------------------------------------------------- */}
        <section className="mt-14" aria-labelledby="equation-types-heading">
          <m.h2
            id="equation-types-heading"
            className="text-2xl font-semibold mb-6 font-serif text-foreground"
            initial={{ opacity: 0, x: -12 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4 }}
          >
            {t('page.typesHeading')}
          </m.h2>

          <m.div
            className="grid gap-5 md:grid-cols-2"
            variants={containerVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: '-60px' }}
          >
            {featureCards.map((card) => (
              <FeatureCard key={card.id} card={card} />
            ))}
          </m.div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Example equations                                                 */}
        {/* ---------------------------------------------------------------- */}
        <section className="mt-14" aria-labelledby="examples-heading">
          <m.h2
            id="examples-heading"
            className="text-2xl font-semibold mb-6 font-serif text-foreground"
            initial={{ opacity: 0, x: -12 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4 }}
          >
            {t('page.examplesHeading')}
          </m.h2>

          <m.div
            className="space-y-3"
            variants={containerVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: '-40px' }}
          >
            {examples.map(({ id, accent, equation, solution }) => (
              <m.div
                key={id}
                variants={itemVariants}
                whileHover={{ scale: 1.008 }}
                transition={{ duration: 0.15 }}
                className="group relative p-4 rounded-xl border overflow-hidden backdrop-blur-md"
                style={{ background: tint(accent, 8), borderColor: edge(accent, 30) }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <span
                      className="text-xs font-semibold uppercase tracking-wider"
                      style={{ color: ink(accent) }}
                    >
                      {t(`page.examples.${id}`)}
                    </span>
                    <p className="font-mono text-sm text-foreground mt-1 overflow-x-auto whitespace-nowrap">
                      {equation}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-bold" style={{ color: ink(accent) }}>
                      {solution ??
                        t('page.examples.transcendentalSolution', {
                          method: t('page.badges.newtonRaphson'),
                        })}
                    </p>
                  </div>
                </div>
              </m.div>
            ))}
          </m.div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Tips                                                              */}
        {/* ---------------------------------------------------------------- */}
        <section className="mt-14" aria-labelledby="tips-heading">
          <m.h2
            id="tips-heading"
            className="text-2xl font-semibold mb-6 font-serif text-foreground"
            initial={{ opacity: 0, x: -12 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4 }}
          >
            {t('page.tipsHeading')}
          </m.h2>

          <m.div
            className="relative p-6 rounded-xl border overflow-hidden backdrop-blur-md"
            style={{
              background: tint('solver', 8),
              borderColor: edge('solver', 30),
              boxShadow: `0 0 20px ${edge('solver', 10)}`,
            }}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.45 }}
          >
            <div className="relative space-y-3">
              {tipIds.map((id) => (
                <p key={id} className="text-sm text-foreground">
                  <strong style={{ color: ink('solver') }}>{t(`page.tips.${id}.title`)}:</strong>{' '}
                  {t(`page.tips.${id}.body`)}
                </p>
              ))}
            </div>
          </m.div>
        </section>
      </div>
    </div>
  );
}
