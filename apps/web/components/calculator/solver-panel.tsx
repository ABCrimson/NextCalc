'use client';

import type { ExpressionNode } from '@nextcalc/math-engine/parser';
import type { Solution, SolveResult } from '@nextcalc/math-engine/solver';
import type { StepSolution } from '@nextcalc/math-engine/symbolic';
import type { claimKindLabel, Receipt, RootsClaim } from '@nextcalc/math-engine/verify';
import {
  AlertCircle,
  BookOpen,
  Brackets,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Infinity as InfinityIcon,
  Loader2,
  RotateCcw,
  Sigma,
  TrendingUp,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import {
  type MessageKeys,
  type Messages,
  type NestedKeyOf,
  useMessages,
  useTranslations,
} from 'next-intl';
import type { KeyboardEvent } from 'react';
import { useCallback, useId, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { CheckWorkPanel } from '@/components/math/check-work-panel';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MathRenderer } from '@/components/ui/math-renderer';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ReceiptView } from '@/components/witness/receipt';
import { VerdictSeal } from '@/components/witness/verdict-seal';
import { useHidePresenceKey } from '@/lib/hooks/use-hide-presence-key';
import { cn } from '@/lib/utils';
import { verdictLabel } from '@/lib/witness/messages';
import { useWitnessTranslator } from '@/lib/witness/use-witness-translator';

// ============================================================================
// BRANDED TYPES
// ============================================================================

/** Branded type for a validated math expression string */
type ValidExpression = string & { readonly __brand: unique symbol };

/** Branded type for a validated variable name */
type VariableName = string & { readonly __brand: unique symbol };

// ============================================================================
// DOMAIN TYPE DEFINITIONS
// ============================================================================

/**
 * Problem mode supported by the step-by-step solver.
 * Discriminated union used to drive tab selection and example lookup.
 */
type ProblemMode = 'equation' | 'simplify' | 'derivative' | 'integral' | 'limit';

/** Approach point of a limit (mirrors the engine's LimitPoint). */
type LimitApproachPoint = number | 'infinity' | '-infinity';

/** Approach direction of a limit (mirrors the engine's LimitDirection). */
type LimitDirectionOption = 'both' | 'left' | 'right';

/** next-intl translator for the `solver` namespace. */
type SolverTranslator = ReturnType<typeof useTranslations<'solver'>>;

/** A message key under the `solver` namespace. */
type SolverMessageKey = MessageKeys<Messages['solver'], NestedKeyOf<Messages['solver']>>;

/**
 * Whether `key` (built at runtime from an engine rule id or step category) names a
 * message in the loaded `solver` catalogue; narrows the key for the typed translator.
 */
function isSolverMessageKey(solverMessages: unknown, key: string): key is SolverMessageKey {
  let node = solverMessages;
  for (const segment of key.split('.')) {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, segment)) {
      return false;
    }
    node = Reflect.get(node, segment);
  }
  return typeof node === 'string';
}

/** Category badge classes (token fill, text and border; the word tells categories apart, WL-7) */
type StepCategoryStyle = {
  readonly bg: string;
  readonly text: string;
  readonly border: string;
  readonly label: string;
};

/**
 * A rendered solution step ready for display.
 * The `latex` field is what gets passed to MathRenderer.
 */
interface RenderedStep {
  readonly stepNumber: number;
  readonly description: string;
  readonly explanation: string;
  readonly operation: string;
  readonly category: string;
  readonly latex: string;
}

/** The wording class of an equation's claim (P15): complete, completeComplex, some, allReals, none. */
type ClaimKind = ReturnType<typeof claimKindLabel>;

/**
 * A complete rendered solution.
 */
interface RenderedSolution {
  readonly problem: string;
  readonly mode: ProblemMode;
  readonly steps: ReadonlyArray<RenderedStep>;
  readonly finalLatex: string;
  readonly timeMs: number;
  /** Raw parseable expression of the result — enables "Check my work" */
  readonly finalRaw?: string;
  /** The independent verifier's receipt for an equation's answer (Witness S1). */
  readonly receipt?: Receipt;
  /** How the equation's claim is worded (P15); absent for an empty incomplete set, which claims nothing. */
  readonly claimKind?: ClaimKind;
}

// ============================================================================
// CONSTANTS
// ============================================================================

/** Step category → visual style mapping */
const CATEGORY_STYLES: Readonly<Record<string, StepCategoryStyle>> = {
  Identification: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Identify',
  },
  Simplification: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Simplify',
  },
  Differentiation: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Differentiate',
  },
  Integration: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Integrate',
  },
  Rearrangement: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Rearrange',
  },
  Isolation: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Isolate',
  },
  Factorization: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Factor',
  },
  Formula: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Formula',
  },
  Substitution: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Substitute',
  },
  Expansion: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Expand',
  },
  Identity: {
    bg: 'bg-muted',
    text: 'text-muted-foreground',
    border: 'border-border',
    label: 'Identity',
  },
  FinalAnswer: {
    bg: 'bg-primary/10',
    text: 'text-primary',
    border: 'border-primary/30',
    label: 'Answer',
  },
  Evaluation: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Evaluate',
  },
  Limit: {
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    label: 'Limit',
  },
} satisfies Record<string, StepCategoryStyle>;

const DEFAULT_CATEGORY_STYLE: StepCategoryStyle = {
  bg: 'bg-muted',
  text: 'text-muted-foreground',
  border: 'border-border',
  label: 'Step',
};

/** One selectable example expression (limit examples also carry a point) */
interface ModeExample {
  readonly label: string;
  readonly input: string;
  readonly desc: string;
  readonly point?: string;
}

/** Example expressions per mode */
const MODE_EXAMPLES: Readonly<Record<ProblemMode, ReadonlyArray<ModeExample>>> = {
  equation: [
    { label: 'Linear', input: '2*x + 3 = 7', desc: 'Simple linear equation' },
    {
      label: 'Quadratic (factor)',
      input: 'x^2 + 5*x + 6 = 0',
      desc: 'x = -2 and x = -3 (factors nicely)',
    },
    {
      label: 'Quadratic (formula)',
      input: 'x^2 - 3*x + 1 = 0',
      desc: 'Irrational roots via quadratic formula',
    },
    { label: 'Complex roots', input: 'x^2 + 1 = 0', desc: 'Complex solutions ±i' },
    { label: 'Cubic', input: 'x^3 - 6*x^2 + 11*x - 6 = 0', desc: 'Three real roots' },
    { label: 'Trig', input: 'sin(x) - 0.5 = 0', desc: 'Trigonometric equation' },
    { label: 'Fraction', input: 'x/2 + 1 = 3', desc: 'x = 4' },
  ],
  simplify: [
    { label: 'Arithmetic', input: '2 + 3 * 4', desc: 'Order of operations' },
    { label: 'Powers', input: 'x^2 * x^3', desc: 'Product of powers' },
    { label: 'Expand', input: 'expand (x + 1)^2', desc: 'Binomial expansion' },
    { label: 'Trig', input: 'sin(0)', desc: 'Trig evaluation' },
    { label: 'Log', input: 'log(exp(1))', desc: 'Natural log of e' },
    { label: 'Constant', input: '3 + 0 * x', desc: 'Zero product rule' },
  ],
  derivative: [
    { label: 'Power', input: 'x^3', desc: 'd/dx = 3x²' },
    { label: 'Poly', input: 'x^3 - 4*x^2 + 2*x - 1', desc: 'Polynomial derivative' },
    { label: 'Trig', input: 'sin(x)', desc: 'd/dx sin(x) = cos(x)' },
    { label: 'Product', input: 'x * sin(x)', desc: 'Product rule' },
    { label: 'Exp', input: 'exp(x^2)', desc: 'Chain rule' },
    { label: 'Log', input: 'log(x)', desc: 'd/dx ln(x) = 1/x' },
  ],
  integral: [
    { label: 'Power', input: 'x^2', desc: '∫x² dx = x³/3' },
    { label: 'Poly', input: '2*x + 1', desc: 'Linear integral' },
    { label: 'Trig', input: 'cos(x)', desc: '∫cos(x) dx = sin(x)' },
    { label: 'Exp', input: 'exp(x)', desc: '∫eˣ dx = eˣ' },
    { label: 'Constant', input: '5', desc: '∫5 dx = 5x' },
    { label: 'Log', input: '1/x', desc: '∫1/x dx = ln|x|' },
  ],
  limit: [
    { label: 'Standard', input: 'sin(x)/x', desc: 'Known limit → 1', point: '0' },
    { label: "L'Hôpital", input: '(exp(x) - 1)/x', desc: "0/0 form → L'Hôpital → 1", point: '0' },
    { label: 'Squeeze', input: '(1 - cos(x))/x^2', desc: 'Series comparison → 1/2', point: '0' },
    { label: 'At infinity', input: '1/x', desc: '→ 0 as x → ∞', point: 'inf' },
  ],
};

/** Mode metadata for tabs */
const MODE_META: Readonly<
  Record<ProblemMode, { label: string; placeholder: string; hint: string }>
> = {
  equation: {
    label: 'Solve Equation',
    placeholder: 'x^2 - 4 = 0',
    hint: 'Enter an equation with = sign. Use * for multiplication, ^ for powers.',
  },
  simplify: {
    label: 'Simplify',
    placeholder: '2*x^2 + 3*x - x^2',
    hint: 'Enter an expression to simplify or evaluate. Prefix with "expand" to expand.',
  },
  derivative: {
    label: 'Differentiate',
    placeholder: 'x^3 - 2*x + 1',
    hint: 'Enter a function of x. The derivative d/dx will be computed symbolically.',
  },
  integral: {
    label: 'Integrate',
    placeholder: 'x^2 + 2*x',
    hint: 'Enter a function of x. The antiderivative ∫ dx will be computed symbolically.',
  },
  limit: {
    label: 'Limit',
    placeholder: 'sin(x)/x',
    hint: 'Enter a function and the approach point (a number, inf, or -inf). Steps show the technique used.',
  },
};

// ============================================================================
// UTILITIES
// ============================================================================

/**
 * Typed view over an AST node object.
 * Using an interface (not Record<string,unknown>) avoids TS4111 index-signature
 * errors that occur with bracket-vs-dot notation in TypeScript strict mode.
 */
interface AstNodeShape {
  readonly type: string;
  readonly value?: number | bigint | string;
  readonly name?: string;
  readonly op?: string;
  readonly fn?: string;
  readonly args?: readonly unknown[];
}

/** Narrow `unknown` to AstNodeShape when it structurally matches */
function toAstShape(node: unknown): AstNodeShape | null {
  if (!node || typeof node !== 'object') return null;
  const n = node as AstNodeShape;
  if (typeof n.type !== 'string') return null;
  return n;
}

/**
 * Typeset every JS exponent string in `s` as a power of ten: `1.5e+99` reads as `1.5 \times 10^{99}`,
 * never as the Euler constant (`e` is a math-italic variable in LaTeX, `+` a spaced operator).
 */
const sciToLatex = (s: string): string =>
  s.replace(
    /(\d)e([+-]?)(\d+)/gi,
    (_, d: string, sign: string, n: string) => `${d} \\times 10^{${sign === '-' ? '-' : ''}${n}}`,
  );

/** Trim trailing zeros of a fixed-point decimal; an exponent form (|v| >= 1e21) is left whole. */
const trimZeros = (s: string): string => (s.includes('e') ? s : s.replace(/\.?0+$/, ''));

/** Format one root of a solver root set as a LaTeX string */
function solutionToLatex(sol: Solution): string {
  const v = sol.value;
  if (typeof v === 'number') {
    // Round-trip: trim trailing zeros
    return sciToLatex(trimZeros(v.toFixed(10)));
  }
  const r = trimZeros(v.real.toFixed(6));
  const absI = trimZeros(Math.abs(v.imag).toFixed(6));
  if (v.imag === 0) return sciToLatex(r);
  // A pure-imaginary root keeps its sign: `-1i` is not `1i` (P15).
  if (v.real === 0) return sciToLatex(`${v.imag < 0 ? '-' : ''}${absI}i`);
  const sign = v.imag > 0 ? '+' : '-';
  return sciToLatex(`${r} ${sign} ${absI}i`);
}

/** Validate an expression string is non-empty */
function validateExpression(raw: string): ValidExpression | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  return trimmed as ValidExpression;
}

/**
 * Identify which integration rule applies to an integrand AST.
 * Returns the rule name, a plain-text explanation and a LaTeX representation of the rule.
 *
 * This inspects the outermost structure of the parsed integrand to name
 * the primary rule the integration engine will apply.
 */
interface IntegrationRuleInfo {
  readonly ruleName: string;
  readonly explanation: string;
  readonly latex: string;
}

function identifyIntegrationRule(
  integrandAst: unknown,
  inputExpr: string,
  varName: string,
): IntegrationRuleInfo {
  const n = toAstShape(integrandAst);

  // Default fallback
  const fallback: IntegrationRuleInfo = {
    ruleName: 'integration rule',
    explanation:
      'Apply symbolic integration rules: power rule, trigonometric identities, ' +
      'exponential rules, and the fundamental theorem of calculus.',
    latex: `\\int ${inputExpr} \\, d${varName}`,
  };

  if (!n) return fallback;

  // ConstantNode → constant rule: ∫k dx = kx
  if (n.type === 'ConstantNode') {
    const k = n.value;
    return {
      ruleName: 'constant rule',
      explanation:
        `The integrand is a constant (${String(k)}). By the constant rule, ` +
        `the integral of a constant k is k${varName}.`,
      latex: `\\int ${String(k)} \\, d${varName} = ${String(k)} \\cdot ${varName}`,
    };
  }

  // SymbolNode → variable rule: ∫x dx = x²/2
  if (n.type === 'SymbolNode' && n.name === varName) {
    return {
      ruleName: 'power rule',
      explanation:
        `The integrand is ${varName}, which is ${varName}^1. By the power rule, ` +
        `∫${varName}^n d${varName} = ${varName}^(n+1)/(n+1), so with n=1 we get ${varName}²/2.`,
      latex: `\\int ${varName} \\, d${varName} = \\frac{${varName}^{2}}{2}`,
    };
  }

  // OperatorNode: check for power rule (x^n), sum/difference, constant multiple
  if (n.type === 'OperatorNode') {
    const op = String(n.op ?? '');

    // x^n → power rule
    if (op === '^') {
      const args = n.args ?? [];
      const base = toAstShape(args[0]);
      const exp = toAstShape(args[1]);
      if (
        base &&
        base.type === 'SymbolNode' &&
        base.name === varName &&
        exp &&
        exp.type === 'ConstantNode'
      ) {
        const nVal = exp.value;
        if (nVal === -1) {
          return {
            ruleName: 'logarithmic rule',
            explanation:
              `The integrand is ${varName}^(-1) = 1/${varName}. This is the special case of the power rule ` +
              `where n = -1, giving ln|${varName}| instead of the usual formula.`,
            latex: `\\int \\frac{1}{${varName}} \\, d${varName} = \\ln|${varName}|`,
          };
        }
        return {
          ruleName: 'power rule',
          explanation:
            `The integrand is ${varName}^${String(nVal)}. By the power rule, ` +
            `∫${varName}^n d${varName} = ${varName}^(n+1)/(n+1) for n ≠ -1.`,
          latex: `\\int ${varName}^{${String(nVal)}} \\, d${varName} = \\frac{${varName}^{${Number(nVal) + 1}}}{${Number(nVal) + 1}}`,
        };
      }
      // a^x → exponential with constant base
      if (
        base &&
        base.type === 'ConstantNode' &&
        exp &&
        exp.type === 'SymbolNode' &&
        exp.name === varName
      ) {
        const a = base.value;
        return {
          ruleName: 'exponential rule',
          explanation:
            `The integrand is ${String(a)}^${varName}. By the exponential rule for constant bases, ` +
            `∫a^${varName} d${varName} = a^${varName}/ln(a).`,
          latex: `\\int ${String(a)}^{${varName}} \\, d${varName} = \\frac{${String(a)}^{${varName}}}{\\ln(${String(a)})}`,
        };
      }
    }

    // + or - → sum/difference (linearity)
    if (op === '+' || op === '-') {
      return {
        ruleName: 'sum/difference rule',
        explanation:
          `The integrand is a ${op === '+' ? 'sum' : 'difference'} of terms. ` +
          `By linearity of integration, ∫(f ${op} g) d${varName} = ∫f d${varName} ${op} ∫g d${varName}. ` +
          `Each term is integrated independently.`,
        latex: `\\int \\left(${inputExpr}\\right) d${varName}`,
      };
    }

    // * → constant multiple or integration by parts
    if (op === '*') {
      return {
        ruleName: 'constant multiple / product rule',
        explanation:
          `The integrand is a product. If one factor is a constant, it can be pulled outside the integral ` +
          `(∫c·f d${varName} = c·∫f d${varName}). Otherwise, integration by parts is applied: ` +
          `∫u dv = u·v - ∫v du, using the LIATE heuristic to choose u and dv.`,
        latex: `\\int \\left(${inputExpr}\\right) d${varName}`,
      };
    }

    // / → check for 1/x pattern
    if (op === '/') {
      const args = n.args ?? [];
      const num = toAstShape(args[0]);
      const den = toAstShape(args[1]);
      if (
        num &&
        num.type === 'ConstantNode' &&
        den &&
        den.type === 'SymbolNode' &&
        den.name === varName
      ) {
        return {
          ruleName: 'logarithmic rule',
          explanation:
            `The integrand is ${String(num.value)}/${varName}. Factoring out the constant: ` +
            `${String(num.value)} · ∫1/${varName} d${varName} = ${String(num.value)} · ln|${varName}|.`,
          latex: `\\int \\frac{${String(num.value)}}{${varName}} \\, d${varName} = ${String(num.value)} \\cdot \\ln|${varName}|`,
        };
      }
      return fallback;
    }
  }

  // FunctionNode → trig, exponential, logarithmic integrals
  if (n.type === 'FunctionNode') {
    const fn = String(n.fn ?? '');
    const args = n.args ?? [];
    const firstArg = toAstShape(args[0]);
    const isSimpleVar = firstArg && firstArg.type === 'SymbolNode' && firstArg.name === varName;

    const trigIntegrals: Record<string, { result: string; explanation: string }> = {
      sin: {
        result: `-\\cos(${varName})`,
        explanation: `The derivative of -cos(${varName}) is sin(${varName}), so ∫sin(${varName}) d${varName} = -cos(${varName}).`,
      },
      cos: {
        result: `\\sin(${varName})`,
        explanation: `The derivative of sin(${varName}) is cos(${varName}), so ∫cos(${varName}) d${varName} = sin(${varName}).`,
      },
      tan: {
        result: `\\ln|\\sec(${varName})|`,
        explanation: `Using the identity tan = sin/cos and substitution u = cos(${varName}), we get ∫tan(${varName}) d${varName} = ln|sec(${varName})|.`,
      },
      sec: {
        result: `\\ln|\\sec(${varName}) + \\tan(${varName})|`,
        explanation: `Multiplying by (sec + tan)/(sec + tan) and substituting: ∫sec(${varName}) d${varName} = ln|sec(${varName}) + tan(${varName})|.`,
      },
      csc: {
        result: `-\\ln|\\csc(${varName}) + \\cot(${varName})|`,
        explanation: `Multiplying by (csc + cot)/(csc + cot) and substituting: ∫csc(${varName}) d${varName} = -ln|csc(${varName}) + cot(${varName})|.`,
      },
      cot: {
        result: `\\ln|\\sin(${varName})|`,
        explanation: `Using the identity cot = cos/sin and substitution u = sin(${varName}): ∫cot(${varName}) d${varName} = ln|sin(${varName})|.`,
      },
      sinh: {
        result: `\\cosh(${varName})`,
        explanation: `The derivative of cosh(${varName}) is sinh(${varName}), so ∫sinh(${varName}) d${varName} = cosh(${varName}).`,
      },
      cosh: {
        result: `\\sinh(${varName})`,
        explanation: `The derivative of sinh(${varName}) is cosh(${varName}), so ∫cosh(${varName}) d${varName} = sinh(${varName}).`,
      },
      tanh: {
        result: `\\ln(\\cosh(${varName}))`,
        explanation: `Using substitution u = cosh(${varName}): ∫tanh(${varName}) d${varName} = ln(cosh(${varName})).`,
      },
    };

    const trigInfo = trigIntegrals[fn];
    if (isSimpleVar && trigInfo) {
      const info = trigInfo;
      const fnLatex = fn.length > 1 ? `\\${fn}` : fn;
      return {
        ruleName: `${fn} integral`,
        explanation: info.explanation,
        latex: `\\int ${fnLatex}\\left(${varName}\\right) d${varName} = ${info.result}`,
      };
    }

    // exp(x) → exponential rule
    if (fn === 'exp' && isSimpleVar) {
      return {
        ruleName: 'exponential rule',
        explanation:
          `The exponential function e^${varName} is its own antiderivative: ` +
          `∫e^${varName} d${varName} = e^${varName}.`,
        latex: `\\int e^{${varName}} \\, d${varName} = e^{${varName}}`,
      };
    }

    // log/ln → logarithm integral
    if ((fn === 'log' || fn === 'ln') && isSimpleVar) {
      return {
        ruleName: 'logarithm integral',
        explanation:
          `Using integration by parts with u = ln(${varName}) and dv = d${varName}: ` +
          `∫ln(${varName}) d${varName} = ${varName}·ln(${varName}) - ${varName}.`,
        latex: `\\int \\ln(${varName}) \\, d${varName} = ${varName} \\cdot \\ln(${varName}) - ${varName}`,
      };
    }

    // Inverse trig integrals
    const invTrigIntegrals: Record<string, { result: string; explanation: string }> = {
      asin: {
        result: `${varName} \\cdot \\arcsin(${varName}) + \\sqrt{1 - ${varName}^2}`,
        explanation: `Using integration by parts with u = arcsin(${varName}) and dv = d${varName}.`,
      },
      acos: {
        result: `${varName} \\cdot \\arccos(${varName}) - \\sqrt{1 - ${varName}^2}`,
        explanation: `Using integration by parts with u = arccos(${varName}) and dv = d${varName}.`,
      },
      atan: {
        result: `${varName} \\cdot \\arctan(${varName}) - \\frac{\\ln(1 + ${varName}^2)}{2}`,
        explanation: `Using integration by parts with u = arctan(${varName}) and dv = d${varName}.`,
      },
    };

    const invInfo = invTrigIntegrals[fn];
    if (isSimpleVar && invInfo) {
      const info = invInfo;
      return {
        ruleName: `${fn} integral`,
        explanation: info.explanation,
        latex: `\\int \\operatorname{${fn}}(${varName}) \\, d${varName} = ${info.result}`,
      };
    }

    // sqrt → can be rewritten as power rule x^(1/2)
    if (fn === 'sqrt' && isSimpleVar) {
      return {
        ruleName: 'power rule',
        explanation:
          `Rewrite √${varName} as ${varName}^(1/2) and apply the power rule: ` +
          `∫${varName}^(1/2) d${varName} = ${varName}^(3/2)/(3/2) = (2/3)${varName}^(3/2).`,
        latex: `\\int \\sqrt{${varName}} \\, d${varName} = \\frac{2}{3} ${varName}^{3/2}`,
      };
    }
  }

  return fallback;
}

/** Validate a variable name */
function validateVariable(raw: string): VariableName {
  const trimmed = raw.trim();
  if (/^[a-zA-Z][a-zA-Z0-9]{0,2}$/.test(trimmed)) {
    return trimmed as VariableName;
  }
  return 'x' as VariableName;
}

/**
 * Parse the approach-point input into a limit point.
 * Accepts numbers plus the infinity spellings inf/∞/infinity (± variants).
 * Returns null for anything unparseable — caller shows the error alert.
 */
function parseLimitPoint(raw: string): LimitApproachPoint | null {
  const text = raw.trim().toLowerCase();
  if (text.length === 0) return null;
  if (['inf', '+inf', '∞', '+∞', 'infinity', '+infinity'].includes(text)) return 'infinity';
  if (['-inf', '-∞', '-infinity'].includes(text)) return '-infinity';
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** Narrow a Select value to a limit direction (defaults to 'both'). */
function parseLimitDirection(raw: string): LimitDirectionOption {
  return raw === 'left' || raw === 'right' ? raw : 'both';
}

/**
 * Engine solution step shape consumed by the localization mapper —
 * structural subset of math-engine's SolutionStep.
 */
interface EngineSolutionStep {
  readonly stepNumber: number;
  readonly description: string;
  readonly explanation: string;
  readonly operation: string;
  readonly category: string;
  readonly latex?: string;
  readonly ruleId?: string;
  readonly params?: Readonly<Record<string, string | number>>;
  readonly to: ExpressionNode;
}

/** The engine's precedence-aware AST → LaTeX converter (`astToLatex`). */
type ToLatex = (node: ExpressionNode) => string;

/**
 * Localize one engine step: steps tagged with a `ruleId` whose translation
 * exists resolve through `solver.stepRules.<ruleId>.{title,detail}` with the
 * engine's plain-value params; untagged steps (derivative/integral/simplify
 * modes) keep the engine's English text. A step without LaTeX renders its
 * `to` node through `toLatex`.
 */
function localizeStep(
  step: EngineSolutionStep,
  t: SolverTranslator,
  solverMessages: unknown,
  toLatex: ToLatex,
): RenderedStep {
  const latex = step.latex ?? toLatex(step.to);
  const base = {
    stepNumber: step.stepNumber,
    operation: step.operation,
    category: step.category,
    latex,
  };

  const titleKey = `stepRules.${step.ruleId}.title`;
  const detailKey = `stepRules.${step.ruleId}.detail`;
  if (
    step.ruleId &&
    isSolverMessageKey(solverMessages, titleKey) &&
    isSolverMessageKey(solverMessages, detailKey)
  ) {
    const params = step.params ?? {};
    return {
      ...base,
      description: t(titleKey, params),
      explanation: t(detailKey, params),
    };
  }

  return { ...base, description: step.description, explanation: step.explanation };
}

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

/** Step category badge — localized label with English fallback */
function CategoryBadge({ category }: { category: string }) {
  const t = useTranslations('solver');
  const solverMessages = useMessages().solver;
  const style = CATEGORY_STYLES[category] ?? DEFAULT_CATEGORY_STYLE;
  const labelKey = `stepCategories.${category.charAt(0).toLowerCase()}${category.slice(1)}`;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold border',
        style.bg,
        style.text,
        style.border,
      )}
    >
      {isSolverMessageKey(solverMessages, labelKey) ? t(labelKey) : style.label}
    </span>
  );
}

interface StepCardProps {
  step: RenderedStep;
  index: number;
  isExpanded: boolean;
  onToggle: () => void;
  isFinal: boolean;
}

/**
 * Collapsible step card with Motion expand animation.
 * Keyboard accessible: Enter/Space to toggle, arrow keys for navigation.
 */
function StepCard({ step, index, isExpanded, onToggle, isFinal }: StepCardProps) {
  const headerId = useId();
  const bodyId = useId();

  return (
    <m.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1], delay: index * 0.04 }}
      className={cn(
        'rounded-lg border overflow-hidden',
        isFinal ? 'border-primary/40 bg-primary/5' : 'border-border bg-card',
      )}
    >
      {/* Step header — clickable toggle */}
      <button
        id={headerId}
        type="button"
        onClick={onToggle}
        aria-expanded={isExpanded}
        aria-controls={bodyId}
        className={cn(
          'w-full flex items-start gap-3 px-4 py-3 text-left',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          'transition-colors duration-150',
          isExpanded ? 'bg-muted/40' : 'hover:bg-muted/20',
        )}
      >
        {/* Step number bubble */}
        <span
          className={cn(
            'flex-none mt-0.5 inline-flex size-6 items-center justify-center rounded-full text-xs font-bold shrink-0',
            isFinal ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
          )}
          aria-hidden="true"
        >
          {step.stepNumber}
        </span>

        {/* Step description + category */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-foreground leading-tight">
              {step.description}
            </span>
            <CategoryBadge category={step.category} />
          </div>
          {/* LaTeX preview of step result — always visible */}
          <div className="mt-1.5 overflow-x-auto">
            <MathRenderer expression={step.latex} displayMode={false} className="text-base" />
          </div>
        </div>

        {/* Expand/collapse chevron */}
        <span className="flex-none mt-0.5 text-muted-foreground" aria-hidden="true">
          {isExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </span>
      </button>

      {/* Expandable explanation body */}
      <AnimatePresence initial={false}>
        {isExpanded && (
          <m.div
            id={bodyId}
            role="region"
            aria-labelledby={headerId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 pt-0 border-t border-border/60">
              <p className="text-sm text-muted-foreground leading-relaxed mt-3">
                {step.explanation}
              </p>
              {/* Display-mode math for expanded state */}
              <div className="mt-3 rounded-md bg-muted/50 px-4 py-3 overflow-x-auto">
                <MathRenderer expression={step.latex} displayMode={true} className="text-base" />
              </div>
              <p className="mt-2 text-xs text-muted-foreground font-mono">
                Operation: {step.operation}
              </p>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </m.div>
  );
}

// ============================================================================
// EXAMPLE BUTTON ROW
// ============================================================================

interface ExampleButtonsProps {
  mode: ProblemMode;
  onSelect: (example: ModeExample) => void;
}

function ExampleButtons({ mode, onSelect }: ExampleButtonsProps) {
  const examples = MODE_EXAMPLES[mode];

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
        Examples
      </p>
      <div className="flex flex-wrap gap-2">
        {examples.map((ex) => (
          <button
            key={ex.input}
            type="button"
            onClick={() => onSelect(ex)}
            title={ex.desc}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40',
              'px-2.5 py-1 text-xs font-mono transition-colors duration-150',
              'hover:bg-accent hover:text-accent-foreground hover:border-accent-foreground/20',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            )}
          >
            <span className="text-[10px] font-sans text-muted-foreground not-italic">
              {ex.label}:
            </span>
            <span>{ex.input}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// RESULTS PANEL
// ============================================================================

interface ResultsPanelProps {
  solution: RenderedSolution;
  onCopyAnswer: () => Promise<void>;
  copied: boolean;
}

function ResultsPanel({ solution, onCopyAnswer, copied }: ResultsPanelProps) {
  const tw = useWitnessTranslator();
  const receipt = solution.receipt;
  const refuted = receipt?.verdict === 'refuted';
  // P7: every step of a refuted answer derives the rejected output, so none is shown; the rejected
  // value appears only struck through inside the receipt.
  const shownSteps = refuted ? [] : solution.steps;
  const label = receipt === undefined ? null : verdictLabel(receipt, tw);
  // The hide that drops `copied` (SolverPanel's cleanup) remounts the copy icon's AnimatePresence, so the check
  // does not fade out on show.
  const copyIconPresenceKey = useHidePresenceKey();

  const [expandedSteps, setExpandedSteps] = useState<ReadonlySet<number>>(
    new Set([shownSteps.length]), // final step open by default
  );

  const toggleStep = useCallback((stepNumber: number) => {
    setExpandedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(stepNumber)) {
        next.delete(stepNumber);
      } else {
        next.add(stepNumber);
      }
      return next;
    });
  }, []);

  const expandAll = useCallback(() => {
    setExpandedSteps(new Set(shownSteps.map((s) => s.stepNumber)));
  }, [shownSteps]);

  const collapseAll = useCallback(() => {
    setExpandedSteps(new Set());
  }, []);

  const allExpanded = expandedSteps.size === shownSteps.length;

  return (
    <m.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4"
      role="region"
      aria-label="Step-by-step solution"
    >
      {/* Solution header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Solution — {shownSteps.length} step{shownSteps.length !== 1 ? 's' : ''}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Computed in {solution.timeMs.toFixed(1)} ms
          </p>
        </div>
        <div className="flex items-center gap-2">
          {shownSteps.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={allExpanded ? collapseAll : expandAll}
              className="text-xs h-7"
              aria-label={allExpanded ? 'Collapse all steps' : 'Expand all steps'}
            >
              {allExpanded ? (
                <>
                  <ChevronUp className="size-3 mr-1" aria-hidden="true" />
                  Collapse all
                </>
              ) : (
                <>
                  <ChevronDown className="size-3 mr-1" aria-hidden="true" />
                  Expand all
                </>
              )}
            </Button>
          ) : null}
        </div>
      </div>

      {/* Step list */}
      <ol className="list-none" aria-label={`${shownSteps.length} solution steps`}>
        <AnimatePresence mode="popLayout">
          {shownSteps.map((step, idx) => {
            const isLast = idx === shownSteps.length - 1;
            return (
              <li key={step.stepNumber}>
                <StepCard
                  step={step}
                  index={idx}
                  isExpanded={expandedSteps.has(step.stepNumber)}
                  onToggle={() => toggleStep(step.stepNumber)}
                  isFinal={isLast}
                />
                {/* Animated arrow connector between steps (not after the last step) */}
                {!isLast && (
                  <m.div
                    initial={{ opacity: 0, scaleY: 0 }}
                    animate={{ opacity: 1, scaleY: 1 }}
                    transition={{ duration: 0.2, delay: idx * 0.04 }}
                    className="flex items-center justify-center h-6 select-none"
                    aria-hidden="true"
                  >
                    <div className="flex flex-col items-center gap-0">
                      <div className="w-px h-3 bg-border" />
                      <svg
                        width="8"
                        height="5"
                        viewBox="0 0 8 5"
                        fill="none"
                        className="text-border"
                        aria-hidden="true"
                      >
                        <path d="M0 0L4 5L8 0" fill="currentColor" />
                      </svg>
                    </div>
                  </m.div>
                )}
              </li>
            );
          })}
        </AnimatePresence>
      </ol>

      {/* Final answer callout */}
      <section
        className="rounded-xl border border-primary/30 bg-primary/5 p-4"
        aria-label="Final answer"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
              Final Answer
            </p>
            {solution.claimKind === 'complete' ||
            solution.claimKind === 'completeComplex' ||
            solution.claimKind === 'some' ? (
              <p className="mb-1 text-xs text-muted-foreground">
                {tw(`claim.${solution.claimKind}`)}
              </p>
            ) : null}
            <div className="overflow-x-auto">
              {refuted ? (
                <p className="text-lg font-medium">{tw('answer.noVerified')}</p>
              ) : (
                <MathRenderer
                  expression={solution.finalLatex}
                  displayMode={true}
                  className="text-lg"
                />
              )}
            </div>
            {receipt !== undefined && label !== null ? (
              <div className="mt-2 space-y-1">
                <VerdictSeal
                  verdict={receipt.verdict}
                  {...(label.points === null ? {} : { summary: label.points })}
                />
                <p className="text-xs text-muted-foreground wrap-anywhere">{label.summary}</p>
              </div>
            ) : null}
          </div>
          {refuted ? null : (
            <Button
              variant="ghost"
              size="icon"
              onClick={onCopyAnswer}
              aria-label="Copy final answer to clipboard"
              className="flex-none size-8 text-muted-foreground hover:text-foreground"
            >
              <AnimatePresence key={copyIconPresenceKey} mode="wait" initial={false}>
                {copied ? (
                  <m.span
                    key="check"
                    initial={{ scale: 0.7, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.7, opacity: 0 }}
                    transition={{ duration: 0.15 }}
                  >
                    <Check className="size-4 text-foreground" aria-hidden="true" />
                  </m.span>
                ) : (
                  <m.span
                    key="copy"
                    initial={{ scale: 0.7, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.7, opacity: 0 }}
                    transition={{ duration: 0.15 }}
                  >
                    <Copy className="size-4" aria-hidden="true" />
                  </m.span>
                )}
              </AnimatePresence>
            </Button>
          )}
        </div>
      </section>

      {/* Outside the <section>, so a refuted answer slot never holds the engine's answer (P7). */}
      {receipt === undefined ? null : (
        <ReceiptView
          key={receipt.seed}
          receipt={receipt}
          {...(refuted
            ? {
                rejectedOutput: (
                  <MathRenderer expression={solution.finalLatex} displayMode={false} />
                ),
              }
            : {})}
        />
      )}

      {/* "Check my work" — verify an equivalent form against the answer */}
      {solution.finalRaw && !refuted && (
        <CheckWorkPanel
          canonical={solution.finalRaw}
          allowConstantOfIntegration={solution.mode === 'integral'}
        />
      )}
    </m.div>
  );
}

// ============================================================================
// MAIN EXPORT
// ============================================================================

/**
 * SolverPanel — Step-by-Step Mathematical Solver
 *
 * Provides a UI for entering mathematical problems and viewing their solutions
 * one step at a time, with LaTeX rendering for every step.
 *
 * Supports:
 * - Equation solving (linear, quadratic, polynomial, transcendental)
 * - Expression simplification and expansion
 * - Symbolic differentiation with rule identification
 * - Symbolic integration with antiderivative computation
 *
 * Accessibility:
 * - All controls are keyboard navigable (Tab, Enter, Space, Arrow keys on tabs)
 * - Step cards use aria-expanded / aria-controls pattern
 * - Math expressions are read by screen readers from the MathML that KaTeX renders
 * - Errors announced via aria-live="assertive"
 * - Loading state announced via aria-busy
 *
 * Performance:
 * - Dynamic import of math-engine to avoid bloating initial bundle
 * - useTransition for non-blocking computation
 * - AnimatePresence for smooth step entry/exit
 * - Reduced motion: the app-wide MotionProvider (MotionConfig reducedMotion="user") skips transform animations
 *
 * @example
 * ```tsx
 * <SolverPanel />
 * ```
 */
export function SolverPanel() {
  const t = useTranslations('solver');
  const tw = useWitnessTranslator();
  const solverMessages = useMessages().solver;

  // ---- State ----
  const [mode, setMode] = useState<ProblemMode>('equation');
  const [input, setInput] = useState('x^2 - 4 = 0');
  const [variable, setVariable] = useState('x');
  const [limitPoint, setLimitPoint] = useState('0');
  const [limitDirection, setLimitDirection] = useState<LimitDirectionOption>('both');
  const [solution, setSolution] = useState<RenderedSolution | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);

  // Identifies the newest solve; a solve whose id is no longer current (superseded by a
  // later solve or a tab, example, variable or reset change) drops its outcome.
  const latestSolveId = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hiding the page (Activity) runs this cleanup: the copy check mark is reset with its timer, so a
  // return never shows a stale "copied" (preserving-ui-state.md, "Resetting stale status messages").
  // A solve in flight keeps its id and finishes while hidden, so the return shows its result
  // ("State updated while hidden").
  useLayoutEffect(
    () => () => {
      if (copyTimer.current !== null) {
        clearTimeout(copyTimer.current);
        copyTimer.current = null;
      }
      setCopied(false);
    },
    [],
  );

  const inputId = useId();
  const variableId = useId();
  const limitPointId = useId();
  const limitDirectionId = useId();
  const hintId = useId();
  const errorId = useId();

  // ---- Handlers ----

  const handleModeChange = useCallback((newMode: string) => {
    const m = newMode as ProblemMode;
    latestSolveId.current += 1;
    setMode(m);
    setSolution(null);
    setError(null);
    // Populate with first example for the new mode
    const first = MODE_EXAMPLES[m][0];
    if (first) {
      setInput(first.input);
      if (first.point !== undefined) setLimitPoint(first.point);
    }
  }, []);

  const handleExampleSelect = useCallback((example: ModeExample) => {
    latestSolveId.current += 1;
    setInput(example.input);
    if (example.point !== undefined) setLimitPoint(example.point);
    setSolution(null);
    setError(null);
  }, []);

  const handleReset = useCallback(() => {
    latestSolveId.current += 1;
    setSolution(null);
    setError(null);
    setInput('');
  }, []);

  // Ruling 95: a receipt never describes an input the user no longer sees, so a new variable clears
  // the answer, seal, receipt and live region exactly as an equation edit does.
  const handleVariableChange = useCallback((newVariable: string) => {
    latestSolveId.current += 1;
    setVariable(newVariable);
    setSolution(null);
    setError(null);
  }, []);

  const handleCopyAnswer = useCallback(async () => {
    if (!solution) return;
    // P7: no copy action yields a refuted value.
    if (solution.receipt?.verdict === 'refuted') return;
    try {
      await navigator.clipboard.writeText(solution.finalLatex);
      setCopied(true);
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => {
        copyTimer.current = null;
        setCopied(false);
      }, 2000);
    } catch {
      // clipboard permission denied — silent fail
    }
  }, [solution]);

  /**
   * Core computation: dynamically imports the math-engine and builds
   * a RenderedSolution from the StepSolution returned by the solver.
   *
   * Integration calls `integrate()` directly and builds its steps here,
   * naming the rule from the panel's own `identifyIntegrationRule`.
   */
  const handleSolve = useCallback(() => {
    const validated = validateExpression(input);
    if (!validated) return;
    const varName = validateVariable(variable);

    latestSolveId.current += 1;
    const solveId = latestSolveId.current;
    const isCurrent = () => latestSolveId.current === solveId;

    // State set after an `await` in this action is not marked as part of the transition, so every
    // such setter runs inside startTransition again: the result then commits together with
    // isPending turning false, never beside a busy "Computing…" button.
    startTransition(async () => {
      setError(null);
      setSolution(null);

      const startTime = performance.now();

      try {
        // Dynamic import — keeps math-engine out of the initial bundle
        const symbolic = await import('@nextcalc/math-engine/symbolic');
        const { solveWithSteps, ProblemType } = symbolic;
        const astToLatex: ToLatex = (node) => symbolic.astToLatex(node);

        if (mode === 'limit') {
          const point = parseLimitPoint(limitPoint);
          if (point === null) {
            if (isCurrent()) startTransition(() => setError(t('limitTab.invalidPoint')));
            return;
          }

          const stepSolution = symbolic.limitWithSteps(validated, varName, {
            point,
            direction: limitDirection,
          });
          const elapsed = performance.now() - startTime;

          const renderedSteps = stepSolution.steps.map((s) =>
            localizeStep(s, t, solverMessages, astToLatex),
          );
          // The final step's LaTeX states the limit for every LimitResult kind: "lim … = value", "= ±∞", "= DNE", or "lim … is undetermined".
          const finalLatex = renderedSteps.at(-1)?.latex ?? '';

          if (!isCurrent()) return;

          startTransition(() => {
            setSolution({
              problem: validated,
              mode,
              steps: renderedSteps,
              finalLatex,
              timeMs: elapsed,
            });
          });
          return;
        }

        if (mode === 'integral') {
          // Integration: call integrate() and build the rule steps here.
          const { integrate, astToString } = symbolic;
          const { parse: parseMath } = await import('@nextcalc/math-engine/parser');
          const antiderivative = integrate(validated, varName);
          const resultLatex = astToLatex(antiderivative);
          const resultStr = astToString(antiderivative);
          const elapsed = performance.now() - startTime;

          // Identify which integration rule applies to the integrand
          let integrandAst: unknown = null;
          try {
            integrandAst = parseMath(validated);
          } catch {
            // If parsing fails we fall back to generic rule info
          }
          const ruleInfo = identifyIntegrationRule(integrandAst, validated, varName);

          const steps: RenderedStep[] = [
            {
              stepNumber: 1,
              description: 'Original integrand',
              explanation: `We need to find the antiderivative of: ${validated} with respect to ${varName}.`,
              operation: 'Start',
              category: 'Integration',
              latex: validated,
            },
            {
              stepNumber: 2,
              description: `Apply ${ruleInfo.ruleName}`,
              explanation: ruleInfo.explanation,
              operation: 'Integrate',
              category: 'Integration',
              latex: ruleInfo.latex,
            },
            {
              stepNumber: 3,
              description: 'Antiderivative (+ C)',
              explanation: `The antiderivative is ${resultStr}. Remember to add the constant of integration C.`,
              operation: 'Final Answer',
              category: 'FinalAnswer',
              latex: `${resultLatex} + C`,
            },
          ];

          if (!isCurrent()) return;

          startTransition(() => {
            setSolution({
              problem: validated,
              mode,
              steps,
              finalLatex: `${resultLatex} + C`,
              timeMs: elapsed,
              finalRaw: resultStr,
            });
          });
          return;
        }

        // Map UI mode → ProblemType enum
        const typeMap: Record<
          Exclude<ProblemMode, 'integral' | 'limit'>,
          (typeof ProblemType)[keyof typeof ProblemType]
        > = {
          equation: ProblemType.Equation,
          simplify: ProblemType.Simplification,
          derivative: ProblemType.Derivative,
        };

        const problemInput = buildProblemInput(validated, mode, varName);
        const stepSolution = solveWithSteps(problemInput, typeMap[mode], { variable: varName });
        const elapsed = performance.now() - startTime;

        // Map SolutionStep[] → RenderedStep[] — ruleId-tagged steps localize,
        // untagged steps keep the engine's English text.
        const renderedSteps: RenderedStep[] = stepSolution.steps.map((s) =>
          localizeStep(s, t, solverMessages, astToLatex),
        );

        // The Witness (spec 4.3): an equation's answer is checked by the independent verifier,
        // claimed exactly as solve states it (kind, and `complete` for a set).
        let receipt: Receipt | undefined;
        let claimKind: ClaimKind | undefined;
        if (stepSolution.problemType === ProblemType.Equation) {
          const verify = await import('@nextcalc/math-engine/verify');
          const claim: RootsClaim = verify.rootsClaimFromSolveResult(stepSolution.answer);
          receipt = verify.verifyRoots(problemInput, varName, claim, { budgetMs: 40 });
          // An empty incomplete set claims nothing, so it carries no claim label (ruling 96).
          if (!(claim.kind === 'set' && claim.roots.length === 0 && !claim.complete)) {
            claimKind = verify.claimKindLabel(claim);
          }
        }

        // Build final answer LaTeX
        const finalLatex =
          receipt !== undefined && stepSolution.problemType === ProblemType.Equation
            ? receiptRootsLatex(stepSolution.answer, receipt, varName, t('noSolutions'))
            : buildFinalLatex(stepSolution, varName, astToLatex, t('noSolutions'));

        // Raw parseable expression for the "Check my work" panel.
        // For equations the canonical must be the actual solved root — a
        // student typing their correct numeric answer (e.g. "3") can never
        // equal the zero-form LHS − RHS, which is a function of the
        // variable, not a number. Only offer the panel when there is
        // exactly one real root: CheckWorkPanel compares against a single
        // canonical value, so it cannot represent "equivalent to any of
        // several roots" without rejecting an otherwise-correct answer.
        // For simplify/derivative the canonical is the resulting expression.
        let finalRaw: string | null = null;
        try {
          if (stepSolution.problemType === ProblemType.Equation) {
            const answer = stepSolution.answer;
            const [only, ...others] = answer.kind === 'set' ? answer.roots : [];
            if (only !== undefined && others.length === 0) {
              const value = only.value;
              if (typeof value === 'number') {
                finalRaw = String(value);
              } else if (Math.abs(value.imag) < 1e-9) {
                finalRaw = String(value.real);
              }
            }
          } else if (stepSolution.problemType !== ProblemType.Limit) {
            finalRaw = symbolic.astToString(stepSolution.answer);
          }
        } catch {
          finalRaw = null;
        }

        if (!isCurrent()) return;

        startTransition(() => {
          setSolution({
            problem: validated,
            mode,
            steps: renderedSteps,
            finalLatex,
            timeMs: elapsed,
            ...(finalRaw ? { finalRaw } : {}),
            ...(receipt === undefined ? {} : { receipt }),
            ...(claimKind === undefined ? {} : { claimKind }),
          });
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'An unexpected error occurred.';
        if (isCurrent()) startTransition(() => setError(sanitizeErrorMessage(msg)));
      }
    });
  }, [input, mode, variable, limitPoint, limitDirection, t, solverMessages]);

  // Handle Enter key in input
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter' && !isPending) {
        e.preventDefault();
        handleSolve();
      }
    },
    [handleSolve, isPending],
  );

  const meta = MODE_META[mode];
  const canSolve = input.trim().length > 0 && !isPending;
  const receiptLabel = solution?.receipt === undefined ? null : verdictLabel(solution.receipt, tw);
  // Ruling 97: the live region reads the verdict word and the deciding check's sentence; a refuted
  // check's sentence quotes the witness (possibly a 100-digit fraction), so it reads the generic
  // refuted summary instead and the visible receipt keeps the witness.
  const liveVerdict =
    solution?.receipt === undefined || receiptLabel === null
      ? ''
      : `${receiptLabel.word}${tw('receipt.separator')}${
          solution.receipt.verdict === 'refuted'
            ? tw('verdict.refuted.summary')
            : receiptLabel.summary
        }`;

  // ---- Render ----
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle>Step-by-Step Solver</CardTitle>
            <CardDescription className="mt-1">
              Enter an expression and see every algebraic step explained with LaTeX rendering.
            </CardDescription>
          </div>
          <Badge variant="secondary" className="flex-none text-xs">
            Symbolic
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Mode tabs */}
        <Tabs value={mode} onValueChange={handleModeChange}>
          <TabsList className="grid grid-cols-5 w-full" aria-label="Problem type">
            <TabsTrigger value="equation" className="gap-1.5 text-xs sm:text-sm">
              <Calculator className="size-3.5 flex-none" aria-hidden="true" />
              <span className="hidden sm:inline">Equation</span>
              <span className="sm:hidden">Eq.</span>
            </TabsTrigger>
            <TabsTrigger value="simplify" className="gap-1.5 text-xs sm:text-sm">
              <Brackets className="size-3.5 flex-none" aria-hidden="true" />
              <span className="hidden sm:inline">Simplify</span>
              <span className="sm:hidden">Simp.</span>
            </TabsTrigger>
            <TabsTrigger value="derivative" className="gap-1.5 text-xs sm:text-sm">
              <TrendingUp className="size-3.5 flex-none" aria-hidden="true" />
              <span className="hidden sm:inline">Derivative</span>
              <span className="sm:hidden">d/dx</span>
            </TabsTrigger>
            <TabsTrigger value="integral" className="gap-1.5 text-xs sm:text-sm">
              <Sigma className="size-3.5 flex-none" aria-hidden="true" />
              <span className="hidden sm:inline">Integral</span>
              <span className="sm:hidden">∫</span>
            </TabsTrigger>
            <TabsTrigger value="limit" className="gap-1.5 text-xs sm:text-sm">
              <InfinityIcon className="size-3.5 flex-none" aria-hidden="true" />
              <span className="hidden sm:inline">{t('limitTab.label')}</span>
              <span className="sm:hidden">{t('limitTab.shortLabel')}</span>
            </TabsTrigger>
          </TabsList>

          {/* Tab panels — all share the same input form */}
          {(['equation', 'simplify', 'derivative', 'integral', 'limit'] as const).map((m) => (
            <TabsContent key={m} value={m} className="mt-4 space-y-4">
              {/* Input row */}
              <div
                className={cn(
                  'grid gap-4',
                  m === 'limit' ? 'sm:grid-cols-[1fr_auto_auto_auto]' : 'sm:grid-cols-[1fr_auto]',
                )}
              >
                <div className="space-y-1.5">
                  <Label htmlFor={inputId}>{meta.label}</Label>
                  <Input
                    id={inputId}
                    value={input}
                    onChange={(e) => {
                      setInput(e.target.value);
                      setSolution(null);
                      setError(null);
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder={meta.placeholder}
                    className="font-mono"
                    spellCheck={false}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    aria-describedby={`${hintId} ${error ? errorId : ''}`}
                    aria-invalid={error !== null}
                    aria-label={`${meta.label} input`}
                    disabled={isPending}
                  />
                  <p id={hintId} className="text-xs text-muted-foreground">
                    {meta.hint}
                  </p>
                </div>

                {/* Variable selector — only shown for derivative/integral/equation/limit */}
                {m !== 'simplify' && (
                  <div className="space-y-1.5">
                    <Label htmlFor={variableId}>Variable</Label>
                    <Select value={variable} onValueChange={handleVariableChange}>
                      <SelectTrigger
                        id={variableId}
                        className="w-20 font-mono"
                        aria-label="Variable to solve for"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {['x', 'y', 'z', 't', 'n', 'a', 'b'].map((v) => (
                          <SelectItem key={v} value={v} className="font-mono">
                            {v}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* Limit-only controls: approach point + direction */}
                {m === 'limit' && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor={limitPointId}>{t('limitTab.approach')}</Label>
                      <Input
                        id={limitPointId}
                        value={limitPoint}
                        onChange={(e) => {
                          setLimitPoint(e.target.value);
                          setSolution(null);
                          setError(null);
                        }}
                        onKeyDown={handleKeyDown}
                        placeholder={t('limitTab.pointPlaceholder')}
                        className="w-28 font-mono"
                        spellCheck={false}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        aria-label={t('limitTab.approach')}
                        disabled={isPending}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={limitDirectionId}>{t('limitTab.direction')}</Label>
                      <Select
                        value={limitDirection}
                        onValueChange={(value) => setLimitDirection(parseLimitDirection(value))}
                      >
                        <SelectTrigger
                          id={limitDirectionId}
                          className="w-36"
                          aria-label={t('limitTab.direction')}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="both">{t('limitTab.directionBoth')}</SelectItem>
                          <SelectItem value="left">{t('limitTab.directionLeft')}</SelectItem>
                          <SelectItem value="right">{t('limitTab.directionRight')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </>
                )}
              </div>

              {/* Action buttons */}
              <div className="flex gap-2">
                <Button
                  onClick={handleSolve}
                  disabled={!canSolve}
                  className="flex-1"
                  aria-description={`${meta.label}: ${input}`}
                  aria-busy={isPending}
                >
                  {isPending ? (
                    <>
                      <Loader2 className="size-4 mr-2 animate-spin" aria-hidden="true" />
                      Computing…
                    </>
                  ) : (
                    <>
                      <BookOpen className="size-4 mr-2" aria-hidden="true" />
                      {t('showSteps')}
                    </>
                  )}
                </Button>

                {(solution !== null || error !== null) && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleReset}
                    aria-label="Clear results"
                    title="Clear results"
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>

              {/* Example buttons */}
              <ExampleButtons mode={m} onSelect={handleExampleSelect} />
            </TabsContent>
          ))}
        </Tabs>

        {/* Error display */}
        <AnimatePresence mode="wait">
          {error && (
            <m.div
              key="error"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
            >
              <Alert
                variant="destructive"
                role="alert"
                aria-live="assertive"
                aria-atomic="true"
                id={errorId}
              >
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            </m.div>
          )}
        </AnimatePresence>

        {/* Solution */}
        <AnimatePresence mode="wait">
          {solution && !error && (
            <m.div
              key={`${solution.problem}-${solution.mode}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              <ResultsPanel solution={solution} onCopyAnswer={handleCopyAnswer} copied={copied} />
            </m.div>
          )}
        </AnimatePresence>

        {/* Always mounted: a newly mounted <output> is often not announced (spec 4.5). */}
        <p className="sr-only" aria-live="polite">
          {liveVerdict}
        </p>
      </CardContent>
    </Card>
  );
}

// ============================================================================
// HELPERS (module-private)
// ============================================================================

/**
 * Adapts the raw user input string for the StepSolver based on mode.
 * A derivative carries its "d/dV" prefix so the problem text states the
 * variable; the variable is also passed explicitly as `{ variable }`.
 */
function buildProblemInput(
  expr: ValidExpression,
  mode: ProblemMode,
  variable: VariableName,
): string {
  switch (mode) {
    case 'equation':
      // equation solver expects e.g. "x^2 - 4 = 0"
      return expr;
    case 'simplify':
      // simplification uses the expression directly
      return expr;
    case 'derivative':
      return `d/d${variable} ${expr}`;
    case 'integral':
      // integrals are handled by integrate() before this function is reached
      return `integrate ${expr}`;
    case 'limit':
      // limits are handled by limitWithSteps before this function is reached
      return expr;
  }
}

/** Plain text inside `\text{…}`: LaTeX braces are escaped and backslashes dropped. */
function latexText(text: string): string {
  return `\\text{${text.replaceAll('\\', '').replace(/[{}]/g, (brace) => `\\${brace}`)}}`;
}

/**
 * Converts the answer of a StepSolution into a display LaTeX string: an
 * equation's root set, all reals or no solution, or an expression. A limit
 * shows its final step's statement of the limit (a value, ±∞, DNE, or undetermined).
 */
function buildFinalLatex(
  stepSolution: StepSolution,
  variable: VariableName,
  toLatex: ToLatex,
  noSolutionsText: string,
): string {
  switch (stepSolution.problemType) {
    case 'Equation': {
      const answer = stepSolution.answer;
      switch (answer.kind) {
        case 'allReals':
          return `${variable} \\in \\mathbb{R}`;
        case 'none':
          return latexText(noSolutionsText);
        case 'set': {
          // An incomplete set shows the roots the numerical search found.
          if (answer.roots.length === 0) return latexText(noSolutionsText);
          return answer.roots
            .map((sol) => {
              const mult =
                sol.multiplicity !== undefined && sol.multiplicity > 1
                  ? ` \\; (\\text{multiplicity } ${sol.multiplicity})`
                  : '';
              return `${variable} = ${solutionToLatex(sol)}${mult}`;
            })
            .join(' \\;,\\quad ');
        }
        default:
          return assertNever(answer);
      }
    }
    case 'Limit':
      return stepSolution.steps.at(-1)?.latex ?? '';
    default:
      return toLatex(stepSolution.answer);
  }
}

/**
 * Final-answer LaTeX of an equation whose answer has a receipt (spec 3.6.1): the receipt's
 * certified real roots in claim order, each with its certified decimal (the claimed value when the
 * decimal is null) and its multiplicity only when certified, then the complex claims without
 * multiplicity. Without certified roots no multiplicity is shown.
 */
function receiptRootsLatex(
  answer: SolveResult,
  receipt: Receipt,
  variable: VariableName,
  noSolutionsText: string,
): string {
  switch (answer.kind) {
    case 'allReals':
      return `${variable} \\in \\mathbb{R}`;
    case 'none':
      return latexText(noSolutionsText);
    case 'set': {
      const plain = (sol: Solution) => `${variable} = ${solutionToLatex({ value: sol.value })}`;
      const shown =
        receipt.certifiedRoots === undefined
          ? answer.roots.map(plain)
          : [
              ...receipt.certifiedRoots.map((entry) => {
                const mult =
                  entry.multiplicity !== null && entry.multiplicity > 1
                    ? ` \\; (\\text{multiplicity } ${entry.multiplicity})`
                    : '';
                const value =
                  entry.decimal === null
                    ? solutionToLatex({ value: entry.value })
                    : sciToLatex(entry.decimal);
                return `${variable} = ${value}${mult}`;
              }),
              ...answer.roots
                .filter((sol) => typeof sol.value !== 'number' && sol.value.imag !== 0)
                .map(plain),
            ];
      return shown.length === 0 ? latexText(noSolutionsText) : shown.join(' \\;,\\quad ');
    }
    default:
      return assertNever(answer);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled solver answer: ${JSON.stringify(value)}`);
}

/**
 * Cleans up error messages from the math engine for user display.
 * Strips internal stack references and simplifies common failure modes.
 */
function sanitizeErrorMessage(raw: string): string {
  if (raw.includes('Unexpected token') || raw.includes('parse')) {
    return `Could not parse the expression. Check your syntax (use * for multiply, ^ for power).`;
  }
  if (raw.includes('converge')) {
    return `Numerical solver did not converge. Try a different initial guess or expression.`;
  }
  if (raw.includes('derivative too small')) {
    return `Newton-Raphson failed: derivative is zero near the initial guess. Try a different starting point.`;
  }
  if (raw.includes('Cannot differentiate')) {
    return `This expression type cannot be differentiated symbolically yet.`;
  }
  if (raw.includes('Invalid equation')) {
    return `Invalid equation format. Make sure to include an "=" sign (e.g. x^2 = 4).`;
  }
  // Trim long messages
  if (raw.length > 200) return `${raw.slice(0, 200)}…`;
  return raw;
}
