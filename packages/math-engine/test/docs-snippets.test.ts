/**
 * Doc-test: every ```typescript block in the package README and the reference
 * math-engine page is executed against the source, so an example can not drift
 * from the real signatures.
 *
 * Each block's `import { ... } from '<spec>'` lines are rewritten into
 * destructurings of the matching source module (every imported name must exist),
 * the remaining code runs as an async function body, and its top-level `const`
 * bindings are returned so the tests below can assert the values the prose claims.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const SOURCES: Readonly<Record<string, () => Promise<Record<string, unknown>>>> = {
  '@nextcalc/math-engine': () => import('../src/index'),
  '@nextcalc/math-engine/algorithms': () => import('../src/algorithms/index'),
  '@nextcalc/math-engine/fourier': () => import('../src/fourier/index'),
  '@nextcalc/math-engine/graph-theory': () => import('../src/graph-theory/index'),
};

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (
  ...args: string[]
) => (modules: Record<string, Record<string, unknown>>) => Promise<Record<string, unknown>>;

interface Snippet {
  readonly doc: string;
  readonly heading: string;
  readonly code: string;
}

function readDoc(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8').replace(
    /\r\n/g,
    '\n',
  );
}

function extractSnippets(doc: string, markdown: string): Snippet[] {
  const snippets: Snippet[] = [];
  let heading = '';
  let inBlock = false;
  let lang = '';
  let lines: string[] = [];
  for (const line of markdown.split('\n')) {
    const fence = /^```(\w*)/.exec(line);
    if (fence && !inBlock) {
      inBlock = true;
      lang = fence[1] ?? '';
      lines = [];
    } else if (line.startsWith('```') && inBlock) {
      inBlock = false;
      if (lang === 'typescript') snippets.push({ doc, heading, code: lines.join('\n') });
    } else if (inBlock) {
      lines.push(line);
    } else if (/^#{2,4} /.test(line)) {
      heading = line.replace(/^#+ /, '');
    }
  }
  return snippets;
}

const IMPORT_RE = /import \{([^}]+)\} from '([^']+)';/g;

/** Top-level `const` bindings the documented blocks expose to the assertions. */
type Bindings = Partial<
  Record<'result' | 'atTwo' | 'atOne' | 'series' | 'shortest' | 'mst' | 'ranks', unknown>
>;

async function run(snippet: Snippet): Promise<Bindings> {
  const modules: Record<string, Record<string, unknown>> = {};
  let body = snippet.code.replace(IMPORT_RE, (_match, names: string, spec: string) => {
    return `const {${names}} = __modules[${JSON.stringify(spec)}];`;
  });
  for (const [, , spec] of snippet.code.matchAll(IMPORT_RE)) {
    const load = SOURCES[spec as string];
    if (!load) throw new Error(`${snippet.heading}: no source mapped for '${spec}'`);
    modules[spec as string] = await load();
  }
  for (const [, names, spec] of snippet.code.matchAll(IMPORT_RE)) {
    for (const raw of (names as string).split(',')) {
      const name = raw.trim();
      if (name) {
        expect(
          modules[spec as string]?.[name],
          `${snippet.heading}: '${spec}' exports ${name}`,
        ).toBeDefined();
      }
    }
  }
  const consts = [...body.matchAll(/^const (\w+) =/gm)].map((m) => m[1]);
  body += `\nreturn { ${consts.join(', ')} };`;
  return new AsyncFunction('__modules', body)(modules);
}

const snippets = [
  ...extractSnippets('README', readDoc('../README.md')),
  ...extractSnippets('reference', readDoc('../../../docs/reference/math-engine.md')),
];

function find(doc: string, heading: string): Snippet {
  const found = snippets.find((s) => s.doc === doc && s.heading === heading);
  if (!found) throw new Error(`no snippet under '${heading}' in ${doc}`);
  return found;
}

// The first import of the package barrel transforms the whole source tree. Under a
// parallel monorepo test run that takes longer than the 5 s test timeout, so the
// sources load once here, under the hook's own timeout, and every test below
// measures only its snippet.
beforeAll(async () => {
  await Promise.all(Object.values(SOURCES).map((load) => load()));
}, 60_000);

describe('documentation snippets execute', () => {
  it('finds the documented blocks', () => {
    expect(snippets.filter((s) => s.doc === 'README').length).toBeGreaterThanOrEqual(2);
    expect(snippets.filter((s) => s.doc === 'reference').length).toBeGreaterThanOrEqual(7);
  });

  it.each(snippets.map((s) => [`${s.doc}: ${s.heading}`, s] as const))(
    '%s',
    async (_name, snippet) => {
      await expect(run(snippet)).resolves.toBeDefined();
    },
  );
});

describe('documented results are true', () => {
  it('evaluate returns an EvaluationResult with the bound variable', async () => {
    for (const [doc, heading] of [
      ['reference', 'Expression Parsing'],
      ['README', 'Usage Examples'],
    ] as const) {
      const out = await run(find(doc, heading));
      expect(out.result).toMatchObject({ success: true });
      expect((out.result as { value: number }).value).toBeCloseTo(5, 12);
    }
  });

  it('derivative of x^3 + 2x^2 + x is 3x^2 + 4x + 1 (21 at x = 2)', async () => {
    const out = await run(find('reference', 'Symbolic Differentiation'));
    expect(out.atTwo).toEqual({ success: true, value: 21 });
  });

  it('antiderivative of x ln x is x^2/2 ln x - x^2/4 (-1/4 at x = 1)', async () => {
    const out = await run(find('reference', 'Symbolic Integration'));
    const { value } = out.atOne as { value: number };
    expect(value).toBeCloseTo(-0.25, 12);
  });

  it('sin(x) series through degree 5 evaluates to 1 - 1/6 + 1/120 at x = 1', async () => {
    const out = await run(find('reference', 'Taylor Series'));
    const series = out.series as { terms: readonly unknown[] };
    expect(series.terms).toHaveLength(3);
    const { value } = out.atOne as { value: number };
    expect(value).toBeCloseTo(1 - 1 / 6 + 1 / 120, 12);
    // Reference: the true sin(1) differs by less than the next term, 1/5040.
    expect(Math.abs(Math.sin(1) - value)).toBeLessThan(1 / 5040);
  });

  it('graph example: shortest path 0-2-1, MST weight 3, PageRank sums to 1', async () => {
    const out = await run(find('reference', 'Graph Algorithms'));
    expect(out.shortest).toMatchObject({ path: [0, 2, 1], distance: 3 });
    expect(out.mst).toMatchObject({ totalWeight: 3, isConnected: true });
    const { ranks, converged } = out.ranks as { ranks: readonly number[]; converged: boolean };
    expect(converged).toBe(true);
    expect(ranks.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });
});
