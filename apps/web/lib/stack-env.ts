import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Build-time `env` map for the homepage hero badges.
 *
 * next.config.ts spreads `stackEnv` into its `env` option, so Next.js inlines
 * each value as a string literal (no package.json ever reaches the client
 * bundle). lib/stack-versions.ts reads the same names and formats them for
 * display. Node-only: this module runs while the config loads, never in the
 * browser.
 */

const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8')) as {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

/** The exact pin of a dependency or devDependency, or '' when it is absent. */
const pin = (name: string): string => pkg.dependencies[name] ?? pkg.devDependencies[name] ?? '';

export const stackEnv = {
  NEXT_PUBLIC_STACK_TYPESCRIPT: pin('typescript'),
  NEXT_PUBLIC_STACK_TAILWIND: pin('tailwindcss'),
  NEXT_PUBLIC_STACK_REACT: pin('react'),
  NEXT_PUBLIC_STACK_NEXT: pin('next'),
} as const;
