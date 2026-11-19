'use client';

/**
 * MathTex (spec 5.3, 4.5): TeX typeset by KaTeX. Where chooseMathOutput picks mathml, the browser
 * lays the MathML out in STIX Two Math; elsewhere KaTeX HTML is shown with its MathML layer kept
 * for assistive technology. It is named MathTex, not Math, so the global Math is never shadowed
 * (ruling 93). KaTeX runs with throwOnError: true; a thrown error (a katex.ParseError or any
 * other) renders the TeX in a <code> and the message as React text, so error output never passes
 * through innerHTML. KaTeX's own markup is the component's one injection.
 *
 * @module components/math/math
 */

import { renderToString } from 'katex';
import { type ReactElement, useSyncExternalStore } from 'react';
import { stixMath } from '@/styles/fonts';

export interface MathTexProps {
  /** The TeX to typeset. */
  readonly tex: string;
  /** Display layout: KaTeX's displayMode, which sets display="block" on the <math>. */
  readonly display?: boolean;
  /**
   * Caller prose that names the expression for assistive technology; never the raw TeX
   * (design-system-ux-20). Without it the host is a plain span and the MathML is what is read.
   */
  readonly label?: string;
}

/**
 * Substrings of KaTeX 0.19.1's MathML that lie outside MathML Core (spec 5.3): <menclose> from
 * \cancel and \boxed, <mtable> from cases, pmatrix and every other array environment. An
 * expression whose MathML holds one stays on htmlAndMathml until its own parity row passes.
 */
export const ENCLOSURE_MARKERS: readonly string[] = ['<menclose', '<mtable'];

export const MATH_ENGINES = ['chromium', 'firefox', 'webkit'] as const;
export type MathEngine = (typeof MATH_ENGINES)[number];

/**
 * Per-engine MathML parity (spec 5.3, acceptance 8): true only for an engine in which every row
 * of e2e/math-parity.spec.ts passed on win32. Transcribed from that spec's PARITY_FAILS (an
 * engine is true exactly when its list is []): change the two together. An engine that is false
 * renders htmlAndMathml, laid out by the global KaTeX CSS (app/globals.css).
 */
export const MATH_PARITY: Readonly<Record<MathEngine, boolean>> = {
  chromium: false,
  firefox: false,
  webkit: false,
};

/**
 * The parity corpus rows whose MathML holds an ENCLOSURE_MARKERS substring (pmatrix, cases,
 * cancel, boxed). In a passed engine these exact TeX strings passed their own rows; any other TeX
 * with a marker stays on htmlAndMathml (spec 5.3).
 */
export const PARITY_ENCLOSURE_TEX: readonly string[] = [
  String.raw`\begin{pmatrix}1&2\\3&4\end{pmatrix}`,
  String.raw`f(x)=\begin{cases}x&x>0\\-x&x\le 0\end{cases}`,
  String.raw`\frac{\cancel{x}\,y}{\cancel{x}}`,
  String.raw`\boxed{x=2}`,
];

/** The engine a user agent names, or null. Every iOS browser is WebKit, whatever it calls itself. */
export function detectMathEngine(userAgent: string): MathEngine | null {
  if (/\b(?:CriOS|FxiOS|EdgiOS)\//.test(userAgent)) return 'webkit';
  if (/\bFirefox\//.test(userAgent)) return 'firefox';
  if (/\b(?:Chrome|Chromium|Edg)\//.test(userAgent)) return 'chromium';
  if (/\bAppleWebKit\//.test(userAgent)) return 'webkit';
  return null;
}

/**
 * The KaTeX output for one expression in one engine (spec 5.3): MathML only in an engine that
 * passed parity, and there, for TeX whose MathML has a marker, only when it is a corpus row.
 * The server and an unknown engine get htmlAndMathml, whose MathML layer stays for assistive
 * technology (spec 4.5).
 */
export function chooseMathOutput(
  tex: string,
  mathml: string,
  engine: MathEngine | null,
  parity: Readonly<Record<MathEngine, boolean>> = MATH_PARITY,
): 'mathml' | 'htmlAndMathml' {
  if (engine === null || !parity[engine]) return 'htmlAndMathml';
  const enclosed = ENCLOSURE_MARKERS.some((marker) => mathml.includes(marker));
  return enclosed && !PARITY_ENCLOSURE_TEX.includes(tex) ? 'htmlAndMathml' : 'mathml';
}

/** The user agent never changes during a page's life, so nothing is subscribed. */
const subscribeToNothing = () => () => undefined;

/** The engine on the client; null on the server and in the hydrating render, so markup matches. */
function useMathEngine(): MathEngine | null {
  return useSyncExternalStore(
    subscribeToNothing,
    () => detectMathEngine(navigator.userAgent),
    () => null,
  );
}

let mathFontRequested = false;

/**
 * Starts the STIX Two Math download once per page (spec 5.3). The face has no subsets, so next/font
 * does not preload it; call this on the first focus or pointer entry of an input whose results are
 * typeset, so the file is in flight before the first MathML needs it. The family is the next/font
 * object's (font-families test). A failed load is ignored: <math> then lays out in the next family
 * of --font-math.
 */
export function warmMathFont(): void {
  if (mathFontRequested) return;
  mathFontRequested = true;
  document.fonts.load(`1em ${stixMath.style.fontFamily}`).catch(() => undefined);
}

/**
 * Typesets `tex` (spec 5.3): the MathML string first, then the output chooseMathOutput picks for
 * it. A host span carries the markup; the default (inline) layout adds no class of its own.
 */
export function MathTex({ tex, display = false, label }: MathTexProps): ReactElement {
  const engine = useMathEngine();
  // A caller's label needs a role that supports naming (components/ui/math-renderer.tsx does the
  // same); without one the span stays generic, so no role="math" by default (spec 4.5).
  const named = label === undefined ? {} : { role: 'math', 'aria-label': label };
  let markup: string;
  try {
    const mathml = renderToString(tex, {
      output: 'mathml',
      throwOnError: true,
      displayMode: display,
    });
    const output = chooseMathOutput(tex, mathml, engine);
    markup =
      output === 'mathml'
        ? mathml
        : renderToString(tex, { output, throwOnError: true, displayMode: display });
  } catch (error) {
    return (
      <span {...named} className="inline-flex flex-wrap items-baseline gap-x-2">
        <code className="font-mono">{tex}</code>
        <span className="text-muted-foreground text-xs">
          {error instanceof Error ? error.message : String(error)}
        </span>
      </span>
    );
  }
  return (
    <span
      {...named}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: KaTeX renderToString output, which escapes the TeX; MathTex's one injection (spec 5.3)
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
