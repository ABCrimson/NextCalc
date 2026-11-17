/**
 * Symbolic differentiation handler
 * Computes derivatives with the service's hardened mathjs instance
 */

import type { MathNode } from 'mathjs';
import { derivative as differentiate, parseUntrusted, simplify as simplifyNode } from '../math.js';
import type { ApiResponse, DifferentiateRequest } from '../utils/validators.js';
import { createErrorResponse, createSuccessResponse } from '../utils/validators.js';

/**
 * Result type for differentiation operations
 */
export interface DifferentiateResult {
  derivative: string;
  originalExpression: string;
  variable: string;
  order: number;
  simplified: boolean;
  latex?: string;
}

/**
 * Computes the symbolic derivative of an expression
 *
 * Features:
 * - Single-variable differentiation
 * - Higher-order derivatives (up to 5th order)
 * - Automatic simplification
 * - LaTeX output for rendering
 *
 * Examples:
 * - d/dx (x^2 + 3x) = 2x + 3
 * - d^2/dx^2 (x^3) = 6x
 * - d/dx (sin(x)) = cos(x)
 *
 * An expression that does not parse or leaves the allow-list of `parseUntrusted`
 * yields `PARSE_ERROR`; one mathjs cannot differentiate yields
 * `DIFFERENTIATION_ERROR` with a fixed message. Any other error propagates to
 * the route, which answers with a generic 500.
 *
 * @param request - Validated differentiate request
 * @returns Derivative result with symbolic expression
 */
export async function differentiateMathExpression(
  request: DifferentiateRequest,
): Promise<ApiResponse<DifferentiateResult>> {
  const startTime = performance.now();
  const { expression, variable, order, simplify } = request;

  const parsed = parseUntrusted(expression, variable);
  if (!parsed.ok) {
    return createErrorResponse(parsed.message, 'PARSE_ERROR');
  }

  let derivative: MathNode = parsed.node;
  try {
    // Apply differentiation 'order' times
    for (let i = 0; i < order; i++) {
      derivative = differentiate(derivative, variable);
    }

    // Optionally simplify the result
    if (simplify) {
      derivative = simplifyNode(derivative);
    }
  } catch {
    return createErrorResponse(
      'The expression contains a function or operator that cannot be differentiated',
      'DIFFERENTIATION_ERROR',
    );
  }

  // Generate LaTeX for rendering (optional enhancement)
  let latexOutput: string | undefined;
  try {
    latexOutput = derivative.toTex();
  } catch {
    // LaTeX conversion is optional, continue without it
    latexOutput = undefined;
  }

  const result: DifferentiateResult = {
    derivative: derivative.toString(),
    originalExpression: expression,
    variable,
    order,
    simplified: simplify,
    ...(latexOutput && { latex: latexOutput }),
  };

  return createSuccessResponse(result, performance.now() - startTime);
}
