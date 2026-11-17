/**
 * Markdown Renderer with LaTeX Support
 *
 * Renders parsed markdown to HTML. All document text is HTML-escaped, so untrusted
 * markdown cannot inject markup:
 * - Math becomes `\(...\)` / `\[...\]` delimiters for client-side KaTeX auto-render
 * - Fenced code blocks carry a `language-*` class for a client-side highlighter
 * - Links and images keep only http(s), mailto and relative URLs
 * - Optional table of contents
 */

import {
  assignSectionIds,
  type MarkdownSection,
  type MathBlock,
  type ParsedMarkdown,
} from './parser';

/**
 * Render options
 */
export interface RenderOptions {
  /** Include table of contents */
  includeTOC?: boolean;
  /** Maximum TOC depth */
  maxTOCDepth?: number;
  /** Heading of the table of contents (pass a localized string; default English) */
  tocTitle?: string;
  /** Custom CSS classes */
  classes?: {
    container?: string;
    heading?: string;
    paragraph?: string;
    code?: string;
    math?: string;
  };
}

/**
 * Render markdown to HTML
 */
export function renderMarkdown(doc: ParsedMarkdown, options: RenderOptions = {}): string {
  let html = '';
  const ids = assignSectionIds(doc.sections);

  // Add container
  html += `<div class="${escapeHtml(options.classes?.container || 'markdown-content')}">\n`;

  // Add title
  if (doc.title) {
    html += `<h1>${escapeHtml(doc.title)}</h1>\n`;
  }

  // Add metadata
  if (Object.keys(doc.metadata).length > 0) {
    html += renderMetadata(doc.metadata);
  }

  // Add table of contents
  if (options.includeTOC) {
    html += renderTOC(doc.sections, ids, options.maxTOCDepth, options.tocTitle);
  }

  // Render sections
  for (const section of doc.sections) {
    html += renderSection(section, doc.mathBlocks, options, ids);
  }

  html += '</div>\n';

  return html;
}

/**
 * Render metadata block
 */
function renderMetadata(metadata: Record<string, unknown>): string {
  let html = '<div class="metadata">\n';

  for (const [key, value] of Object.entries(metadata)) {
    if (key === 'title') continue; // Already rendered as h1

    html += `<div class="meta-item">`;
    html += `<span class="meta-key">${escapeHtml(key)}:</span> `;
    html += `<span class="meta-value">${escapeHtml(String(value))}</span>`;
    html += `</div>\n`;
  }

  html += '</div>\n';
  return html;
}

/**
 * Render table of contents
 */
function renderTOC(
  sections: MarkdownSection[],
  ids: Map<MarkdownSection, string>,
  maxDepth = 3,
  title = 'Table of Contents',
): string {
  let html = '<nav class="table-of-contents">\n';
  html += `<h2>${escapeHtml(title)}</h2>\n`;
  html += '<ul>\n';

  function renderTOCList(sections: MarkdownSection[], currentDepth = 1): string {
    let html = '';

    for (const section of sections) {
      if (currentDepth > maxDepth) break;

      const id = ids.get(section) ?? '';
      html += `<li><a href="#${id}">${escapeHtml(section.heading)}</a>`;

      if (section.subsections.length > 0 && currentDepth < maxDepth) {
        html += '\n<ul>\n';
        html += renderTOCList(section.subsections, currentDepth + 1);
        html += '</ul>\n';
      }

      html += '</li>\n';
    }

    return html;
  }

  html += renderTOCList(sections);
  html += '</ul>\n</nav>\n';

  return html;
}

/**
 * Render a section
 */
function renderSection(
  section: MarkdownSection,
  mathBlocks: MathBlock[],
  options: RenderOptions,
  ids: Map<MarkdownSection, string>,
): string {
  const id = ids.get(section) ?? '';
  let html = '';

  html += `<section id="${id}">\n`;
  html += `<h${section.level} class="${escapeHtml(options.classes?.heading || '')}">${escapeHtml(section.heading)}</h${section.level}>\n`;

  // Render content
  html += renderContent(section.content, mathBlocks, options);

  // Render subsections
  for (const subsection of section.subsections) {
    html += renderSection(subsection, mathBlocks, options, ids);
  }

  html += '</section>\n';

  return html;
}

/**
 * Render content with inline markdown
 */
function renderContent(content: string, _mathBlocks: MathBlock[], options: RenderOptions): string {
  let html = '';

  // Split into paragraphs
  const paragraphs = content.split(/\n\n+/);

  for (const para of paragraphs) {
    if (!para.trim()) continue;

    // Check if it's a code block
    if (para.startsWith('```')) {
      html += renderCodeBlock(para, options);
      continue;
    }

    // Check if it's a list
    if (para.match(/^[-*+]\s/m)) {
      html += renderList(para);
      continue;
    }

    // Regular paragraph
    html += `<p class="${escapeHtml(options.classes?.paragraph || '')}">${renderInline(para)}</p>\n`;
  }

  return html;
}

/** Private-use character that delimits placeholder indices in `renderInline` */
const PLACEHOLDER = '\uE000';

/**
 * Render inline markdown (code spans, math, images, links, bold, italic).
 *
 * Code spans, display math, inline math, images and links are cut out first and
 * replaced by placeholders, each rendered with escaped contents; the remaining text
 * is escaped, then bold and italic apply to it, then the placeholders are restored
 * recursively, so a code span, math or image inside a link label renders too.
 * Image alt text uses the source text of any markup it holds, and a URL that holds
 * a placeholder is dropped. So emphasis never reaches inside code or math, and no
 * input text is emitted unescaped.
 */
function renderInline(input: string): string {
  const fragments: string[] = [];
  const sources: string[] = [];
  const hold = (html: string, source: string): string => {
    sources.push(source);
    return `${PLACEHOLDER}${fragments.push(html) - 1}${PLACEHOLDER}`;
  };
  const TOKEN = /\uE000(\d+)\uE000/g;
  const restore = (s: string): string =>
    s.replace(TOKEN, (_, i: string) => restore(fragments[Number(i)] ?? ''));
  const plain = (s: string): string =>
    s.replace(TOKEN, (_, i: string) => plain(sources[Number(i)] ?? ''));

  // The placeholder delimiter is removed from the input first, so input cannot forge one
  let text = input.replaceAll(PLACEHOLDER, '');

  text = text.replace(/`([^`]+)`/g, (match: string, code: string) =>
    hold(`<code>${escapeHtml(code)}</code>`, match),
  );
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (match: string, math: string) =>
    hold(`<div class="math display">\\[${escapeHtml(math)}\\]</div>`, match),
  );
  text = text.replace(/\$([^$]+)\$/g, (match: string, math: string) =>
    hold(`<span class="math inline">\\(${escapeHtml(math)}\\)</span>`, match),
  );
  text = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (match: string, alt: string, url: string) => {
    const src = url.includes(PLACEHOLDER) ? null : safeUrl(url);
    const altText = plain(alt);
    return hold(
      src === null
        ? escapeHtml(alt)
        : `<img src="${escapeHtml(src)}" alt="${escapeHtml(altText)}" />`,
      match,
    );
  });
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match: string, label: string, url: string) => {
    const href = url.includes(PLACEHOLDER) ? null : safeUrl(url);
    return hold(
      href === null ? escapeHtml(label) : `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`,
      match,
    );
  });

  text = escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');

  return restore(text);
}

/**
 * The URL if it is safe to emit: http(s), mailto or relative. Returns null for any
 * other scheme (javascript:, data:, vbscript:, ...) and for URLs containing
 * whitespace or control characters, which browsers strip before reading the scheme.
 */
function safeUrl(raw: string): string | null {
  const url = raw.trim();
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
  if (url === '' || /[\s\u0000-\u001f\u007f]/.test(url)) {
    return null;
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase();
  if (scheme === undefined) {
    return url;
  }
  return scheme === 'http' || scheme === 'https' || scheme === 'mailto' ? url : null;
}

/**
 * Render code block
 */
function renderCodeBlock(block: string, options: RenderOptions): string {
  const match = block.match(/```(\w+)?\n([\s\S]*?)```/);
  if (!match) return '';

  const language = match[1] || 'text';
  const code = match[2];

  let html = `<pre class="${escapeHtml(options.classes?.code || '')}"><code class="language-${language}">`;
  html += escapeHtml(code || '');
  html += '</code></pre>\n';

  return html;
}

/**
 * Render list
 */
function renderList(text: string): string {
  const lines = text.split('\n');
  let html = '<ul>\n';

  for (const line of lines) {
    const match = line.match(/^[-*+]\s+(.+)$/);
    if (match?.[1]) {
      html += `<li>${renderInline(match[1])}</li>\n`;
    }
  }

  html += '</ul>\n';
  return html;
}

/**
 * Escape HTML special characters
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
