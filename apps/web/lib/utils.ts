import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge with the Tailwind CSS v4 line-height rule.
 *
 * The default config of tailwind-merge 3.7.2-dev.1a08784 (src/lib/default-config.ts:2543-2544) keeps a
 * `font-size` -> `leading` entry in `conflictingClassGroups` "for compatibility although Tailwind CSS
 * v4 doesn't need it": a later
 * `text-sm` drops an earlier `leading-none`. Upstream notes that in Tailwind v4 a font size without a
 * line-height modifier does not override an earlier `leading-*`, and that overriding the entry with
 * an empty array opts into that behavior. This app is on Tailwind v4, and CardTitle, AlertTitle,
 * DialogTitle and Label keep their `leading-none` base when a call site adds a `text-*` size (the
 * merge since the 3.7.0-dev.7dff1d0 build, ruling 147 of the S3 ledger).
 */
const twMerge = extendTailwindMerge({
  override: { conflictingClassGroups: { 'font-size': [] } },
});

/**
 * Utility function to merge Tailwind CSS classes with proper precedence
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Debounce function for search inputs
 */
export function debounce<T extends (...args: never[]) => unknown>(
  func: T,
  wait: number,
): (...args: Parameters<T>) => void {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  return (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

/**
 * Fuzzy match for search functionality
 */
export function fuzzyMatch(text: string, search: string): boolean {
  const searchLower = search.toLowerCase();
  const textLower = text.toLowerCase();

  let searchIndex = 0;
  for (let i = 0; i < textLower.length && searchIndex < searchLower.length; i++) {
    if (textLower[i] === searchLower[searchIndex]) {
      searchIndex++;
    }
  }

  return searchIndex === searchLower.length;
}

/**
 * Generate a unique ID
 */
export function generateId(): string {
  return crypto.randomUUID();
}
