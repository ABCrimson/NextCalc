/**
 * Pure source rewrites used by `generate-favicons.ts`: each one swaps the
 * `sizes` of the `/favicon.ico` entry and throws when the entry is absent.
 */

const manifestIcoRe = /(src: '\/favicon\.ico', sizes: ')[^']*(')/;
const layoutIcoRe = /(url: '\/favicon\.ico', sizes: ')[^']*(')/;

function rewrite(source: string, re: RegExp, file: string, sizes: string): string {
  if (!re.test(source)) throw new Error(`${file}: favicon.ico sizes entry not found`);
  return source.replace(re, `$1${sizes}$2`);
}

/** Sets the `/favicon.ico` icon sizes in the text of `app/manifest.ts`. */
export function rewriteManifestIcoSizes(source: string, sizes: string): string {
  return rewrite(source, manifestIcoRe, 'manifest.ts', sizes);
}

/** Sets the `/favicon.ico` icon sizes in the text of `app/[locale]/layout.tsx`. */
export function rewriteLayoutIcoSizes(source: string, sizes: string): string {
  return rewrite(source, layoutIcoRe, 'layout.tsx', sizes);
}
