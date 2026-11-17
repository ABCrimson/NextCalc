/**
 * KaTeX Wrapper - LaTeX markup for client-side rendering
 *
 * Emits math as `\(...\)` (inline) or `\[...\]` (display) delimiters inside
 * `katex` / `katex-display` spans, for KaTeX auto-render in the browser. The LaTeX
 * source and the text around it are HTML-escaped, so the output is safe to assign
 * to `innerHTML`. This package does not depend on KaTeX itself.
 */

/**
 * KaTeX render options
 */
export interface KaTeXOptions {
  /** Display mode (block) vs inline */
  displayMode?: boolean;
}

/**
 * Default KaTeX options
 */
export const defaultKaTeXOptions: KaTeXOptions = {
  displayMode: false,
};

/**
 * Render LaTeX to an HTML string of escaped math delimiters for client-side KaTeX
 */
export function renderLaTeX(latex: string, options: KaTeXOptions = {}): string {
  const opts = { ...defaultKaTeXOptions, ...options };
  const source = escapeHtml(latex);

  if (opts.displayMode) {
    return `<span class="katex-display">\\[${source}\\]</span>`;
  }

  return `<span class="katex">\\(${source}\\)</span>`;
}

/**
 * Render LaTeX into a DOM element's `innerHTML` (the markup of `renderLaTeX`)
 */
export function renderLaTeXToElement(
  latex: string,
  element: { innerHTML: string },
  options: KaTeXOptions = {},
): void {
  element.innerHTML = renderLaTeX(latex, options);
}

/**
 * Auto-render math in text
 *
 * Replaces $...$ and $$...$$ with rendered math and HTML-escapes the text between them
 */
export function autoRenderMath(text: string, options: KaTeXOptions = {}): string {
  return text.replace(
    /\$\$([\s\S]+?)\$\$|\$([^$]+)\$|[^$]+|\$/g,
    (segment, display: string | undefined, inline: string | undefined) => {
      if (display !== undefined) return renderLaTeX(display, { ...options, displayMode: true });
      if (inline !== undefined) return renderLaTeX(inline, { ...options, displayMode: false });
      return escapeHtml(segment);
    },
  );
}

/**
 * Escape HTML
 */
function escapeHtml(text: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  return text.replace(/[&<>"']/g, (char) => map[char] ?? char);
}

/**
 * Parse LaTeX environments
 */
export function parseLaTeXEnvironments(latex: string): LaTeXEnvironment[] {
  const environments: LaTeXEnvironment[] = [];
  const regex = /\\begin\{(\w+)\}([\s\S]*?)\\end\{\1\}/g;
  let match = regex.exec(latex);

  while (match !== null) {
    if (match[1] && match[2] !== undefined) {
      environments.push({
        name: match[1],
        content: match[2].trim(),
        position: match.index,
      });
    }
    match = regex.exec(latex);
  }

  return environments;
}

/**
 * LaTeX environment
 */
export interface LaTeXEnvironment {
  name: string;
  content: string;
  position: number;
}

/**
 * Extract equation references
 */
export function extractEquationRefs(latex: string): string[] {
  const refs: string[] = [];
  const regex = /\\label\{([^}]+)\}/g;
  let match = regex.exec(latex);

  while (match !== null) {
    if (match[1]) {
      refs.push(match[1]);
    }
    match = regex.exec(latex);
  }

  return refs;
}
