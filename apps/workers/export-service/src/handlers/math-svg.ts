/**
 * TeX → path-only SVG with MathJax, for rasterisation by resvg.
 *
 * resvg (WASM) has no fonts inside a Worker, so the raster pipeline needs an
 * SVG whose glyphs are geometry. MathJax's SVG output draws every glyph as a
 * `<path>` (referenced through `<use>` with `fontCache: 'local'`), and the
 * lite adaptor serialises it without a DOM.
 *
 * Fonts: the MathJax NewCM font defines its common glyphs statically and the
 * rest in "dynamic" range files that MathJax normally loads on demand through
 * `mathjax.asyncLoad`. A bundled Worker cannot import a module chosen at run
 * time, so the range files below are imported statically (each import
 * registers its glyphs with the font class) and `mathjax.asyncLoad` is a
 * synchronous no-op, which makes MathJax install a range the first time one of
 * its characters is drawn. Ranges outside the list (other scripts such as
 * Arabic, Hebrew or Devanagari, Braille, polytonic Greek, sans-serif and
 * monospace extensions) are not bundled; a character from one of them makes
 * the render fail with a LatexRenderError instead of shipping a blank glyph,
 * including the cases where the font's character lookup overflows the stack
 * (a RangeError, e.g. \mathit{é} or \mathbf{ά}), and for expressions nested
 * too deeply.
 *
 * The adaptor and SVG output live per isolate; each render gets a fresh TeX
 * input and document, so \newcommand/\def and \label never carry over from one
 * request to the next.
 */

import '@mathjax/mathjax-newcm-font/js/svg/dynamic/accents.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/accents-b-i.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/arrows.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/calligraphic.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/cyrillic.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/double-struck.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/fraktur.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/latin.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/marrows.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/math.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/monospace.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/mshapes.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/sans-serif.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/script.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/shapes.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/symbols.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/symbols-b-i.js';
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/variants.js';
import { MathJaxNewcmFont } from '@mathjax/mathjax-newcm-font/js/svg.js';
import type { LiteDocument } from '@mathjax/src/js/adaptors/lite/Document.js';
import { LiteElement } from '@mathjax/src/js/adaptors/lite/Element.js';
import type { LiteText } from '@mathjax/src/js/adaptors/lite/Text.js';
import { type LiteAdaptor, liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js';
import { TeX } from '@mathjax/src/js/input/tex.js';
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js';
import '@mathjax/src/js/input/tex/base/BaseConfiguration.js';
import '@mathjax/src/js/input/tex/configmacros/ConfigMacrosConfiguration.js';
import '@mathjax/src/js/input/tex/newcommand/NewcommandConfiguration.js';
import '@mathjax/src/js/input/tex/noundefined/NoUndefinedConfiguration.js';
import type TexError from '@mathjax/src/js/input/tex/TexError.js';
import { mathjax } from '@mathjax/src/js/mathjax.js';
import { SVG } from '@mathjax/src/js/output/svg.js';

/** The LaTeX cannot be rendered: a TeX error, or a character the bundled font lacks. */
export class LatexRenderError extends Error {
  override name = 'LatexRenderError';
}

/** Options for {@link renderTexToSvg}. */
export interface MathSvgOptions {
  /** Display (block) style when true, inline (text) style when false. */
  display: boolean;
  /** Size of 1em in CSS px. */
  fontSize: number;
  /** Glyph colour (any SVG paint). */
  color: string;
  /** Background paint, or 'transparent' for none. */
  backgroundColor: string;
  /** Accessible name, written to `<title>`. */
  title: string;
  /** Long description, written to `<desc>`. */
  desc: string;
  /** BCP 47 language of the title and description. */
  lang: string;
}

/** Space around the formula, in em. */
const PADDING_EM = 0.5;
/** MathJax SVG user units per em. */
const UNITS_PER_EM = 1000;

/**
 * Drops characters XML 1.0 does not allow (C0 controls other than tab, LF and
 * CR; lone surrogates; U+FFFE, U+FFFF): one of them anywhere in the SVG makes
 * the document ill-formed, and resvg rejects it whole.
 */
export function xmlChars(str: string): string {
  let out = '';
  for (const ch of str) {
    const code = ch.codePointAt(0) ?? 0;
    const allowed =
      code === 0x09 ||
      code === 0x0a ||
      code === 0x0d ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd) ||
      code >= 0x10000;
    if (allowed) out += ch;
  }
  return out;
}

function escapeXml(str: string): string {
  return xmlChars(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface Renderer {
  adaptor: LiteAdaptor;
  svg: SVG<LiteElement, LiteText, LiteDocument>;
}

let renderer: Renderer | undefined;

function createRenderer(): Renderer {
  // Every range file the renderer can use is imported above; asyncLoad has
  // nothing left to fetch, and being synchronous lets MathJax install a range
  // inside the same render instead of throwing a retry.
  mathjax.asyncLoad = () => undefined;
  mathjax.asyncIsSynchronous = true;

  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const svg = new SVG<LiteElement, LiteText, LiteDocument>({
    fontCache: 'local',
    fontData: MathJaxNewcmFont,
  });
  return { adaptor, svg };
}

/**
 * A fresh TeX input jax and document for one render, so macros defined with
 * \newcommand/\def and equation labels never carry over to the next request.
 */
function newDocument(svg: Renderer['svg']) {
  const tex = new TeX({
    // configmacros supplies the `macros` option: the same \RR … \QQ shorthands
    // the KaTeX SVG export defines.
    packages: ['base', 'ams', 'newcommand', 'noundefined', 'configmacros'],
    macros: {
      RR: '\\mathbb{R}',
      CC: '\\mathbb{C}',
      ZZ: '\\mathbb{Z}',
      NN: '\\mathbb{N}',
      QQ: '\\mathbb{Q}',
    },
    formatError: (_jax: unknown, error: TexError) => {
      throw new LatexRenderError(error.message);
    },
  });
  const rethrow = (_doc: unknown, _math: unknown, error: unknown) => {
    throw error instanceof Error ? error : new LatexRenderError(String(error));
  };
  return mathjax.document('', {
    InputJax: tex,
    OutputJax: svg,
    compileError: rethrow,
    typesetError: rethrow,
  });
}

/**
 * Renders a TeX expression (without math delimiters) to a standalone SVG whose
 * glyphs are paths, sized in CSS px with 1em = `fontSize` px plus a padding of
 * half an em on every side.
 *
 * @throws LatexRenderError for TeX errors (MathJax `merror` / `data-mjx-error`)
 *   and for characters the bundled font cannot draw
 */
export function renderTexToSvg(tex: string, options: MathSvgOptions): string {
  renderer ??= createRenderer();
  const { adaptor, svg } = renderer;
  const { display, fontSize, color, backgroundColor, title, desc, lang } = options;

  let container: LiteElement;
  try {
    container = newDocument(svg).convert(xmlChars(tex), {
      display,
      em: fontSize,
      ex: fontSize / 2,
    });
  } catch (error) {
    // A RangeError here is a stack overflow. NewCM's FontData.getChar recurses
    // without end on a character outside the bundled ranges in some variants
    // (\mathit{é}, \mathbf{ά}), and the parser and layout recurse once per
    // nesting level ({{{…}}}, \sqrt{\sqrt{…}}).
    if (error instanceof RangeError) {
      throw new LatexRenderError(
        'The expression is nested too deeply or uses a character the export font cannot draw',
      );
    }
    throw error;
  }
  const math = adaptor.firstChild(container);
  if (!(math instanceof LiteElement) || math.kind !== 'svg') {
    throw new LatexRenderError('MathJax produced no SVG');
  }

  // The formula's box in MathJax units (1/1000 em), y pointing down.
  const [, , boxWidth = 0, boxHeight = 0] = String(adaptor.getAttribute(math, 'viewBox') ?? '')
    .split(/\s+/)
    .map(Number);
  const scale = fontSize / UNITS_PER_EM;
  const padding = PADDING_EM * fontSize;
  const mathWidth = boxWidth * scale;
  const mathHeight = boxHeight * scale;
  const width = Math.ceil(mathWidth + 2 * padding);
  const height = Math.ceil(mathHeight + 2 * padding);

  // Nest MathJax's own <svg> (which keeps its viewBox) at the centre of the
  // padded canvas; `color` feeds the glyphs' fill="currentColor".
  for (const name of ['style', 'role', 'focusable', 'xmlns', 'xmlns:xlink']) {
    adaptor.removeAttribute(math, name);
  }
  adaptor.setAttribute(math, 'x', String((width - mathWidth) / 2));
  adaptor.setAttribute(math, 'y', String((height - mathHeight) / 2));
  adaptor.setAttribute(math, 'width', String(mathWidth));
  adaptor.setAttribute(math, 'height', String(mathHeight));
  adaptor.setAttribute(math, 'overflow', 'visible');
  adaptor.setAttribute(math, 'color', xmlChars(color));
  // XML serialisation escapes '<' and '>' in attribute values (data-latex).
  const markup = adaptor.serializeXML(math);

  if (markup.includes('data-mjx-error') || markup.includes('data-mml-node="merror"')) {
    throw new LatexRenderError(/data-mjx-error="([^"]*)"/.exec(markup)?.[1] ?? 'TeX error');
  }
  // MathJax writes a character the font lacks as <text data-variant="…">,
  // which resvg cannot draw without system fonts.
  const unknown = /<text data-variant="[^"]*"[^>]*>([^<]*)<\/text>/.exec(markup);
  if (unknown) {
    throw new LatexRenderError(`The export font has no glyph for "${unknown[1]}"`);
  }

  const background =
    backgroundColor === 'transparent'
      ? ''
      : `<rect width="100%" height="100%" fill="${escapeXml(backgroundColor)}"/>`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
    `width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ` +
    `role="img" xml:lang="${escapeXml(lang)}">` +
    `<title>${escapeXml(title)}</title><desc>${escapeXml(desc)}</desc>${background}${markup}</svg>`
  );
}
