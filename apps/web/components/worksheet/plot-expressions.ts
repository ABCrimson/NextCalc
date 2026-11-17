import {
  type EvaluationContext,
  type ExpressionNode,
  evaluate,
  parse,
} from '@nextcalc/math-engine';

/**
 * Splits a plot cell's expression list on top-level commas only, so
 * `max(x, 0), sin(x)` yields two expressions and commas inside parentheses,
 * brackets or braces stay part of their function call.
 */
export function splitTopLevelExpressions(source: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of source) {
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** Keeps the bindings that can enter a numeric plot (numbers and bigints). */
export function numericBindings(
  scope: Readonly<Record<string, number | bigint | string>>,
): Record<string, number | bigint> {
  const out: Record<string, number | bigint> = {};
  for (const [name, value] of Object.entries(scope)) {
    if (typeof value === 'number' || typeof value === 'bigint') out[name] = value;
  }
  return out;
}

/**
 * Parses `source` once and returns f(x) that evaluates the AST with the
 * worksheet bindings in scope. A source that does not parse yields NaN
 * everywhere; `x` always wins over a worksheet variable of the same name.
 */
export function compilePlotFunction(
  source: string,
  bindings: Readonly<Record<string, number | bigint>> = {},
): (x: number) => number {
  let ast: ExpressionNode;
  try {
    ast = parse(source);
  } catch {
    return () => Number.NaN;
  }
  const variables: NonNullable<EvaluationContext['variables']> = { ...bindings, x: 0 };
  return (x) => {
    variables['x'] = x;
    const result = evaluate(ast, { variables });
    return result.success ? Number(result.value) : Number.NaN;
  };
}
