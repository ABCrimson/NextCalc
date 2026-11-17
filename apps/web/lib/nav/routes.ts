/**
 * Navigation registry and route matching.
 *
 * `NAV_ROUTES` is the single list of destinations that the navigation bar and
 * the command palette are both built from, so a page added here shows up in
 * both. Each entry names its message keys (checked against the English
 * catalog in `routes.test.ts`), its icon, English search keywords and the
 * section that decides where the navigation bar places it. Surfaces with their
 * own order or extra fields (home cards, offline links, manifest shortcuts,
 * sitemap) name their routes by `NavHref`; the home cards also take their icons
 * through `navRoute`.
 *
 * Route matching: a nav link owns a path when the path equals the link's href
 * or continues it at a segment boundary (`/stats` owns `/stats` and
 * `/stats/x`, never `/stats-foo`). When several links match, the longest href
 * wins, so `/pde/3d` belongs to the `/pde/3d` link alone and `/solver/ode` to
 * the ODE link rather than to `/solver`.
 */

import {
  Activity,
  BarChart2,
  BookOpen,
  Box,
  Brain,
  Calculator,
  FileQuestion,
  Flame,
  Grid3x3,
  Infinity as InfinityIcon,
  Library,
  type LucideIcon,
  MessageSquare,
  Network,
  PenTool,
  Ruler,
  Settings,
  Sparkles,
  Square,
  TrendingUp,
  Trophy,
  User,
  Variable,
  Wind,
  Zap,
} from 'lucide-react';
import type { Messages } from 'next-intl';

/**
 * Where a route appears. The navigation bar renders `calculator`, `tools`,
 * `algorithms` and `community`; `explore` and `account` pages are reachable
 * from the command palette (and, for settings and profile, the user menu).
 */
export type NavSection =
  | 'calculator'
  | 'tools'
  | 'algorithms'
  | 'community'
  | 'explore'
  | 'account';

/** A message key in the `nav` or `commandPalette.pages` namespace. */
export type NavMessageKey =
  | `nav.${keyof Messages['nav']}`
  | `commandPalette.pages.${keyof Messages['commandPalette']['pages']}`;

export interface NavRoute {
  /** Locale-free path. */
  readonly href: string;
  /** Message key of the link label. */
  readonly labelKey: NavMessageKey;
  /** Message key of the one-line description. */
  readonly descKey: NavMessageKey;
  readonly icon: LucideIcon;
  /** English search aliases for the command palette, matched alongside the translated label. */
  readonly keywords: readonly string[];
  readonly section: NavSection;
}

export const NAV_ROUTES = [
  {
    href: '/',
    labelKey: 'nav.calculator',
    descKey: 'nav.calculatorDescription',
    icon: Calculator,
    keywords: ['calc', 'math', 'home', 'compute'],
    section: 'calculator',
  },
  {
    href: '/plot',
    labelKey: 'nav.plot',
    descKey: 'nav.plotDescription',
    icon: TrendingUp,
    keywords: ['graph', 'chart', 'function', 'visualize'],
    section: 'tools',
  },
  {
    href: '/symbolic',
    labelKey: 'nav.symbolic',
    descKey: 'nav.symbolicDescription',
    icon: Variable,
    keywords: ['differentiate', 'integrate', 'derive', 'calculus', 'algebra'],
    section: 'tools',
  },
  {
    href: '/matrix',
    labelKey: 'nav.matrix',
    descKey: 'nav.matrixDescription',
    icon: Grid3x3,
    keywords: ['linear', 'algebra', 'determinant', 'eigenvalue', 'vector'],
    section: 'tools',
  },
  {
    href: '/solver',
    labelKey: 'nav.solver',
    descKey: 'nav.solverDescription',
    icon: Square,
    keywords: ['equation', 'roots', 'zeros', 'quadratic'],
    section: 'tools',
  },
  {
    href: '/units',
    labelKey: 'nav.units',
    descKey: 'nav.unitsDescription',
    icon: Ruler,
    keywords: ['convert', 'measurement', 'metric', 'imperial', 'length', 'mass'],
    section: 'tools',
  },
  {
    href: '/stats',
    labelKey: 'nav.stats',
    descKey: 'nav.statsDescription',
    icon: BarChart2,
    keywords: ['statistics', 'probability', 'distribution', 'mean', 'variance'],
    section: 'tools',
  },
  {
    href: '/complex',
    labelKey: 'nav.complex',
    descKey: 'nav.complexDescription',
    icon: InfinityIcon,
    keywords: ['imaginary', 'argand', 'phasor', 'polar'],
    section: 'tools',
  },
  {
    href: '/formulas',
    labelKey: 'nav.formulas',
    descKey: 'nav.formulasDescription',
    icon: Library,
    keywords: ['latex', 'reference', 'identity', 'library'],
    section: 'tools',
  },
  {
    href: '/templates',
    labelKey: 'nav.templates',
    descKey: 'nav.templatesDescription',
    icon: Box,
    keywords: ['preset', 'example', 'starter'],
    section: 'tools',
  },
  {
    href: '/algorithms',
    labelKey: 'nav.algorithms',
    descKey: 'nav.algorithmsDescription',
    icon: Sparkles,
    keywords: ['algorithm', 'overview', 'hub'],
    section: 'algorithms',
  },
  {
    href: '/fourier',
    labelKey: 'nav.fourier',
    descKey: 'nav.fourierDescription',
    icon: Activity,
    keywords: ['fft', 'frequency', 'signal', 'transform', 'spectrum'],
    section: 'algorithms',
  },
  {
    href: '/game-theory',
    labelKey: 'nav.gameTheory',
    descKey: 'nav.gameTheoryDescription',
    icon: Trophy,
    keywords: ['nash', 'equilibrium', 'strategy', 'payoff', 'prisoner'],
    section: 'algorithms',
  },
  {
    href: '/chaos',
    labelKey: 'nav.chaos',
    descKey: 'nav.chaosDescription',
    icon: Wind,
    keywords: ['lorenz', 'attractor', 'fractal', 'bifurcation', 'butterfly'],
    section: 'algorithms',
  },
  {
    href: '/pde',
    labelKey: 'nav.pde',
    descKey: 'nav.pdeDescription',
    icon: Flame,
    keywords: ['differential', 'partial', 'heat', 'wave', 'laplace'],
    section: 'algorithms',
  },
  {
    href: '/pde/3d',
    labelKey: 'nav.pde3d',
    descKey: 'nav.pde3dDescription',
    icon: Box,
    keywords: ['pde', '3d', 'heat', 'wave', 'isosurface', 'marching', 'cubes', 'voxel', 'three'],
    section: 'algorithms',
  },
  {
    href: '/solver/ode',
    labelKey: 'nav.ode',
    descKey: 'nav.odeDescription',
    icon: Activity,
    keywords: [
      'ode',
      'ordinary',
      'differential',
      'euler',
      'runge-kutta',
      'rk4',
      'phase',
      'plane',
      'direction',
      'field',
      'trajectory',
      'lotka',
      'volterra',
      'pendulum',
      'harmonic',
    ],
    section: 'algorithms',
  },
  {
    href: '/graphs-full',
    labelKey: 'nav.graphs',
    descKey: 'nav.graphsDescription',
    icon: Network,
    keywords: ['dijkstra', 'bfs', 'dfs', 'shortest', 'path', 'node', 'edge'],
    section: 'algorithms',
  },
  {
    href: '/ml-algorithms',
    labelKey: 'nav.ml',
    descKey: 'nav.mlDescription',
    icon: Brain,
    keywords: ['machine learning', 'neural', 'clustering', 'regression', 'kmeans'],
    section: 'algorithms',
  },
  {
    href: '/worksheet',
    labelKey: 'nav.worksheet',
    descKey: 'nav.worksheetDescription',
    icon: BookOpen,
    keywords: ['notebook', 'jupyter', 'cells', 'document'],
    section: 'community',
  },
  {
    href: '/forum',
    labelKey: 'nav.forum',
    descKey: 'nav.forumDescription',
    icon: MessageSquare,
    keywords: ['forum', 'community', 'discuss', 'question', 'answer', 'post', 'thread'],
    section: 'community',
  },
  {
    href: '/gpu-lab',
    labelKey: 'nav.gpuLab',
    descKey: 'commandPalette.pages.gpuLabDescription',
    icon: Zap,
    keywords: ['gpu', 'simulation', 'gallery', 'webgpu', 'lab', 'lorenz', 'heatmap', 'worksheet'],
    section: 'explore',
  },
  {
    href: '/learn',
    labelKey: 'commandPalette.pages.learn',
    descKey: 'commandPalette.pages.learnDescription',
    icon: BookOpen,
    keywords: ['tutorial', 'education', 'course', 'lesson', 'study'],
    section: 'explore',
  },
  {
    href: '/practice',
    labelKey: 'commandPalette.pages.practice',
    descKey: 'commandPalette.pages.practiceDescription',
    icon: PenTool,
    keywords: ['exercise', 'quiz', 'drill', 'exam', 'test'],
    section: 'explore',
  },
  {
    href: '/problems',
    labelKey: 'commandPalette.pages.problems',
    descKey: 'commandPalette.pages.problemsDescription',
    icon: FileQuestion,
    keywords: ['problem set', 'challenge', 'difficulty', 'browse'],
    section: 'explore',
  },
  {
    href: '/settings',
    labelKey: 'nav.settings',
    descKey: 'nav.settingsDescription',
    icon: Settings,
    keywords: ['preferences', 'theme', 'appearance', 'language', 'defaults'],
    section: 'account',
  },
  {
    href: '/profile',
    labelKey: 'nav.profile',
    descKey: 'nav.profileDescription',
    icon: User,
    keywords: ['account', 'avatar', 'level', 'progress', 'user'],
    section: 'account',
  },
] as const satisfies readonly NavRoute[];

/** The literal union of every registered href, so a surface can name a route and have the compiler check it. */
export type NavHref = (typeof NAV_ROUTES)[number]['href'];

const ROUTE_BY_HREF: ReadonlyMap<string, NavRoute> = new Map(
  NAV_ROUTES.map((route) => [route.href, route]),
);

/**
 * The registry entry for `href`. The home grid takes each card's icon from here; the offline links,
 * manifest shortcuts and sitemap name their routes by `NavHref`.
 */
export function navRoute(href: NavHref): NavRoute {
  const route = ROUTE_BY_HREF.get(href);
  // Unreachable for a `NavHref`: the map is built from the same list the type derives from.
  if (route === undefined) throw new Error(`Unregistered nav route: ${href}`);
  return route;
}

/** The routes of the given sections, in registry order. */
export function routesIn(...sections: readonly NavSection[]): readonly NavRoute[] {
  return NAV_ROUTES.filter((route) => (sections as readonly string[]).includes(route.section));
}

/** Whether `pathname` equals `href` or lies beneath it at a segment boundary. */
function matchesSegment(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The single href among `hrefs` that owns `pathname` (longest segment match), if any. */
export function findActiveHref(pathname: string, hrefs: readonly string[]): string | undefined {
  let best: string | undefined;
  for (const href of hrefs) {
    if (matchesSegment(pathname, href) && (best === undefined || href.length > best.length)) {
      best = href;
    }
  }
  return best;
}
