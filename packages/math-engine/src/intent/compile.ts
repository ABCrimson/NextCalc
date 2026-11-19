/**
 * compileFunction1D (spec 3.9, the file table): a one-variable expression as a closure for the plot, through the
 * engine's own `evaluate`. The Graph view compiles with it on the main thread and passes the same closure to
 * `verifyGraphSamples` as the claim (spec 3.9.3).
 */
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';

/**
 * Parses `text` once and returns `x => evaluate(text with variable = x)` in `opts.angleMode`.
 * A point where `evaluate` fails (a division by zero, an undefined symbol, a domain error it reports) or yields a
 * non-number gives NaN, where the plot engine breaks the curve; the closure never throws. Construction throws an
 * `Error` whose `cause` is the parser's `ParseError` when `text` does not parse.
 */
export function compileFunction1D(
  text: string,
  variable: string,
  opts: { readonly angleMode: 'rad' | 'deg' },
): (x: number) => number {
  let ast: ReturnType<typeof parse>;
  try {
    ast = parse(text);
  } catch (error) {
    throw new Error(`compileFunction1D: cannot parse ${JSON.stringify(text)}`, { cause: error });
  }
  // One bindings record, mutated per call (the compileRelationField pattern, parser/relation.ts:38).
  const variables: Record<string, number> = { [variable]: 0 };
  const context = { variables, angleMode: opts.angleMode } as const;
  return (x: number): number => {
    variables[variable] = x;
    const result = evaluate(ast, context);
    return result.success && typeof result.value === 'number' ? result.value : Number.NaN;
  };
}
