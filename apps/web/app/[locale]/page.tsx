import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { CSSProperties } from 'react';
import { Link } from '@/i18n/navigation';
import { type NavHref, navRoute } from '@/lib/nav/routes';
import { STACK_VERSIONS } from '@/lib/stack-versions';
import { HomeCalculator, HomeInstallPrompt } from './_components/home-calculator';
import { localeFromParams } from './locale-params';
import { getLocaleAlternates } from './seo';

interface FeatureCard {
  readonly href: NavHref;
  readonly titleKey: string;
  readonly subtitleKey: string;
  readonly titleClass: string;
  readonly iconClass: string;
  readonly iconBg: string;
  readonly glowColor: string;
}

/**
 * Feature cards. Each card names its route by `NavHref` and takes the icon from the nav registry;
 * titles, subtitles and accents stay here. Each title is painted with its feature's `-fg` accent
 * token (4.5:1 on the card in both themes), the icon and its tint with the fill token (3:1,
 * WCAG 1.4.11); the tokens live in globals.css. The class strings are literal so Tailwind sees them.
 */
const featureCards = [
  {
    href: '/plot',
    titleKey: 'plotFunctions',
    subtitleKey: 'plotFunctionsSubtitle',
    titleClass: 'text-accent-plot-fg',
    iconClass: 'text-accent-plot',
    iconBg: 'bg-accent-plot/15 group-hover:bg-accent-plot/25',
    glowColor: 'var(--color-accent-plot)',
  },
  {
    href: '/symbolic',
    titleKey: 'symbolicMath',
    subtitleKey: 'symbolicMathSubtitle',
    titleClass: 'text-accent-symbolic-fg',
    iconClass: 'text-accent-symbolic',
    iconBg: 'bg-accent-symbolic/15 group-hover:bg-accent-symbolic/25',
    glowColor: 'var(--color-accent-symbolic)',
  },
  {
    href: '/matrix',
    titleKey: 'matrixOps',
    subtitleKey: 'matrixOpsSubtitle',
    titleClass: 'text-accent-matrix-fg',
    iconClass: 'text-accent-matrix',
    iconBg: 'bg-accent-matrix/15 group-hover:bg-accent-matrix/25',
    glowColor: 'var(--color-accent-matrix)',
  },
  {
    href: '/solver',
    titleKey: 'equationSolver',
    subtitleKey: 'equationSolverSubtitle',
    titleClass: 'text-accent-solver-fg',
    iconClass: 'text-accent-solver',
    iconBg: 'bg-accent-solver/15 group-hover:bg-accent-solver/25',
    glowColor: 'var(--color-accent-solver)',
  },
  {
    href: '/units',
    titleKey: 'unitConverter',
    subtitleKey: 'unitConverterSubtitle',
    titleClass: 'text-accent-units-fg',
    iconClass: 'text-accent-units',
    iconBg: 'bg-accent-units/15 group-hover:bg-accent-units/25',
    glowColor: 'var(--color-accent-units)',
  },
  {
    href: '/algorithms',
    titleKey: 'algorithms',
    subtitleKey: 'algorithmsSubtitle',
    titleClass: 'text-accent-algorithms-fg',
    iconClass: 'text-accent-algorithms',
    iconBg: 'bg-accent-algorithms/15 group-hover:bg-accent-algorithms/25',
    glowColor: 'var(--color-accent-algorithms)',
  },
  {
    href: '/complex',
    titleKey: 'complexNumbers',
    subtitleKey: 'complexNumbersSubtitle',
    titleClass: 'text-accent-complex-fg',
    iconClass: 'text-accent-complex',
    iconBg: 'bg-accent-complex/15 group-hover:bg-accent-complex/25',
    glowColor: 'var(--color-accent-complex)',
  },
] as const satisfies readonly FeatureCard[];

/** Staggered entrance: CSS animation with a per-item delay (seconds). */
const enter = (delay: number): CSSProperties => ({
  animationDelay: `${delay}s`,
  animationFillMode: 'backwards',
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'home.meta' });
  return {
    // The localized home title stands alone, without the root '%s | NextCalc Pro' template.
    title: { absolute: t('title') },
    description: t('description'),
    alternates: getLocaleAlternates(locale),
  };
}

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const [t, tf] = await Promise.all([getTranslations(), getTranslations('home.feature')]);

  return (
    <div className="min-h-screen py-12 px-4 relative overflow-hidden">
      {/* Mesh gradient background with animated layers */}
      <div
        className="fixed inset-0 -z-10 animate-mesh"
        style={{
          background: `
            radial-gradient(at 20% 30%, oklch(0.55 0.27 264 / 0.08) 0%, transparent 50%),
            radial-gradient(at 80% 70%, oklch(0.58 0.22 300 / 0.06) 0%, transparent 50%),
            radial-gradient(at 50% 50%, oklch(0.65 0.20 155 / 0.05) 0%, transparent 50%)
          `,
        }}
      />
      {/* Noise texture overlay */}
      <div className="fixed inset-0 -z-10 noise pointer-events-none" />

      <div className="container mx-auto max-w-7xl">
        {/* Hero Section */}
        <header className="text-center mb-12 animate-slide-up">
          <div className="inline-block mb-4 relative">
            <h1 className="text-6xl md:text-7xl font-bold heading-gradient animate-gradient bg-[length:200%_auto] drop-shadow-[0_0_30px_oklch(0.6231_0.188_259.81_/_0.3)]">
              {t('home.hero.title')}
            </h1>
            <div className="h-1.5 w-full bg-linear-to-r/oklab from-primary via-calculator-operator to-calculator-equals rounded-full mt-3 shadow-lg shadow-primary/50 animate-pulse" />
          </div>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            {/* <react>/<nextjs> are rich-text tags: next-intl takes a render function per tag. */}
            {t.rich('home.hero.subtitle', {
              react: (chunks) => (
                <span className="font-semibold text-foreground">
                  {chunks} {STACK_VERSIONS.react}
                </span>
              ),
              nextjs: (chunks) => (
                <span className="font-semibold text-foreground">
                  {chunks} {STACK_VERSIONS.next}
                </span>
              ),
            })}
          </p>

          {/* Tech Badges with staggered entrance and shimmer */}
          <div className="flex flex-wrap items-center justify-center gap-3 mt-6 text-sm font-medium">
            <div
              style={enter(0.2)}
              className="animate-scale-in group relative flex items-center gap-2 px-4 py-2 rounded-full bg-linear-to-r/oklab from-green-500 to-emerald-600 text-white shadow-lg shadow-green-500/40 hover:shadow-xl hover:shadow-green-500/60 transition-all duration-300 hover:scale-105 overflow-hidden"
            >
              <div className="absolute inset-0 bg-linear-to-r/oklab from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-in-out" />
              <div className="size-2 bg-white rounded-full animate-pulse" />
              <span className="relative z-10">{t('common.live')}</span>
            </div>
            <div
              style={enter(0.3)}
              className="animate-scale-in group relative px-4 py-2 rounded-full bg-linear-to-r/oklab from-blue-500 to-indigo-600 text-white shadow-lg shadow-blue-500/40 hover:shadow-xl hover:shadow-blue-500/60 transition-all duration-300 hover:scale-105 overflow-hidden"
            >
              <div className="absolute inset-0 bg-linear-to-r/oklab from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-in-out" />
              <span className="relative z-10">TypeScript {STACK_VERSIONS.typescript}</span>
            </div>
            <div
              style={enter(0.4)}
              className="animate-scale-in group relative px-4 py-2 rounded-full bg-linear-to-r/oklab from-purple-500 to-pink-600 text-white shadow-lg shadow-purple-500/40 hover:shadow-xl hover:shadow-purple-500/60 transition-all duration-300 hover:scale-105 overflow-hidden"
            >
              <div className="absolute inset-0 bg-linear-to-r/oklab from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-in-out" />
              <span className="relative z-10">Tailwind {STACK_VERSIONS.tailwind}</span>
            </div>
            <div
              style={enter(0.5)}
              className="animate-scale-in group relative px-4 py-2 rounded-full bg-linear-to-r/oklab from-rose-500 to-orange-600 text-white shadow-lg shadow-rose-500/40 hover:shadow-xl hover:shadow-rose-500/60 transition-all duration-300 hover:scale-105 overflow-hidden"
            >
              <div className="absolute inset-0 bg-linear-to-r/oklab from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-in-out" />
              <span className="relative z-10">Turbopack</span>
            </div>
          </div>
        </header>

        <HomeCalculator />

        {/* Quick links to the advanced tools */}
        <div className="mt-12 flex flex-col items-center gap-6">
          <div className="text-center animate-slide-up" style={enter(0.3)}>
            <h2 className="text-2xl font-semibold mb-2">{t('home.explore.title')}</h2>
            <p className="text-muted-foreground">{t('home.explore.subtitle')}</p>
          </div>

          {/* Uniform card grid: one column, two from md, three from lg */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 w-full max-w-5xl auto-rows-[minmax(120px,auto)]">
            {featureCards.map((card, index) => {
              const Icon = navRoute(card.href).icon;
              const glow = `color-mix(in oklab, ${card.glowColor} 35%, transparent)`;
              return (
                <div key={card.href} className="animate-slide-up" style={enter(0.4 + index * 0.1)}>
                  <Link
                    href={card.href}
                    className="group relative block h-full p-6 rounded-2xl glass-heavy noise cursor-pointer
                      transition-all duration-500 ease-out
                      hover:shadow-[0_0_30px_var(--_glow)] hover:-translate-y-1"
                    style={
                      {
                        '--_glow': glow,
                      } as CSSProperties
                    }
                  >
                    {/* Animated glow border on hover */}
                    <div
                      className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
                      style={{
                        boxShadow: `inset 0 0 0 1px ${glow}, 0 0 20px ${glow}`,
                      }}
                    />
                    <div className="relative flex items-center gap-4">
                      <div
                        className={`p-3 rounded-xl ${card.iconBg} transition-colors duration-300`}
                      >
                        <Icon
                          className={`size-6 ${card.iconClass} group-hover:scale-110 transition-transform duration-300`}
                        />
                      </div>
                      <div className="flex flex-col items-start">
                        <span className={`font-semibold ${card.titleClass}`}>
                          {tf(card.titleKey)}
                        </span>
                        <span className="text-xs text-muted-foreground mt-0.5">
                          {tf(card.subtitleKey)}
                        </span>
                      </div>
                    </div>
                  </Link>
                </div>
              );
            })}
          </div>
        </div>

        {/* Modern minimal footer with gradient divider */}
        <footer className="mt-16">
          <div className="h-px w-full bg-linear-to-r/oklab from-transparent via-primary/40 to-transparent mb-6" />
          <p className="text-center text-sm text-muted-foreground">{t('app.footer')}</p>
        </footer>
      </div>

      {/* PWA Install Prompt */}
      <HomeInstallPrompt />
    </div>
  );
}
