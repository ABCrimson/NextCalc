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
}

/**
 * Feature cards. Each card names its route by `NavHref` and takes the icon from the nav registry;
 * titles, subtitles and tones stay here. Titles are ink (`text-foreground`), icons ink-muted on the
 * muted fill (`bg-muted`, `group-hover:bg-accent`); the tiles are ruled sections with no glow
 * (spec 5.2, P11). The class strings are literal so Tailwind sees them.
 */
const featureCards = [
  {
    href: '/plot',
    titleKey: 'plotFunctions',
    subtitleKey: 'plotFunctionsSubtitle',
    titleClass: 'text-foreground',
    iconClass: 'text-muted-foreground',
    iconBg: 'bg-muted group-hover:bg-accent',
  },
  {
    href: '/symbolic',
    titleKey: 'symbolicMath',
    subtitleKey: 'symbolicMathSubtitle',
    titleClass: 'text-foreground',
    iconClass: 'text-muted-foreground',
    iconBg: 'bg-muted group-hover:bg-accent',
  },
  {
    href: '/matrix',
    titleKey: 'matrixOps',
    subtitleKey: 'matrixOpsSubtitle',
    titleClass: 'text-foreground',
    iconClass: 'text-muted-foreground',
    iconBg: 'bg-muted group-hover:bg-accent',
  },
  {
    href: '/solver',
    titleKey: 'equationSolver',
    subtitleKey: 'equationSolverSubtitle',
    titleClass: 'text-foreground',
    iconClass: 'text-muted-foreground',
    iconBg: 'bg-muted group-hover:bg-accent',
  },
  {
    href: '/units',
    titleKey: 'unitConverter',
    subtitleKey: 'unitConverterSubtitle',
    titleClass: 'text-foreground',
    iconClass: 'text-muted-foreground',
    iconBg: 'bg-muted group-hover:bg-accent',
  },
  {
    href: '/algorithms',
    titleKey: 'algorithms',
    subtitleKey: 'algorithmsSubtitle',
    titleClass: 'text-foreground',
    iconClass: 'text-muted-foreground',
    iconBg: 'bg-muted group-hover:bg-accent',
  },
  {
    href: '/complex',
    titleKey: 'complexNumbers',
    subtitleKey: 'complexNumbersSubtitle',
    titleClass: 'text-foreground',
    iconClass: 'text-muted-foreground',
    iconBg: 'bg-muted group-hover:bg-accent',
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
      <div className="page-gutter">
        {/* Hero Section */}
        <header className="text-center mb-12 animate-slide-up">
          <h1 className="text-6xl md:text-7xl font-bold font-serif text-foreground mb-4">
            {t('home.hero.title')}
          </h1>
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
              return (
                <div key={card.href} className="animate-slide-up" style={enter(0.4 + index * 0.1)}>
                  <Link
                    href={card.href}
                    className="group relative block h-full p-6 border-t border-border cursor-pointer"
                  >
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

        {/* Footer: the app line and the stack versions (spec 5.7 item 7) */}
        <footer className="mt-16 border-t border-border pt-6">
          <p className="text-center text-sm text-muted-foreground">{t('app.footer')}</p>
          <p className="mt-2 text-center text-xs text-muted-foreground">
            React {STACK_VERSIONS.react} · Next.js {STACK_VERSIONS.next} · TypeScript{' '}
            {STACK_VERSIONS.typescript} · Tailwind CSS {STACK_VERSIONS.tailwind}
          </p>
        </footer>
      </div>

      {/* PWA Install Prompt */}
      <HomeInstallPrompt />
    </div>
  );
}
