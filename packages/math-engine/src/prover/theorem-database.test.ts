/**
 * Tests for the theorem database: cycle detection (me-rest-23), checked JSON import
 * (me-rest-23), compilable LaTeX export (me-rest-24) and the standard theorems (me-rest-25).
 */

import { describe, expect, it } from 'vitest';
import {
  and,
  atom,
  constant,
  escapeLatexText,
  exists,
  forall,
  formulaToLatex,
  iff,
  implies,
  not,
  or,
  parse,
  variable,
} from './logic-core';
import { NDProofBuilder, ndProofToLatex } from './natural-deduction';
import { resolutionProof } from './proof-search';
import {
  createTheorem,
  loadStandardTheorems,
  type Theorem,
  TheoremDatabase,
} from './theorem-database';

const P = atom('P');
const Q = atom('Q');

function provenTheorem(
  id: string,
  source: string,
  options: { name?: string; category?: string; tags?: string[]; dependencies?: string[] } = {},
): Theorem {
  const statement = parse(source);
  const proof = resolutionProof([], statement);
  if (!proof) throw new Error(`no proof for ${source}`);
  return createTheorem(
    id,
    options.name ?? id,
    options.category ?? 'propositional',
    statement,
    proof,
    {
      tags: options.tags ?? [],
      dependencies: options.dependencies ?? [],
    },
  );
}

describe('dependency cycles (me-rest-23)', () => {
  it('validate reports a two-theorem cycle', () => {
    const db = new TheoremDatabase();
    db.add(provenTheorem('a', 'P | ~P', { dependencies: ['b'] }));
    db.add(provenTheorem('b', '~~P -> P', { dependencies: ['a'] }));

    const result = db.validate();

    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Circular dependency detected for theorem a');
    expect(result.errors).toContain('Circular dependency detected for theorem b');
  });

  it('validate reports only the theorems on the cycle, not those that merely reach it', () => {
    const db = new TheoremDatabase();
    db.add(provenTheorem('a', 'P | ~P', { dependencies: ['b'] }));
    db.add(provenTheorem('b', '~~P -> P', { dependencies: ['a'] }));
    db.add(provenTheorem('c', 'P -> (Q -> P)', { dependencies: ['a'] }));

    const cyclic = db.validate().errors.filter((e) => e.startsWith('Circular'));

    expect(cyclic).toEqual([
      'Circular dependency detected for theorem a',
      'Circular dependency detected for theorem b',
    ]);
  });

  it('add rejects a theorem that depends on itself', () => {
    const db = new TheoremDatabase();
    expect(() => db.add(provenTheorem('a', 'P | ~P', { dependencies: ['a'] }))).toThrow(
      /depends on itself/,
    );
  });

  it('an acyclic chain validates', () => {
    const db = new TheoremDatabase();
    db.add(provenTheorem('a', 'P | ~P'));
    db.add(provenTheorem('b', '~~P -> P', { dependencies: ['a'] }));
    db.add(provenTheorem('c', 'P -> (Q -> P)', { dependencies: ['a', 'b'] }));

    expect(db.validate()).toEqual({ valid: true, errors: [] });
  });
});

describe('fromJSON (me-rest-23)', () => {
  it('round-trips toJSON', () => {
    const source = loadStandardTheorems();
    const copy = new TheoremDatabase();

    copy.fromJSON(source.toJSON());

    expect(copy.getAll().map((t) => t.id)).toEqual(source.getAll().map((t) => t.id));
    expect(copy.get('excluded-middle')?.timestamp).toBeInstanceOf(Date);
    expect(copy.findByTag('de-morgan')).toHaveLength(2);
    expect(copy.validate()).toEqual({ valid: true, errors: [] });
  });

  it('re-verifies proofs: a forged proof is rejected and nothing is imported', () => {
    const good = provenTheorem('good', 'P | ~P', { tags: ['t'] });
    const forged = {
      ...provenTheorem('forged', 'P | ~P'),
      proof: {
        premises: [],
        goal: P,
        steps: [{ formula: P, premises: [], justification: 'trust me' }],
        valid: true,
        strategy: 'forward' as const,
      },
    };
    const json = JSON.stringify([good, forged]);
    const db = new TheoremDatabase();

    expect(() => db.fromJSON(json)).toThrow(/Invalid proof/);
    expect(db.getAll()).toEqual([]);
    expect(db.findByTag('t')).toEqual([]);
    expect(db.findByCategory('propositional')).toEqual([]);
  });

  it('rejects a theorem whose statement differs from its proof goal', () => {
    const proof = resolutionProof([], parse('P | ~P'));
    const forged = createTheorem('f', 'f', 'c', parse('P'), proof!);
    const db = new TheoremDatabase();

    expect(() => db.fromJSON(JSON.stringify([forged]))).toThrow(/does not match the proof goal/);
    expect(db.getAll()).toEqual([]);
  });

  it('rejects a theorem whose proof relies on premises', () => {
    const proof = resolutionProof([parse('P')], parse('P'));
    const theorem = createTheorem('p', 'p', 'c', parse('P'), proof!);

    expect(() => new TheoremDatabase().add(theorem)).toThrow(/relies on premises/);
  });

  it('rejects a duplicate id and leaves the existing entries and indices intact', () => {
    const db = new TheoremDatabase();
    db.add(provenTheorem('a', 'P | ~P', { tags: ['old'] }));
    const json = JSON.stringify([
      provenTheorem('b', '~~P -> P', { tags: ['new'] }),
      provenTheorem('a', 'P | ~P', { tags: ['dup'] }),
    ]);

    expect(() => db.fromJSON(json)).toThrow(/already exists/);
    expect(db.getAll().map((t) => t.id)).toEqual(['a']);
    expect(db.findByTag('old').map((t) => t.id)).toEqual(['a']);
    expect(db.findByTag('new')).toEqual([]);
    expect(db.findByTag('dup')).toEqual([]);
  });

  it.each([
    ['not an array', '{"id":"a"}'],
    ['an entry that is not an object', '[1]'],
    [
      'a missing statement',
      JSON.stringify([{ id: 'a', name: 'a', category: 'c', tags: [], dependencies: [] }]),
    ],
    [
      'an unknown formula type',
      JSON.stringify([
        {
          ...provenTheorem('a', 'P | ~P'),
          statement: { type: 'bogus' },
          timestamp: new Date().toISOString(),
        },
      ]),
    ],
    [
      'an unparsable timestamp',
      JSON.stringify([{ ...provenTheorem('a', 'P | ~P'), timestamp: 'not a date' }]),
    ],
  ])('rejects %s', (_label, json) => {
    const db = new TheoremDatabase();
    expect(() => db.fromJSON(json)).toThrow(/Invalid theorem database JSON/);
    expect(db.getAll()).toEqual([]);
  });
});

describe('LaTeX export compiles under pdflatex (me-rest-24)', () => {
  /** Every character is ASCII: the preamble loads no Unicode support. */
  const ascii = (text: string) => [...text].every((c) => c.codePointAt(0)! < 128);

  it('formulaToLatex uses math-mode macros for every connective and quantifier', () => {
    const f = forall(
      'x',
      implies(
        and(atom('Rain'), not(atom('Wet', variable('x')))),
        iff(or(P, Q), exists('y', atom('R', variable('y'), constant('c_1')))),
      ),
    );

    const latex = formulaToLatex(f);

    expect(latex).toBe(
      '\\forall x\\, \\mathit{Rain} \\land \\lnot \\mathit{Wet}(x) \\to (P \\lor Q \\leftrightarrow (\\exists y\\, R(y, \\mathit{c\\_1})))',
    );
    expect(ascii(latex)).toBe(true);
  });

  it('formulaToLatex keeps the grouping of the plain printer', () => {
    expect(formulaToLatex(parse('(P -> Q) -> R'))).toBe('(P \\to Q) \\to R');
    expect(formulaToLatex(parse('P -> Q -> R'))).toBe('P \\to Q \\to R');
  });

  it('escapeLatexText makes the special characters literal', () => {
    expect(escapeLatexText('50% of a_b & {c} #1 $x ~y ^z \\')).toBe(
      '50\\% of a\\_b \\& \\{c\\} \\#1 \\$x \\textasciitilde{}y \\textasciicircum{}z \\textbackslash{}',
    );
    expect(escapeLatexText('P ∧ Q → R')).toBe('P $\\land$ Q $\\to$ R');
  });

  it('toLatex puts the proof steps in an enumerate list and escapes the name', () => {
    const db = new TheoremDatabase();
    db.add(provenTheorem('em', 'P | ~P', { name: 'Excluded middle [50%] & more' }));

    const latex = db.toLatex('em');

    expect(latex).toContain('\\begin{theorem}[{Excluded middle [50\\%] \\& more}]');
    expect(latex).toContain('$P \\lor \\lnot P$');
    expect(latex).toContain('\\begin{proof}\n\\begin{enumerate}\n\\item ');
    expect(latex).toContain('\\end{enumerate}\n\\end{proof}');
    expect(ascii(latex)).toBe(true);
    // Every \item sits between \begin{enumerate} and \end{enumerate}
    const items = latex.indexOf('\\item');
    expect(items).toBeGreaterThan(latex.indexOf('\\begin{enumerate}'));
    expect(items).toBeLessThan(latex.indexOf('\\end{enumerate}'));
    expect(latex).not.toContain('\\have');
    expect(latex).not.toContain('ndproof');
  });

  it('toLatex omits the list for a proof without steps', () => {
    const db = new TheoremDatabase();
    const proof = { premises: [], goal: P, steps: [], valid: true, strategy: 'forward' as const };
    // A stepless proof cannot pass verification, so empty the steps of a stored theorem.
    db.add(provenTheorem('em', 'P | ~P'));
    const theorem = db.get('em')!;
    theorem.proof = { ...proof, goal: theorem.proof.goal };

    expect(db.toLatex('em')).toContain('\\begin{proof}\n\\end{proof}');
  });

  it('exportAllToLatex escapes category names and stays ASCII', () => {
    const db = new TheoremDatabase();
    db.add(provenTheorem('em', 'P | ~P', { category: 'logic & sets_1' }));

    const latex = db.exportAllToLatex();

    expect(latex).toContain('\\section{logic \\& sets\\_1}');
    expect(ascii(latex)).toBe(true);
    expect(latex.endsWith('\\end{document}')).toBe(true);
  });

  it('ndProofToLatex is a plain tabular with escaped justifications and no custom macros', () => {
    const builder = new NDProofBuilder(implies(P, P));
    builder.assume(P);
    builder.reiterate(1);
    builder.impliesIntro(1, 2);

    const latex = ndProofToLatex(builder.getProof());

    expect(latex.startsWith('\\begin{tabular}')).toBe(true);
    expect(latex.endsWith('\\end{tabular}')).toBe(true);
    expect(latex).toContain('\\hspace*{1.5em}$P$');
    expect(latex).toContain('$P \\to P$');
    expect(latex).not.toContain('\\have');
    expect(latex).not.toContain('ndproof');
    expect(ascii(latex)).toBe(true);
  });
});

describe('standard theorems (me-rest-25)', () => {
  it('loadStandardTheorems fills a database with verified classical laws', () => {
    const db = loadStandardTheorems();

    expect(db.getAll().map((t) => t.id)).toEqual([
      'excluded-middle',
      'non-contradiction',
      'double-negation',
      'de-morgan-and',
      'de-morgan-or',
      'contraposition',
      'weakening',
      'hypothetical-syllogism',
    ]);
    expect(db.validate()).toEqual({ valid: true, errors: [] });
  });

  it('is idempotent and independent between databases', () => {
    const first = loadStandardTheorems();
    loadStandardTheorems(first);
    const second = new TheoremDatabase();

    expect(first.getAll()).toHaveLength(8);
    expect(second.getAll()).toEqual([]);
  });
});
