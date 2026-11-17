/**
 * Computer Algebra System (CAS) facade
 *
 * One object over the symbolic modules, each call returning a CASResult instead
 * of throwing:
 * - Parsing and expression analysis (variables, polynomial degree)
 * - Simplification, expansion, factoring and substitution
 * - Differentiation and integration (indefinite and definite)
 * - Equation solving (polynomial, transcendental)
 *
 * The rule-based rewriting engine with step traces is ComputerAlgebraSystem in
 * src/cas/computer-algebra-system.ts.
 */

import type { ExpressionNode } from '../parser/ast';
import { parse } from '../parser/parser';
import { type SolveResult, solve } from '../solver/solve';
import { differentiate } from './differentiate';
import {
  analyzeExpression,
  type EnhancedExpression,
  getPolynomialDegree,
  getVariables,
} from './expression-tree';
import { astToString, integrate, integrateDefinite } from './integrate';
import { expand, factor, simplify, substitute } from './simplify';

/**
 * CAS computation result
 */
export interface CASResult<T = unknown> {
  /** Success flag */
  readonly success: boolean;
  /** Result value */
  readonly value?: T;
  /** Error message if failed */
  readonly error?: string;
  /** Metadata about the computation */
  readonly metadata?: Record<string, unknown>;
}

// ============================================================================
// MAIN CAS CLASS
// ============================================================================

/**
 * Computer Algebra System
 */
export class CAS {
  /**
   * Parse expression from string
   */
  parse(expr: string): CASResult<ExpressionNode> {
    try {
      const node = parse(expr);
      return {
        success: true,
        value: node,
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Parse error',
      };
    }
  }

  /**
   * Analyze expression and return metadata
   */
  analyze(expr: string | ExpressionNode): CASResult<EnhancedExpression> {
    try {
      const node = typeof expr === 'string' ? parse(expr) : expr;
      const analysis = analyzeExpression(node);
      return {
        success: true,
        value: analysis,
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Analysis error',
      };
    }
  }

  /**
   * Simplify expression
   */
  simplify(expr: string | ExpressionNode): CASResult<ExpressionNode> {
    try {
      const node = typeof expr === 'string' ? parse(expr) : expr;
      const simplified = simplify(node);
      return {
        success: true,
        value: simplified,
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Simplification error',
      };
    }
  }

  /**
   * Expand expression
   */
  expand(expr: string | ExpressionNode): CASResult<ExpressionNode> {
    try {
      const node = typeof expr === 'string' ? parse(expr) : expr;
      const expanded = expand(node);
      return {
        success: true,
        value: expanded,
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Expansion error',
      };
    }
  }

  /**
   * Factor expression
   */
  factor(expr: string | ExpressionNode, variable = 'x'): CASResult<ExpressionNode> {
    try {
      const node = typeof expr === 'string' ? parse(expr) : expr;
      const factored = factor(node, variable);
      return {
        success: true,
        value: factored,
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Factorization error',
      };
    }
  }

  /**
   * Substitute variable with value
   */
  substitute(
    expr: string | ExpressionNode,
    variable: string,
    value: ExpressionNode | number,
  ): CASResult<ExpressionNode> {
    try {
      const node = typeof expr === 'string' ? parse(expr) : expr;
      const substituted = substitute(node, variable, value);
      return {
        success: true,
        value: substituted,
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Substitution error',
      };
    }
  }

  /**
   * Differentiate expression
   */
  differentiate(expr: string | ExpressionNode, variable = 'x'): CASResult<ExpressionNode> {
    try {
      const node = typeof expr === 'string' ? parse(expr) : expr;
      const derivative = differentiate(node, variable);
      const simplified = simplify(derivative);
      return {
        success: true,
        value: simplified,
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Differentiation error',
      };
    }
  }

  /**
   * Integrate expression
   */
  integrate(
    expr: string | ExpressionNode,
    variable = 'x',
    options?: { lower?: number; upper?: number },
  ): CASResult<ExpressionNode | number> {
    try {
      const node = typeof expr === 'string' ? parse(expr) : expr;

      // If bounds are provided, use definite integration
      if (options?.lower !== undefined && options?.upper !== undefined) {
        const result = integrateDefinite(node, variable, options.lower, options.upper);
        return {
          success: true,
          value: result,
        };
      }

      // Otherwise, use indefinite integration
      const integral = integrate(node, variable);
      return {
        success: true,
        value: integral,
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Integration error',
      };
    }
  }

  /**
   * Solve an equation (`lhs = rhs`, or an expression taken as `expr = 0`); the value is the
   * solver's {@link SolveResult}. Parse errors and relations other than `=` fail the result.
   */
  solve(
    equation: string | ExpressionNode,
    variable = 'x',
    options?: { method?: 'auto' | 'numerical'; initialGuess?: number },
  ): CASResult<SolveResult> {
    try {
      return {
        success: true,
        value: solve(equation, variable, options),
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Solving error',
      };
    }
  }

  /**
   * Get all variables in expression
   */
  getVariables(expr: string | ExpressionNode): CASResult<ReadonlyArray<string>> {
    try {
      const node = typeof expr === 'string' ? parse(expr) : expr;
      const vars = getVariables(node);
      return {
        success: true,
        value: vars,
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Variable extraction error',
      };
    }
  }

  /**
   * Get polynomial degree
   */
  getDegree(expr: string | ExpressionNode, variable = 'x'): CASResult<number> {
    try {
      const node = typeof expr === 'string' ? parse(expr) : expr;
      const degree = getPolynomialDegree(node, variable);
      return {
        success: true,
        value: degree,
      };
    } catch (error) {
      return {
        success: false,
        error: Error.isError(error) ? error.message : 'Degree calculation error',
      };
    }
  }
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Create a default CAS instance
 */
export function createCAS(): CAS {
  return new CAS();
}

/**
 * Simplify an expression string and print the result with {@link astToString};
 * returns the input unchanged when it does not parse or simplify.
 */
export function quickSimplify(expr: string): string {
  const result = createCAS().simplify(expr);
  return result.success && result.value ? astToString(result.value) : expr;
}
