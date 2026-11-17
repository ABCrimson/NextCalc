import {
  Grid3x3,
  Infinity as InfinityIcon,
  Ruler,
  Sparkles,
  Square,
  TrendingUp,
  Variable,
} from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { CSSProperties } from 'react';
import { Link } from '@/i18n/navigation';
import { STACK_VERSIONS } from '@/lib/stack-versions';
import { HomeCalculator, HomeInstallPrompt } from './_components/home-calculator';

type FeatureCard = {
  href: string;
  icon: typeof TrendingUp;
  titleKey: string;
  subtitleKey: string;
  accentClass: string;
  iconBg: string;
  glowColor: string;
};

const featureCards: FeatureCard[] = [
  {
    href: '/plot',
    icon: TrendingUp,
    titleKey: 'home.feature.plotFunctions',
    subtitleKey: 'home.feature.plotFunctionsSubtitle',
    accentClass: 'text-blue-300',
    iconBg: 'bg-blue-500/20 group-hover:bg-blue-500/30',
    glowColor: 'rgba(59,130,246,0.35)',
  },
  {
    href: '/symbolic',
    icon: Variable,
    titleKey: 'home.feature.symbolicMath',
    subtitleKey: 'home.feature.symbolicMathSubtitle',
    accentClass: 'text-purple-300',
    iconBg: 'bg-purple-500/20 group-hover:bg-purple-500/30',
    glowColor: 'rgba(168,85,247,0.35)',
  },
  {
    href: '/matrix',
    icon: Grid3x3,
    titleKey: 'home.feature.matrixOps',
    subtitleKey: 'home.feature.matrixOpsSubtitle',
    accentClass: 'text-emerald-300',
    iconBg: 'bg-emerald-500/20 group-hover:bg-emerald-500/30',
    glowColor: 'rgba(16,185,129,0.35)',
  },
  {
    href: '/solver',
    icon: Square,
    titleKey: 'home.feature.equationSolver',
    subtitleKey: 'home.feature.equationSolverSubtitle',
    accentClass: 'text-rose-300',
    iconBg: 'bg-rose-500/20 group-hover:bg-rose-500/30',
    glowColor: 'rgba(244,63,94,0.35)',
  },
  {
    href: '/units',
    icon: Ruler,
    titleKey: 'home.feature.unitConverter',
    subtitleKey: 'home.feature.unitConverterSubtitle',
    accentClass: 'text-amber-300',
    iconBg: 'bg-amber-500/20 group-hover:bg-amber-500/30',
    glowColor: 'rgba(245,158,11,0.35)',
  },
  {
    href: '/algorithms',
    icon: Sparkles,
    titleKey: 'home.feature.algorithms',
    subtitleKey: 'home.feature.algorithmsSubtitle',
    accentClass: 'text-cyan-300',
    iconBg: 'bg-cyan-500/20 group-hover:bg-cyan-500/30',
    glowColor: 'rgba(6,182,212,0.35)',
  },
  {
    href: '/complex',
    icon: InfinityIcon,
    titleKey: 'home.feature.complexNumbers',
    subtitleKey: 'home.feature.complexNumbersSubtitle',
    accentClass: 'text-violet-300',
    iconBg: 'bg-violet-500/20 group-hover:bg-violet-500/30',
    glowColor: 'rgba(139,92,246,0.35)',
  },
];

/** Staggered entrance: CSS animation with a per-item delay (seconds). */
const enter = (delay: number): CSSProperties => ({
  animationDelay: `${delay}s`,
  animationFillMode: 'backwards',
});

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();

  return (
    <main className="min-h-screen py-12 px-4 relative overflow-hidden">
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
            <h1 className="text-6xl md:text-7xl font-bold bg-linear-to-r/oklab from-primary via-calculator-operator to-calculator-equals bg-clip-text text-transparent animate-gradient bg-[length:200%_auto] drop-shadow-[0_0_30px_oklch(0.6231_0.188_259.81_/_0.3)]">
              {t('home.hero.title' as Parameters<typeof t>[0])}
            </h1>
            <div className="h-1.5 w-full bg-linear-to-r/oklab from-primary via-calculator-operator to-calculator-equals rounded-full mt-3 shadow-lg shadow-primary/50 animate-pulse" />
          </div>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            {/* <react>/<nextjs> are rich-text tags: next-intl takes a render function per tag. */}
            {t.rich('home.hero.subtitle' as Parameters<typeof t>[0], {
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
              <span className="relative z-10">{t('common.live' as Parameters<typeof t>[0])}</span>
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
            <h2 className="text-2xl font-semibold mb-2">
              {t('home.explore.title' as Parameters<typeof t>[0])}
            </h2>
            <p className="text-muted-foreground">
              {t('home.explore.subtitle' as Parameters<typeof t>[0])}
            </p>
          </div>

          {/* Uniform card grid: one column, two from md, three from lg */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 w-full max-w-5xl auto-rows-[minmax(120px,auto)]">
            {featureCards.map((card, index) => {
              const Icon = card.icon;
              return (
                <div key={card.href} className="animate-slide-up" style={enter(0.4 + index * 0.1)}>
                  <Link
                    href={card.href}
                    className="group relative block h-full p-6 rounded-2xl glass-heavy noise cursor-pointer
                      transition-all duration-500 ease-out
                      hover:shadow-[0_0_30px_var(--_glow)] hover:-translate-y-1"
                    style={
                      {
                        '--_glow': card.glowColor,
                      } as CSSProperties
                    }
                  >
                    {/* Animated glow border on hover */}
                    <div
                      className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
                      style={{
                        boxShadow: `inset 0 0 0 1px ${card.glowColor}, 0 0 20px ${card.glowColor}`,
                      }}
                    />
                    <div className="relative flex items-center gap-4">
                      <div
                        className={`p-3 rounded-xl ${card.iconBg} transition-colors duration-300`}
                      >
                        <Icon
                          className={`size-6 ${card.accentClass} group-hover:scale-110 transition-transform duration-300`}
                        />
                      </div>
                      <div className="flex flex-col items-start">
                        <span
                          className={`font-semibold ${card.accentClass} group-hover:brightness-125 transition-all duration-300`}
                        >
                          {t(card.titleKey as Parameters<typeof t>[0])}
                        </span>
                        <span className="text-xs text-muted-foreground mt-0.5">
                          {t(card.subtitleKey as Parameters<typeof t>[0])}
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
          <p className="text-center text-sm text-muted-foreground">
            {t('app.footer' as Parameters<typeof t>[0])}
          </p>
        </footer>
      </div>

      {/* PWA Install Prompt */}
      <HomeInstallPrompt />
    </main>
  );
}
