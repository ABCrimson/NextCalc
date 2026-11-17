/**
 * Internal SVG generation, entirely in JavaScript — no filesystem, no
 * Node.js globals, compatible with Cloudflare Workers.
 *
 * Two rendering modes:
 *
 * 1. **Rich SVG** (`generateSvgFromLatex`): KaTeX's `renderToString` output
 *    and inlined CSS inside a `<foreignObject>`. Renders in browsers and is
 *    the `.svg` export.
 *
 * 2. **Rasterisable SVG** (`generateRasterSvgFromLatex`): MathJax output with
 *    every glyph drawn as a path (math-svg.ts), which resvg (WASM) rasterises
 *    in the PNG/PDF pipeline.
 */

import katex from 'katex';
import { LatexRenderError, renderTexToSvg, xmlChars } from './math-svg.js';
import { accessibleName } from './spoken-math.js';

export { LatexRenderError };

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** Options accepted by both SVG generation modes. */
export interface SvgOptions {
  fontSize: number;
  color: string;
  backgroundColor: string;
  inline: boolean;
  /** BCP 47 language of the accessible name (default `en`). */
  lang?: string;
}

// ---------------------------------------------------------------------------
// KaTeX size scale: `katex-sizing reset-sizeA sizeB` sets the font size to
// KATEX_SIZES[B - 1] / KATEX_SIZES[A - 1] em (KaTeX's sizingMultiplier table;
// fractions and scripts use it to shrink their content).
// ---------------------------------------------------------------------------

const KATEX_SIZES = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.44, 1.728, 2.074, 2.488] as const;

function sizeRatio(from: number, to: number): number {
  return (KATEX_SIZES[to - 1] ?? 1) / (KATEX_SIZES[from - 1] ?? 1);
}

/** The `.katex-sizing.reset-sizeA.sizeB` font-size rules for every A, B pair. */
function sizingCss(): string {
  return KATEX_SIZES.flatMap((_, a) =>
    KATEX_SIZES.map(
      (_size, b) =>
        `.katex .katex-sizing.reset-size${a + 1}.size${b + 1}{font-size:${+sizeRatio(a + 1, b + 1).toFixed(5)}em}`,
    ),
  ).join('\n');
}

// ---------------------------------------------------------------------------
// KaTeX CSS — minimal inline stylesheet for Workers (no font files).
//
// Font files (woff2/woff/ttf) cannot be bundled into a Worker script.
// KaTeX's HTML output still renders correctly using system math fonts
// (STIX Two Math, Cambria Math, Times New Roman) which cover virtually
// all math symbols. The CSS below follows the installed KaTeX stylesheet
// (katex/dist/katex.css, same class names) for what the layout needs: bases
// and struts, the visually hidden MathML, vlists, fractions, sizing, and the
// SVG pieces of radicals and stretchy delimiters. Spacing between atoms comes
// from the explicit `mspace` kerns KaTeX emits, so no atom-class margins are
// added. Local additions: system math font families, `white-space:nowrap` on
// `.katex-html` (an inline formula never wraps inside the fixed-size SVG),
// `inline-block` on `.sqrt`, and the frac-line border outside `.mfrac`.
// ---------------------------------------------------------------------------

const KATEX_CSS = `
.katex{font:normal 1.21em 'STIX Two Math','Cambria Math','Latin Modern Math','Times New Roman',serif;line-height:1.2;text-indent:0;text-rendering:auto;direction:ltr}
.katex-display{display:block;margin:1em 0;text-align:center}
.katex-display>.katex{display:block;text-align:center;white-space:nowrap}
.katex .katex-mathml{position:absolute;clip-path:inset(50%);padding:0;border:0;height:1px;width:1px;overflow:hidden}
.katex .katex-html{display:inline-block;white-space:nowrap}
.katex .katex-base{position:relative;display:inline-block;white-space:nowrap;width:min-content}
.katex .katex-strut{display:inline-block}
.katex .nulldelimiter{display:inline-block;width:.12em}
.katex .mspace{display:inline-block}
.katex .frac-line{border-bottom-style:solid;border-bottom-width:0.04em;width:100%}
.katex .mfrac>span>span{text-align:center}
.katex .mfrac .frac-line{width:100%}
.katex .sqrt{display:inline-block}
.katex .vlist-t{display:inline-table;table-layout:fixed;border-collapse:collapse}
.katex .vlist-r{display:table-row}
.katex .vlist{display:table-cell;vertical-align:bottom;position:relative}
.katex .vlist>span{display:block;height:0;position:relative}
.katex .vlist>span>span{display:inline-block}
.katex .vlist>span>.pstrut{overflow:hidden;width:0}
.katex .vlist-s{display:table-cell;vertical-align:bottom;font-size:1px;width:2px;min-width:2px}
.katex .msupsub{text-align:left}
.katex .delimsizing.size1{font-family:'STIX Two Math','Cambria Math',serif}
.katex .delimsizing.size2{font-family:'STIX Two Math','Cambria Math',serif}
.katex .delimsizing.size3{font-family:'STIX Two Math','Cambria Math',serif}
.katex .delimsizing.size4{font-family:'STIX Two Math','Cambria Math',serif}
.katex .op-symbol{position:relative}
.katex .op-symbol.large-op{font-size:1.5em}
.katex .op-symbol.small-op{font-size:1em}
.katex .mtable .vertical-separator{display:inline-block;min-width:1px}
.katex .mtable .arraycolsep{display:inline-block}
.katex .svg-align{text-align:left}
.katex svg{display:block;position:absolute;width:100%;height:inherit;fill:currentColor;stroke:currentColor}
.katex svg path{stroke:none}
.katex .hide-tail{width:100%;position:relative;overflow:hidden}
${sizingCss()}
`;

// ---------------------------------------------------------------------------
// XML / HTML helpers
// ---------------------------------------------------------------------------

/** Removes surrounding math delimiters (`$$…$$`, `$…$`, `\[…\]`, `\(…\)`). */
function stripDelimiters(latex: string): string {
  return latex
    .trim()
    .replace(/^\$\$|\$\$$/g, '')
    .replace(/^\$|\$$/g, '')
    .replace(/^\\\[|\\\]$/g, '')
    .replace(/^\\\(|\\\)$/g, '');
}

function escapeXml(str: string): string {
  return xmlChars(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ---------------------------------------------------------------------------
// Layout measurement of KaTeX's HTML output
// ---------------------------------------------------------------------------

/** Space around the formula inside the SVG, in px. */
const PADDING_PX = 8;
/**
 * Width headroom for glyph widths: KaTeX's own fonts cannot ship in a Worker,
 * so the browser draws with system math fonts (STIX Two Math, Cambria Math),
 * whose advances run up to about 30% wider than the KaTeX-metric estimates
 * below. Content wider still overflows visibly instead of being clipped.
 */
const WIDTH_SLACK = 1.3;
/** Extra em on every edge for glyph ink outside KaTeX's metric boxes. */
const EDGE_SLACK_EM = 0.2;

interface HtmlBox {
  tag: string;
  classes: ReadonlySet<string>;
  style: string;
  children: (HtmlBox | string)[];
}

function attribute(attrs: string, name: string): string | undefined {
  return attrs
    .match(new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`))
    ?.slice(1)
    .find(Boolean);
}

/** Parses KaTeX's HTML output (well-formed spans, svg and text) into a box tree. */
function parseKatexHtml(html: string): HtmlBox {
  const root: HtmlBox = { tag: '#root', classes: new Set(), style: '', children: [] };
  const stack: HtmlBox[] = [root];
  for (const [, closing, tag, attrs = '', selfClosing, text] of html.matchAll(
    /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:=(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|([^<]+)/g,
  )) {
    const parent = stack.at(-1) ?? root;
    if (text !== undefined) {
      parent.children.push(text.replace(/&#?\w+;/g, 'x'));
    } else if (closing) {
      if (stack.length > 1) stack.pop();
    } else if (tag !== undefined) {
      const box: HtmlBox = {
        tag,
        classes: new Set((attribute(attrs, 'class') ?? '').split(/\s+/).filter(Boolean)),
        style: attribute(attrs, 'style') ?? '',
        children: [],
      };
      parent.children.push(box);
      if (!selfClosing) stack.push(box);
    }
  }
  return root;
}

/** A length in em from an inline style declaration, or undefined. */
function styleEm(style: string, property: string): number | undefined {
  const value = style.match(new RegExp(`(?:^|;)${property}:(-?[\\d.]+)em`))?.[1];
  return value === undefined ? undefined : Number(value);
}

const WIDE_OPERATORS = new Set('+−=<>±×÷≤≥≠≈≡→←⇒⇐∈∉⊂⊃∼≃');
const LARGE_SUMS = new Set('∑∏∐⋃⋂⨁⨂');
const LARGE_INTEGRALS = new Set('∫∬∭∮');

/** Advance width in em of one glyph, from KaTeX's font metrics by glyph class. */
function glyphWidth(ch: string, largeOp: boolean): number {
  if (largeOp && LARGE_SUMS.has(ch)) return 1.444;
  if (largeOp && LARGE_INTEGRALS.has(ch)) return 0.944;
  if (LARGE_SUMS.has(ch)) return 1;
  if (ch === '​') return 0;
  if (/[0-9]/.test(ch)) return 0.5;
  if (/[a-z]/.test(ch)) return 0.53;
  if (/[A-Z]/.test(ch)) return 0.75;
  if (WIDE_OPERATORS.has(ch)) return 0.778;
  if ('()[]{}|'.includes(ch)) return 0.39;
  if (',.;:!'.includes(ch)) return 0.28;
  if (/\s/.test(ch)) return 0.25;
  return 0.6 * (largeOp ? 1.4 : 1);
}

/** Width in em (of the parent's font size) of a box laid out by KaTeX's CSS. */
function boxWidth(node: HtmlBox | string, largeOp: boolean): number {
  if (typeof node === 'string') {
    let width = 0;
    for (const ch of node) width += glyphWidth(ch, largeOp);
    return width;
  }
  const { tag, classes, style } = node;
  if (
    tag === 'svg' ||
    classes.has('katex-mathml') ||
    classes.has('katex-strut') ||
    classes.has('pstrut') ||
    classes.has('vlist-s')
  ) {
    return 0;
  }
  if (classes.has('nulldelimiter')) return 0.12;

  const inLargeOp = largeOp || classes.has('large-op');
  const widths = node.children.map((child) => boxWidth(child, inLargeOp));
  // vlist-t rows and vlist entries stack vertically; everything else flows inline.
  const stacked = classes.has('vlist-t') || classes.has('vlist');
  let width = stacked ? Math.max(0, ...widths) : widths.reduce((sum, w) => sum + w, 0);

  width = styleEm(style, 'width') ?? width;
  width = Math.max(width, styleEm(style, 'min-width') ?? 0);
  for (const side of ['margin-left', 'margin-right', 'padding-left', 'padding-right']) {
    width += styleEm(style, side) ?? 0;
  }

  return width * sizingScale(classes);
}

/** Font-size factor of a `katex-sizing reset-sizeA sizeB` box (1 for any other box). */
function sizingScale(classes: ReadonlySet<string>): number {
  if (!classes.has('katex-sizing')) return 1;
  let from: number | undefined;
  let to: number | undefined;
  for (const name of classes) {
    from ??= Number(name.match(/^reset-size(\d+)$/)?.[1]) || undefined;
    to ??= Number(name.match(/^size(\d+)$/)?.[1]) || undefined;
  }
  return from && to ? sizeRatio(from, to) : 1;
}

/** Height in em of one line of bases: max ascent plus max depth of their struts. */
function lineHeight(bases: readonly HtmlBox[]): number {
  let ascent = 0;
  let depth = 0;
  for (const base of bases) {
    const strut = base.children.find(
      (child): child is HtmlBox => typeof child !== 'string' && child.classes.has('katex-strut'),
    );
    if (!strut) continue;
    const height = styleEm(strut.style, 'height') ?? 0;
    const strutDepth = -(styleEm(strut.style, 'vertical-align') ?? 0);
    ascent = Math.max(ascent, height - strutDepth);
    depth = Math.max(depth, strutDepth);
  }
  return ascent + depth;
}

function findByClass(node: HtmlBox, className: string): HtmlBox | undefined {
  if (node.classes.has(className)) return node;
  for (const child of node.children) {
    if (typeof child === 'string') continue;
    const found = findByClass(child, className);
    if (found) return found;
  }
  return undefined;
}

/**
 * Measures KaTeX HTML output in em of the `.katex` font size.
 *
 * Height is exact: each `.katex-base` starts with a `.katex-strut` whose
 * `height` and `vertical-align` are KaTeX's computed height + depth and depth.
 * Width sums the box structure the way KaTeX's CSS lays it out: explicit
 * spaces, kerns and column widths in em, stacked rows (fractions, scripts,
 * matrix cells) as their widest row, size changes through the sizing table,
 * and glyph advances by glyph class. Top-level `\\` newlines start new lines.
 */
export function measureKatexHtml(html: string): { widthEm: number; heightEm: number } {
  const katexHtml = findByClass(parseKatexHtml(html), 'katex-html');
  if (!katexHtml) return { widthEm: 0, heightEm: 0 };

  const lines: HtmlBox[][] = [[]];
  for (const child of katexHtml.children) {
    if (typeof child === 'string') continue;
    if (child.classes.has('katex-newline')) lines.push([]);
    else lines.at(-1)?.push(child);
  }

  return {
    widthEm: Math.max(
      0,
      ...lines.map((bases) => bases.reduce((sum, base) => sum + boxWidth(base, false), 0)),
    ),
    heightEm: lines.reduce((sum, bases) => sum + lineHeight(bases), 0),
  };
}

// ---------------------------------------------------------------------------
// 1. Rich SVG via KaTeX (browser-renderable, <foreignObject>)
// ---------------------------------------------------------------------------

/** Upper bound, in em, for sizes the input specifies (e.g. `\rule{…}{…}`). */
const MAX_USER_SIZE_EM = 50;

/**
 * Renders LaTeX to a standalone SVG string using KaTeX.
 *
 * The SVG embeds KaTeX's HTML output inside a `<foreignObject>` together
 * with inlined CSS, making it fully self-contained — no external
 * stylesheets or fonts needed when viewed in a browser.
 *
 * The input is untrusted and the SVG is published on a first-party domain,
 * so the KaTeX options keep it inert:
 * - `output: "htmlAndMathml"` — dual output for accessibility
 * - `displayMode`             — block vs inline rendering
 * - `throwOnError: false`     — graceful fallback for bad input
 * - `errorColor`              — visible error indicator
 * - `strict: "ignore"`        — permissive parsing
 * - `trust: false`            — `\href`, `\url`, `\includegraphics` and the
 *                               `\html*` commands render as errors, so input can
 *                               emit no links, external loads or HTML attributes
 * - `globalGroup: false`      — isolated macro scope per render
 * - `maxExpand: 1000`         — KaTeX's macro-expansion limit
 * - `maxSize: 50`             — user-specified sizes are capped at 50em
 * - `minRuleThickness: 0.04`  — crisp fraction/rule lines
 *
 * @param latex   — LaTeX expression (bare or delimited)
 * @param options — rendering configuration
 * @returns standalone SVG markup string
 */
export async function generateSvgFromLatex(latex: string, options: SvgOptions): Promise<string> {
  const { fontSize, color, backgroundColor, inline, lang = 'en' } = options;

  // Characters XML 1.0 forbids would make the SVG ill-formed wherever KaTeX echoes them
  const source = xmlChars(latex);
  const katexHtml = katex.renderToString(stripDelimiters(source), {
    displayMode: !inline,
    output: 'htmlAndMathml',
    throwOnError: false,
    errorColor: '#cc0000',
    strict: 'ignore',
    trust: false,
    globalGroup: false,
    maxExpand: 1000,
    maxSize: MAX_USER_SIZE_EM,
    minRuleThickness: 0.04,
    colorIsTextColor: false,
    fleqn: false,
    leqno: false,
    macros: {
      '\\RR': '\\mathbb{R}',
      '\\CC': '\\mathbb{C}',
      '\\ZZ': '\\mathbb{Z}',
      '\\NN': '\\mathbb{N}',
      '\\QQ': '\\mathbb{Q}',
    },
  });

  // Size from KaTeX's own layout: the struts carry its exact vertical metrics,
  // and the width is summed over the box structure (see measureKatexHtml).
  // The stylesheet below fixes the .katex font size at `fontSize` px, so 1em
  // of KaTeX output is `fontSize` px.
  const box = measureKatexHtml(katexHtml);
  const svgWidth = Math.ceil(
    (box.widthEm * WIDTH_SLACK + 2 * EDGE_SLACK_EM) * fontSize + 2 * PADDING_PX,
  );
  const svgHeight = Math.ceil((box.heightEm + 2 * EDGE_SLACK_EM) * fontSize + 2 * PADDING_PX);

  const bgRect =
    backgroundColor !== 'transparent'
      ? `<rect width="100%" height="100%" fill="${escapeXml(backgroundColor)}"/>`
      : '';

  // Font face references stripped from CSS — KaTeX will fall back to
  // system serif fonts (Times New Roman, etc.) which cover the vast
  // majority of math symbols.  The HTML includes MathML as well for
  // screen-reader accessibility.
  const cssWithColor = `${KATEX_CSS}
.katex { font-size: ${fontSize}px !important; color: ${color}; }
.katex-display { margin: 0 !important; }`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     xmlns:xlink="http://www.w3.org/1999/xlink"
     width="${svgWidth}" height="${svgHeight}"
     viewBox="0 0 ${svgWidth} ${svgHeight}" overflow="visible"
     role="img" xml:lang="${escapeXml(lang)}">
  <title>${escapeXml(accessibleName(source, lang))}</title>
  <desc>${escapeXml(source)}</desc>
  ${bgRect}
  <foreignObject x="0" y="0" width="100%" height="100%" overflow="visible">
    <div xmlns="http://www.w3.org/1999/xhtml"
         style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:${PADDING_PX}px;box-sizing:border-box;">
      <style>${cssWithColor}</style>
      ${katexHtml}
    </div>
  </foreignObject>
</svg>`;
}

// ---------------------------------------------------------------------------
// 2. Rasterisable SVG via MathJax (glyphs as paths, for resvg)
// ---------------------------------------------------------------------------

/**
 * Renders LaTeX to a path-only SVG for the PNG and PDF pipelines.
 *
 * resvg cannot draw `<foreignObject>` and has no fonts inside a Worker, so
 * the formula is typeset by MathJax (math-svg.ts) with every glyph drawn as a
 * path. Like the rich SVG, the image is named by the spoken reading in
 * `<title>` and carries the LaTeX source in `<desc>`.
 *
 * @param latex   — LaTeX expression (bare or delimited)
 * @param options — rendering configuration
 * @returns standalone SVG markup string
 * @throws LatexRenderError when MathJax reports a TeX error or the bundled
 *   font has no glyph for a character
 */
export async function generateRasterSvgFromLatex(
  latex: string,
  options: SvgOptions,
): Promise<string> {
  const { fontSize, color, backgroundColor, inline, lang = 'en' } = options;
  return renderTexToSvg(stripDelimiters(latex), {
    display: !inline,
    fontSize,
    color,
    backgroundColor,
    title: accessibleName(latex, lang),
    desc: latex,
    lang,
  });
}
