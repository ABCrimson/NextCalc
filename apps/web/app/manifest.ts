import type { MetadataRoute } from 'next';
import type { NavHref } from '@/lib/nav/routes';
import { THEME_COLOR } from '@/lib/theme-constants';

/**
 * Brand surface shared by the manifest's `theme_color` (browser chrome of the
 * installed app) and `background_color` (splash screen). It is the dark value
 * of `THEME_COLOR` in `lib/theme-constants.ts`.
 */
export const BRAND_SURFACE = THEME_COLOR.dark;

const ICON = { src: '/icon-192.png', sizes: '192x192' } as const;

/** Web app manifest, served at `/manifest.webmanifest`. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'NextCalc Pro - Advanced Scientific Calculator',
    short_name: 'NextCalc Pro',
    description:
      'Professional scientific calculator with symbolic math, matrix operations, plotting, equation solving, and unit conversion',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    launch_handler: { client_mode: 'navigate-existing' },
    orientation: 'any',
    background_color: BRAND_SURFACE,
    theme_color: BRAND_SURFACE,
    lang: 'en-US',
    dir: 'ltr',
    categories: ['education', 'utilities', 'productivity'],
    icons: [
      { src: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
      { src: '/favicon.ico', sizes: '16x16 32x32', type: 'image/x-icon' },
      { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      {
        name: 'Scientific Calculator',
        short_name: 'Calculator',
        url: '/' satisfies NavHref,
        description: 'Open main calculator',
        icons: [ICON],
      },
      {
        name: 'Plot Functions',
        short_name: 'Plot',
        url: '/plot' satisfies NavHref,
        description: '2D and 3D function plotting',
        icons: [ICON],
      },
      {
        name: 'Matrix Calculator',
        short_name: 'Matrix',
        url: '/matrix' satisfies NavHref,
        description: 'Matrix operations and linear algebra',
        icons: [ICON],
      },
      {
        name: 'Equation Solver',
        short_name: 'Solver',
        url: '/solver' satisfies NavHref,
        description: 'Solve linear and quadratic equations',
        icons: [ICON],
      },
      {
        name: 'Unit Converter',
        short_name: 'Units',
        url: '/units' satisfies NavHref,
        description: 'Convert between units of measurement',
        icons: [ICON],
      },
    ],
    related_applications: [],
    prefer_related_applications: false,
  };
}
