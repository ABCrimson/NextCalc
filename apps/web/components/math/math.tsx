/**
 * MathTex (spec 5.3, 4.5): TeX typeset by KaTeX as MathML and laid out by the browser in STIX Two
 * Math. It is named MathTex, not Math, so the global Math is never shadowed (ruling 93). KaTeX runs
 * with throwOnError: true; a thrown error (a katex.ParseError or any other) renders the TeX in a
 * <code> and the message as React text, so error output never passes through innerHTML. KaTeX's
 * own markup is the component's one injection.
 *
 * @module components/math/math
 */

import { renderToString } from 'katex';
import type { ReactElement } from 'react';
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

/**
 * MathTex's output for one expression in one engine (spec 5.3). No engine has passed the MathML
 * parity test yet, so every expression renders htmlAndMathml: KaTeX HTML, laid out by the global
 * KaTeX CSS, with the MathML layer kept for assistive technology (spec 4.5). The parameters are
 * what a per-engine routing reads; until an engine passes, none of them changes the answer.
 */
export function chooseMathOutput(
  _tex: string,
  _mathml: string,
  _engine: 'chromium' | 'firefox' | 'webkit' | null,
  _parity?: Readonly<Record<'chromium' | 'firefox' | 'webkit', boolean>>,
): 'mathml' | 'htmlAndMathml' {
  return 'htmlAndMathml';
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
    const output = chooseMathOutput(tex, mathml, null);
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
