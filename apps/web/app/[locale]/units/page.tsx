import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localeFromParams } from '@/app/[locale]/locale-params';
import { UnitConverter } from '@/components/calculator/unit-converter';
import { UnitsBackground, UnitsCategories } from './units-client';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'units' });
  // Bare title: the root layout's title template appends the site name.
  return { title: t('title'), description: t('description') };
}

interface CategoryCard {
  icon: string;
  label: string;
  description: string;
  unitCount: number;
  exampleUnits: string;
  colorClasses: string;
  headingClasses: string;
  textClasses: string;
  countClasses: string;
}

/** Static card data; the label and description come from the `units.category` catalogue. */
const CATEGORY_CARDS = [
  {
    icon: '📏',
    key: 'length',
    unitCount: 11,
    exampleUnits: 'nm, μm, mm, cm, m, km, in, ft, yd, mi, nmi',
    colorClasses:
      'from-blue-100/60 dark:from-blue-950/40 to-blue-100/60 dark:to-blue-900/40 border-blue-500/40 hover:border-blue-400/70 shadow-[0_0_15px_oklch(0.6231_0.188_259.81_/_0.2)] hover:shadow-[0_0_25px_oklch(0.6231_0.188_259.81_/_0.35)]',
    headingClasses: 'text-blue-800 dark:text-blue-300',
    textClasses: 'text-blue-800 dark:text-blue-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '⚖️',
    key: 'mass',
    unitCount: 8,
    exampleUnits: 'mg, g, kg, t, oz, lb, st, ton',
    colorClasses:
      'from-emerald-100/60 dark:from-emerald-950/40 to-emerald-100/60 dark:to-emerald-900/40 border-emerald-500/40 hover:border-emerald-400/70 shadow-[0_0_15px_oklch(0.6959_0.1491_162.48_/_0.2)] hover:shadow-[0_0_25px_oklch(0.6959_0.1491_162.48_/_0.35)]',
    headingClasses: 'text-emerald-800 dark:text-emerald-300',
    textClasses: 'text-emerald-800 dark:text-emerald-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '🌡️',
    key: 'temperature',
    unitCount: 4,
    exampleUnits: '°C, °F, K, °R',
    colorClasses:
      'from-rose-100/60 dark:from-rose-950/40 to-rose-100/60 dark:to-rose-900/40 border-rose-500/40 hover:border-rose-400/70 shadow-[0_0_15px_oklch(0.645_0.2154_16.44_/_0.2)] hover:shadow-[0_0_25px_oklch(0.645_0.2154_16.44_/_0.35)]',
    headingClasses: 'text-rose-800 dark:text-rose-300',
    textClasses: 'text-rose-800 dark:text-rose-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '🧴',
    key: 'volume',
    unitCount: 9,
    exampleUnits: 'mL, L, m³, fl oz, cup, pt, qt, gal, Imp gal',
    colorClasses:
      'from-cyan-100/60 dark:from-cyan-950/40 to-cyan-100/60 dark:to-cyan-900/40 border-cyan-500/40 hover:border-cyan-400/70 shadow-[0_0_15px_oklch(0.7148_0.1257_215.22_/_0.2)] hover:shadow-[0_0_25px_oklch(0.7148_0.1257_215.22_/_0.35)]',
    headingClasses: 'text-cyan-800 dark:text-cyan-300',
    textClasses: 'text-cyan-800 dark:text-cyan-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '⬜',
    key: 'area',
    unitCount: 10,
    exampleUnits: 'mm², cm², m², km², in², ft², yd², mi², ac, ha',
    colorClasses:
      'from-amber-100/60 dark:from-amber-950/40 to-amber-100/60 dark:to-amber-900/40 border-amber-500/40 hover:border-amber-400/70 shadow-[0_0_15px_oklch(0.7686_0.1647_70.08_/_0.2)] hover:shadow-[0_0_25px_oklch(0.7686_0.1647_70.08_/_0.35)]',
    headingClasses: 'text-amber-800 dark:text-amber-300',
    textClasses: 'text-amber-800 dark:text-amber-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '🚀',
    key: 'speed',
    unitCount: 6,
    exampleUnits: 'm/s, km/h, mph, kn, ft/s, Mach',
    colorClasses:
      'from-orange-100/60 dark:from-orange-950/40 to-orange-100/60 dark:to-orange-900/40 border-orange-500/40 hover:border-orange-400/70 shadow-[0_0_15px_oklch(0.7049_0.1867_47.6_/_0.2)] hover:shadow-[0_0_25px_oklch(0.7049_0.1867_47.6_/_0.35)]',
    headingClasses: 'text-orange-800 dark:text-orange-300',
    textClasses: 'text-orange-800 dark:text-orange-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '⏱️',
    key: 'time',
    unitCount: 8,
    exampleUnits: 'ms, s, min, h, d, wk, mo, yr',
    colorClasses:
      'from-purple-100/60 dark:from-purple-950/40 to-purple-100/60 dark:to-purple-900/40 border-purple-500/40 hover:border-purple-400/70 shadow-[0_0_15px_oklch(0.6268_0.2325_303.9_/_0.2)] hover:shadow-[0_0_25px_oklch(0.6268_0.2325_303.9_/_0.35)]',
    headingClasses: 'text-purple-800 dark:text-purple-300',
    textClasses: 'text-purple-800 dark:text-purple-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '💾',
    key: 'data',
    unitCount: 10,
    exampleUnits: 'b, B, KB, MB, GB, TB, PB, KiB, MiB, GiB',
    colorClasses:
      'from-indigo-100/60 dark:from-indigo-950/40 to-indigo-100/60 dark:to-indigo-900/40 border-indigo-500/40 hover:border-indigo-400/70 shadow-[0_0_15px_oklch(0.5854_0.2041_277.12_/_0.2)] hover:shadow-[0_0_25px_oklch(0.5854_0.2041_277.12_/_0.35)]',
    headingClasses: 'text-indigo-800 dark:text-indigo-300',
    textClasses: 'text-indigo-800 dark:text-indigo-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '🔵',
    key: 'pressure',
    unitCount: 8,
    exampleUnits: 'Pa, kPa, MPa, bar, mbar, atm, psi, mmHg',
    colorClasses:
      'from-sky-100/60 dark:from-sky-950/40 to-sky-100/60 dark:to-sky-900/40 border-sky-500/40 hover:border-sky-400/70 shadow-[0_0_15px_oklch(0.6847_0.1479_237.32_/_0.2)] hover:shadow-[0_0_25px_oklch(0.6847_0.1479_237.32_/_0.35)]',
    headingClasses: 'text-sky-800 dark:text-sky-300',
    textClasses: 'text-sky-800 dark:text-sky-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '⚡',
    key: 'energy',
    unitCount: 9,
    exampleUnits: 'J, kJ, cal, kcal, Wh, kWh, eV, BTU, ft·lbf',
    colorClasses:
      'from-yellow-100/60 dark:from-yellow-950/40 to-yellow-100/60 dark:to-yellow-900/40 border-yellow-500/40 hover:border-yellow-400/70 shadow-[0_0_15px_oklch(0.7952_0.1617_86.05_/_0.2)] hover:shadow-[0_0_25px_oklch(0.7952_0.1617_86.05_/_0.35)]',
    headingClasses: 'text-yellow-800 dark:text-yellow-300',
    textClasses: 'text-yellow-800 dark:text-yellow-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '💪',
    key: 'force',
    unitCount: 6,
    exampleUnits: 'N, kN, dyn, lbf, kgf, ozf',
    colorClasses:
      'from-red-100/60 dark:from-red-950/40 to-red-100/60 dark:to-red-900/40 border-red-500/40 hover:border-red-400/70 shadow-[0_0_15px_oklch(0.6368_0.2078_25.33_/_0.2)] hover:shadow-[0_0_25px_oklch(0.6368_0.2078_25.33_/_0.35)]',
    headingClasses: 'text-red-800 dark:text-red-300',
    textClasses: 'text-red-800 dark:text-red-200/80',
    countClasses: 'text-muted-foreground',
  },
  {
    icon: '📐',
    key: 'angle',
    unitCount: 6,
    exampleUnits: '°, rad, grad, arcmin, arcsec, rev',
    colorClasses:
      'from-teal-100/60 dark:from-teal-950/40 to-teal-100/60 dark:to-teal-900/40 border-teal-500/40 hover:border-teal-400/70 shadow-[0_0_15px_oklch(0.7038_0.123_182.5_/_0.2)] hover:shadow-[0_0_25px_oklch(0.7038_0.123_182.5_/_0.35)]',
    headingClasses: 'text-teal-800 dark:text-teal-300',
    textClasses: 'text-teal-800 dark:text-teal-200/80',
    countClasses: 'text-muted-foreground',
  },
] as const satisfies readonly (Omit<CategoryCard, 'label' | 'description'> & { key: string })[];

/** One worked conversion per row: its category label and text come from `units.*`. */
const EXAMPLE_CONVERSIONS = [
  { accent: 'text-blue-700 dark:text-blue-400', category: 'length', id: 'kmMiles' },
  { accent: 'text-blue-700 dark:text-blue-400', category: 'length', id: 'inchCm' },
  { accent: 'text-emerald-700 dark:text-emerald-400', category: 'mass', id: 'kgPounds' },
  { accent: 'text-emerald-700 dark:text-emerald-400', category: 'mass', id: 'stonePounds' },
  { accent: 'text-rose-700 dark:text-rose-400', category: 'temperature', id: 'celsius' },
  { accent: 'text-cyan-700 dark:text-cyan-400', category: 'volume', id: 'gallonLiters' },
  { accent: 'text-amber-800 dark:text-amber-400', category: 'area', id: 'hectare' },
  { accent: 'text-orange-700 dark:text-orange-400', category: 'speed', id: 'knot' },
  { accent: 'text-purple-700 dark:text-purple-400', category: 'time', id: 'year' },
  { accent: 'text-indigo-700 dark:text-indigo-400', category: 'data', id: 'gib' },
  { accent: 'text-sky-700 dark:text-sky-400', category: 'pressure', id: 'atm' },
  { accent: 'text-yellow-800 dark:text-yellow-400', category: 'energy', id: 'kcal' },
  { accent: 'text-red-700 dark:text-red-400', category: 'force', id: 'lbf' },
  { accent: 'text-teal-700 dark:text-teal-400', category: 'angle', id: 'radian' },
] as const;

export default async function UnitsPage() {
  const t = await getTranslations('units');
  const categoryCards: CategoryCard[] = CATEGORY_CARDS.map(({ key, ...card }) => ({
    ...card,
    label: t(`category.${key}`),
    description: t(`category.${key}Description`),
  }));
  return (
    <div className="relative min-h-screen">
      {/* Animated gradient background with floating orbs and noise texture */}
      <UnitsBackground />

      <div className="container mx-auto max-w-4xl py-12 px-4 relative">
        {/* Page header */}
        <header className="mb-8">
          <div className="flex items-center gap-4 mb-3">
            {/* Icon badge */}
            <div
              className="p-3 rounded-2xl border shrink-0"
              style={{
                background:
                  'linear-gradient(135deg, oklch(0.65 0.22 230 / 0.20), oklch(0.65 0.18 175 / 0.20))',
                borderColor: 'oklch(0.65 0.22 230 / 0.30)',
              }}
            >
              <span
                className="text-3xl leading-none select-none"
                style={{ color: 'oklch(0.75 0.20 195)' }}
                aria-hidden="true"
              >
                ⇌
              </span>
            </div>

            <div>
              <h1 className="text-4xl font-bold bg-linear-to-r/oklab from-blue-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                {t('pageTitle')}
              </h1>
              <p className="text-base text-muted-foreground mt-1">{t('pageSubtitle')}</p>
            </div>
          </div>

          {/* Feature badges */}
          <div className="flex flex-wrap gap-2 mt-4">
            {[
              { label: t('badge.categories'), hue: '230' },
              { label: t('badge.units'), hue: '175' },
              { label: t('badge.precision'), hue: '264' },
              { label: t('badge.accessibility'), hue: '155' },
            ].map(({ label, hue }) => (
              <span
                key={label}
                className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border"
                style={{
                  background: `oklch(0.65 0.18 ${hue} / 0.10)`,
                  borderColor: `oklch(0.65 0.18 ${hue} / 0.35)`,
                  color: `light-dark(oklch(0.48 0.14 ${hue}), oklch(0.78 0.18 ${hue}))`,
                }}
              >
                {label}
              </span>
            ))}
          </div>
        </header>

        {/* Interactive converter — glass morphism card */}
        <div className="backdrop-blur-md bg-card/50 border border-border rounded-2xl overflow-hidden shadow-[0_0_30px_oklch(0.55_0.27_264_/_0.08)]">
          <UnitConverter />
        </div>

        {/* Category grid */}
        <section className="mt-14 space-y-6" aria-labelledby="categories-heading">
          <h2 id="categories-heading" className="text-2xl font-semibold font-serif text-foreground">
            {t('supportedCategories')}
          </h2>

          {/* Staggered animated grid — client component */}
          <UnitsCategories categoryCards={categoryCards} />
        </section>

        {/* Example conversions */}
        <section className="mt-14 space-y-4" aria-labelledby="examples-heading">
          <h2 id="examples-heading" className="text-2xl font-semibold font-serif text-foreground">
            {t('exampleConversions')}
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {EXAMPLE_CONVERSIONS.map(({ accent, category, id }) => (
              <div
                key={id}
                className="p-3 rounded-xl backdrop-blur-md bg-card/50 border border-border shadow-sm hover:border-border/80 transition-colors duration-200"
              >
                <p className="font-mono text-sm text-foreground/80">
                  <span className={`font-semibold ${accent}`}>{t(`category.${category}`)}: </span>
                  {t(`examples.${id}`)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section className="mt-14" aria-labelledby="features-heading">
          <h2
            id="features-heading"
            className="text-2xl font-semibold mb-6 font-serif text-foreground"
          >
            {t('featuresTitle')}
          </h2>
          <div
            className="group relative p-6 rounded-xl overflow-hidden border backdrop-blur-md transition-all duration-300 hover:border-indigo-400/70"
            style={{
              background:
                'linear-gradient(135deg, light-dark(oklch(0.65 0.22 264 / 0.06), oklch(0.18 0.03 264 / 0.50)), light-dark(oklch(0.65 0.22 264 / 0.03), oklch(0.16 0.025 264 / 0.40)))',
              borderColor: 'oklch(0.55 0.20 264 / 0.40)',
              boxShadow: '0 0 15px oklch(0.55 0.27 264 / 0.15)',
            }}
          >
            {/* Hover overlay */}
            <div
              className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-xl"
              style={{
                background: 'linear-gradient(135deg, oklch(0.65 0.22 264 / 0.06), transparent)',
              }}
            />
            {/* Corner accent */}
            <div
              className="absolute top-0 right-0 size-28 rounded-bl-full opacity-20"
              style={{
                background:
                  'radial-gradient(circle at top right, oklch(0.65 0.22 264 / 0.4), transparent)',
              }}
            />
            <ul className="relative space-y-2">
              {[
                [t('feature.liveConversion'), t('feature.liveConversionDesc')],
                [t('feature.categories'), t('feature.categoriesDesc')],
                [t('feature.formula'), t('feature.formulaDesc')],
                [t('feature.searchable'), t('feature.searchableDesc')],
                [t('feature.history'), t('feature.historyDesc')],
                [t('feature.swap'), t('feature.swapDesc')],
                [t('feature.highPrecision'), t('feature.highPrecisionDesc')],
                [t('feature.accessible'), t('feature.accessibleDesc')],
              ].map(([title, detail]) => (
                <li
                  key={title}
                  className="text-sm"
                  style={{ color: 'light-dark(oklch(0.40 0.06 264), oklch(0.75 0.08 264))' }}
                >
                  <strong
                    style={{ color: 'light-dark(oklch(0.48 0.14 264), oklch(0.78 0.18 264))' }}
                  >
                    {title}:{' '}
                  </strong>
                  {detail}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
