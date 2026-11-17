/**
 * Unmocked tests for the KaTeX SVG renderer (svg-internal.ts).
 *
 * The rendered SVG is published on a first-party domain, so untrusted LaTeX
 * must never produce script URLs, external resource loads, or attacker-chosen
 * HTML attributes, and user-specified sizes must stay bounded. The SVG's size
 * comes from KaTeX's layout metrics, and the raster SVG (PNG/PDF pipeline) is
 * a pure <text> SVG with escaped content.
 */

import { describe, expect, it, vi } from 'vitest';
import { exportToSvg } from '../handlers/svg.js';
import {
  generateRasterSvgFromLatex,
  generateSvgFromLatex,
  type SvgOptions,
} from '../handlers/svg-internal.js';

const OPTIONS: SvgOptions = {
  fontSize: 16,
  color: '#000000',
  backgroundColor: 'transparent',
  inline: false,
};

describe('generateSvgFromLatex: untrusted input', () => {
  it.each([
    ['\\href', '\\href{javascript:alert(document.domain)}{Click for the solution}'],
    ['\\url', '\\url{javascript:alert(1)}'],
  ])('%s with a javascript: URL emits no link', async (_command, latex) => {
    const svg = await generateSvgFromLatex(latex, OPTIONS);
    // The LaTeX source stays readable in <desc>; it must never become a link target.
    expect(svg).not.toMatch(/href\s*=\s*["']?\s*javascript:/i);
    expect(svg).not.toContain('<a ');
  });

  it('\\includegraphics does not load an external image', async () => {
    const svg = await generateSvgFromLatex(
      '\\includegraphics[height=1em]{https://attacker.example/pixel.png}',
      OPTIONS,
    );
    expect(svg).not.toContain('<img');
    expect(svg).not.toMatch(/src\s*=\s*["']?https:\/\/attacker\.example/);
  });

  it.each([
    ['\\htmlId', '\\htmlId{injected}{x}', 'id="injected"'],
    ['\\htmlClass', '\\htmlClass{injected}{x}', 'class="enclosing injected'],
    ['\\htmlStyle', '\\htmlStyle{position:fixed;inset:0}{x}', 'style="position:fixed'],
    ['\\htmlData', '\\htmlData{foo=bar}{x}', 'data-foo'],
  ])('%s does not inject HTML attributes', async (_command, latex, forbidden) => {
    const svg = await generateSvgFromLatex(latex, OPTIONS);
    expect(svg).not.toContain(forbidden);
  });

  it('caps user-specified sizes (\\rule) to a finite maximum', async () => {
    const svg = await generateSvgFromLatex('\\rule{100000em}{1em}', OPTIONS);
    expect(svg).not.toContain('border-right-width:100000em');
    expect(svg).toMatch(/border-right-width:\d+(\.\d+)?em/);
  });

  it('still renders ordinary math', async () => {
    const svg = await generateSvgFromLatex('\\frac{a}{b}', OPTIONS);
    expect(svg).toContain('class="katex');
    expect(svg).toContain('mfrac');
  });
});

// ---------------------------------------------------------------------------
// Rich SVG sizing from KaTeX's layout metrics (workers-19)
// ---------------------------------------------------------------------------

function svgSize(svg: string): { width: number; height: number } {
  const root = svg.match(/<svg\b[^>]*>/)?.[0] ?? '';
  return {
    width: Number(root.match(/\swidth="([\d.]+)"/)?.[1]),
    height: Number(root.match(/\sheight="([\d.]+)"/)?.[1]),
  };
}

/** Total height in em of KaTeX's struts: max ascent plus max depth over the bases. */
function strutHeightEm(svg: string): number {
  let ascent = 0;
  let depth = 0;
  for (const [, h, d] of svg.matchAll(
    /class="katex-strut" style="height:([\d.]+)em;(?:vertical-align:-([\d.]+)em;)?"/g,
  )) {
    const strutDepth = Number(d ?? 0);
    ascent = Math.max(ascent, Number(h) - strutDepth);
    depth = Math.max(depth, strutDepth);
  }
  return ascent + depth;
}

describe('generateSvgFromLatex: sizing', () => {
  it.each([
    [
      'a five-row aligned environment',
      String.raw`\begin{aligned}a&=1\\b&=2\\c&=3\\d&=4\\e&=5\end{aligned}`,
    ],
    ['a 4x2 matrix', String.raw`\begin{pmatrix}1&2\\3&4\\5&6\\7&8\end{pmatrix}`],
    ['nested fractions', String.raw`\cfrac{1}{1+\cfrac{1}{1+\cfrac{1}{1+x}}}`],
  ])('is tall enough for %s', async (_name, latex) => {
    const svg = await generateSvgFromLatex(latex, OPTIONS);
    const strut = strutHeightEm(svg);
    expect(strut).toBeGreaterThan(4.5);
    expect(svgSize(svg).height).toBeGreaterThanOrEqual(Math.ceil(strut * OPTIONS.fontSize));
  });

  it('does not size by source length: a long source with a narrow result stays narrow', async () => {
    const narrow = await generateSvgFromLatex(String.raw`\frac{\alpha}{\beta}`, OPTIONS);
    const wide = await generateSvgFromLatex('a+b+c+d+e+f+g+h+i+j', OPTIONS);
    // \frac{\alpha}{\beta} is one glyph wide; its 20 source characters must not widen it.
    expect(svgSize(narrow).width).toBeLessThan(60);
    expect(svgSize(wide).width).toBeGreaterThan(3 * svgSize(narrow).width);
  });

  it('scales the formula area (outside the fixed 8 px padding) with the font size', async () => {
    const padding = 2 * 8;
    const small = svgSize(await generateSvgFromLatex('x^2+y^2', OPTIONS));
    const large = svgSize(await generateSvgFromLatex('x^2+y^2', { ...OPTIONS, fontSize: 48 }));
    // Tripling the font size triples the em-based area, up to the two Math.ceil roundings.
    expect(large.width - padding).toBeGreaterThanOrEqual(3 * (small.width - padding) - 3);
    expect(large.width - padding).toBeLessThanOrEqual(3 * (small.width - padding));
    expect(large.height - padding).toBeGreaterThanOrEqual(3 * (small.height - padding) - 3);
    expect(large.height - padding).toBeLessThanOrEqual(3 * (small.height - padding));
  });

  it('lets content that outgrows the estimate overflow instead of clipping it', async () => {
    const svg = await generateSvgFromLatex('x', OPTIONS);
    expect(svg.match(/<svg\b[^>]*>/)?.[0]).toContain('overflow="visible"');
    expect(svg.match(/<foreignObject\b[^>]*>/)?.[0]).toContain('overflow="visible"');
  });

  it('adds no atom-class spacing on top of KaTeX kerns and keeps inline formulas on one line', async () => {
    const svg = await generateSvgFromLatex(String.raw`\binom{n}{k}=\frac{n!}{k!(n-k)!}`, {
      ...OPTIONS,
      inline: true,
    });
    const style = svg.match(/<style\b[^>]*>([\s\S]*?)<\/style>/)?.[1] ?? '';
    expect(style).toContain('.katex-html{display:inline-block;white-space:nowrap}');
    expect(style).not.toMatch(/\.(mbin|mrel|mord|mpunct|minner)\{/);
  });

  it('exportToSvg reports the rendered SVG size as dimensions', async () => {
    const put = vi.fn(async (key: string, value: Uint8Array) => ({ key, size: value.byteLength }));
    const bucket = { put } as unknown as R2Bucket;
    const latex = String.raw`\sum_{k=1}^{n} k^2 = \frac{n(n+1)(2n+1)}{6}`;

    const result = await exportToSvg({ latex }, bucket, 1_000_000, false, undefined);
    const uploaded = new TextDecoder().decode(put.mock.calls[0]?.[1]);

    expect(result.dimensions).toEqual(svgSize(uploaded));
    expect(svgSize(uploaded).height).toBeGreaterThanOrEqual(
      Math.ceil(strutHeightEm(uploaded) * 16),
    );
  });
});

// ---------------------------------------------------------------------------
// Rasterisable SVG for the PNG/PDF pipeline (workers-21)
// ---------------------------------------------------------------------------

describe('generateRasterSvgFromLatex', () => {
  it('emits a pure SVG with a <text> element and no foreignObject', async () => {
    const svg = await generateRasterSvgFromLatex(String.raw`\alpha + \beta \leq \pi`, OPTIONS);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(svg).not.toContain('foreignObject');
    expect(svg).toContain('>α + β ≤ π</text>');
  });

  it('escapes markup in the source so it cannot inject elements', async () => {
    const svg = await generateRasterSvgFromLatex('</text><script>alert(1)</script>', OPTIONS);
    expect(svg).not.toContain('<script');
    expect(svg).toContain('&lt;script&gt;');
  });

  it('paints the background only when it is not transparent', async () => {
    expect(await generateRasterSvgFromLatex('x', OPTIONS)).not.toContain('<rect');
    expect(
      await generateRasterSvgFromLatex('x', { ...OPTIONS, backgroundColor: '#FFFFFF' }),
    ).toContain('<rect width="100%" height="100%" fill="#FFFFFF"/>');
  });
});

describe('generateSvgFromLatex: accessible name', () => {
  it('names the image with a spoken reading and keeps the LaTeX source in <desc>', async () => {
    const svg = await generateSvgFromLatex(String.raw`\frac{a}{b}`, OPTIONS);
    expect(svg).toContain('<title>the fraction a over b end fraction</title>');
    expect(svg).toContain(String.raw`<desc>\frac{a}{b}</desc>`);
    expect(svg).toContain('role="img"');
    expect(svg).toContain('xml:lang="en"');
  });

  it('falls back to the LaTeX source when the language has no reading', async () => {
    const svg = await generateSvgFromLatex('x^2', { ...OPTIONS, lang: 'de' });
    expect(svg).toContain('<title>x^2</title>');
    expect(svg).toContain('xml:lang="de"');
  });
});
