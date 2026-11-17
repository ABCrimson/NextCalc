/**
 * Calculation Resolvers
 *
 * Handles calculation operations and history management. Expressions are
 * evaluated on a dedicated, limited mathjs instance: functions that parse,
 * compile or rewrite expressions, change the instance configuration, or
 * define units are disabled, and functions that allocate matrices, sets or
 * strings refuse results larger than MAX_RESULT_ELEMENTS before allocating
 * them. One evaluation may allocate at most MAX_EVALUATION_ELEMENTS elements
 * across all guarded calls. Indexed assignment (`A[i, j] = v`) is guarded on
 * the instance's matrix subset methods. Broadcasting, outer products, CPU time
 * and total heap remain unbounded here; bounding them needs a worker with
 * resourceLimits.
 */

import { all, create } from 'mathjs';
import packageJson from '../../../package.json' with { type: 'json' };
import { rateLimit, redisHealthCheck } from '../../lib/cache';
import type { GraphQLContext } from '../../lib/context';
import { requireAuth } from '../../lib/context';
import {
  buildConnection,
  buildCursorParams,
  type CursorPaginationArgs,
} from '../../lib/cursor-pagination';
import { RateLimitError, ValidationError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { calculationSchema, validate } from '../../lib/validation';

/** Length in seconds of one Query.calculate rate-limit window. */
const CALC_WINDOW_SECONDS = 60;

/** Per-window ceiling for `Query.calculate`: signed-in callers, `RATE_LIMIT_CALC_AUTH` (default 120). */
const calcAuthRateLimit = parseInt(process.env['RATE_LIMIT_CALC_AUTH'] ?? '120', 10);

/** Per-window ceiling for anonymous `Query.calculate` callers, `RATE_LIMIT_CALC_ANON` (default 20). */
const calcAnonRateLimit = parseInt(process.env['RATE_LIMIT_CALC_ANON'] ?? '20', 10);

/**
 * Dedicated bucket for `Query.calculate`, separate from the general request
 * bucket in index.ts because every call evaluates an expression. Fails open
 * when the limiter is unavailable.
 */
async function enforceCalculateRateLimit(context: GraphQLContext): Promise<void> {
  const identifier = context.user
    ? `calc:user:${context.user.id}`
    : `calc:anon:${context.req.ip ?? 'unknown'}`;
  const limit = context.user ? calcAuthRateLimit : calcAnonRateLimit;

  try {
    const result = await rateLimit(identifier, limit, CALC_WINDOW_SECONDS);
    if (!result.allowed) {
      const retryAfter = Math.ceil((result.resetAt.getTime() - Date.now()) / 1000);
      throw new RateLimitError(
        retryAfter,
        `Rate limit exceeded. Try again in ${retryAfter} seconds.`,
      );
    }
  } catch (error) {
    if (error instanceof RateLimitError) throw error;
    logger.warn('Calculate rate limit check failed, failing open', {
      error: error instanceof Error ? error.message : String(error),
      identifier,
    });
  }
}

/** Largest number of elements a single allocating call may produce. */
export const MAX_RESULT_ELEMENTS = 100_000;

/** Largest number of elements all guarded calls of one evaluation may produce together. */
export const MAX_EVALUATION_ELEMENTS = 10 * MAX_RESULT_ELEMENTS;

const math = create({ ...all });
const { format } = math;

/**
 * Elements allocated by guarded calls in the current evaluation. `evaluate` is
 * synchronous, so performCalculation resets it before each evaluation.
 */
let evaluationElements = 0;

/** Flattens size arguments (numbers, arrays, matrices) to their numeric entries. */
const sizeEntries = (args: unknown[]): unknown[] =>
  args.flatMap((arg) => {
    if (math.isMatrix(arg)) return (arg.toArray() as unknown[]).flat(Number.POSITIVE_INFINITY);
    if (Array.isArray(arg)) return arg.flat(Number.POSITIVE_INFINITY);
    return typeof arg === 'string' ? [] : [arg];
  });

/** A zero dimension still allocates its enclosing arrays, so each dimension counts at least 1. */
const sizeProduct = (args: unknown[]): number =>
  sizeEntries(args).reduce<number>(
    (product, dim) => product * Math.max(1, Math.abs(Number(dim))),
    1,
  );

/** Number of scalar entries in a value: matrix or nested array leaves, 1 for a scalar. */
const elementCount = (value: unknown): number => {
  if (math.isMatrix(value)) return value.size().reduce((product, dim) => product * dim, 1);
  if (Array.isArray(value)) return value.reduce<number>((sum, item) => sum + elementCount(item), 0);
  return 1;
};

const isSizeArgument = (value: unknown): boolean => Array.isArray(value) || math.isMatrix(value);

/** Elements produced by range(start, end, step) or by the string form "start:step:end". */
const rangeLength = (args: unknown[]): number => {
  let [start, end, step] = args;
  if (typeof start === 'string') {
    const parts = start.split(':').map(Number);
    [start, step, end] = parts.length === 3 ? parts : [parts[0], 1, parts[1]];
  }
  if (step === undefined || typeof step === 'boolean') step = 1;
  const span: unknown = math.divide(math.subtract(end as number, start as number), step as number);
  return Math.floor(Math.abs(Number(span))) + 1;
};

/** Result-size estimate per guarded function, computed from its arguments alone. */
const RESULT_SIZE: Record<string, (args: unknown[]) => number> = {
  zeros: sizeProduct,
  ones: sizeProduct,
  identity: (args) => {
    const dims = sizeEntries(args);
    return dims.length === 1 ? Number(dims[0]) ** 2 : sizeProduct(args);
  },
  random: (args) => (isSizeArgument(args[0]) ? sizeProduct([args[0]]) : 1),
  randomInt: (args) => (isSizeArgument(args[0]) ? sizeProduct([args[0]]) : 1),
  range: rangeLength,
  resize: (args) => sizeProduct([args[1]]),
  matrixFromFunction: (args) => sizeProduct([args[0]]),
  kron: (args) => elementCount(args[0]) * elementCount(args[1]),
  diag: (args) => {
    const [value] = args;
    const rank = math.isMatrix(value) ? value.size().length : Array.isArray(value) ? 1 : 0;
    const isVector = rank === 1 && !(Array.isArray(value) && value.some(Array.isArray));
    if (!isVector) return elementCount(value);
    // A vector of length n on diagonal k becomes an n x (n + |k|) or (n + |k|) x n matrix.
    const n = elementCount(value);
    return n * (n + Math.abs(Number(args[1] ?? 0)));
  },
  pickRandom: (args) => {
    const [, second] = args;
    if (typeof second === 'object' && second !== null && !isSizeArgument(second)) {
      return Number((second as { number?: unknown }).number ?? 1);
    }
    const count = args.slice(1).find((arg) => typeof arg === 'number' || math.isBigNumber(arg));
    return count === undefined ? 1 : Number(count);
  },
  subset: (args) => {
    // Only the replacement form subset(value, index, replacement) grows its value.
    if (args.length < 3) return 0;
    const [value, index] = args;
    if (!(isSizeArgument(value) || typeof value === 'string')) return 1;
    const size = math.size(value as string) as unknown as number[];
    const maxima = (index as { max: () => unknown[] }).max();
    const dims = Math.max(size.length, maxima.length);
    let product = 1;
    for (let i = 0; i < dims; i++) {
      product *= Math.max(1, size[i] ?? 0, Number(maxima[i] ?? -1) + 1);
    }
    return product;
  },
  concat: (args) =>
    args.reduce<number>((sum, arg) => sum + (isSizeArgument(arg) ? elementCount(arg) : 0), 0),
  setCartesian: (args) => 2 * elementCount(args[0]) * elementCount(args[1]),
  setPowerset: (args) => 2 ** elementCount(args[0]),
};

type MathFunction = (...args: unknown[]) => unknown;

const withSizeGuard =
  (name: string, fn: MathFunction): MathFunction =>
  (...args) => {
    const count = RESULT_SIZE[name]?.(args) ?? Number.NaN;
    if (!(count <= MAX_RESULT_ELEMENTS)) {
      throw new Error(
        `${name}() would create ${count} elements, which exceeds the limit of ${MAX_RESULT_ELEMENTS} elements`,
      );
    }
    evaluationElements += count;
    if (evaluationElements > MAX_EVALUATION_ELEMENTS) {
      throw new Error(
        `The expression would create ${evaluationElements} elements, which exceeds the limit of ${MAX_EVALUATION_ELEMENTS} elements per evaluation`,
      );
    }
    return fn(...args);
  };

const disabled = (name: string) => () => {
  throw new Error(`Function ${name} is disabled`);
};

const DISABLED_FUNCTIONS = [
  'import',
  'createUnit',
  'reviver',
  'config',
  'evaluate',
  'parse',
  'compile',
  'resolve',
  'simplify',
  'simplifyConstant',
  'simplifyCore',
  'rationalize',
  'derivative',
];

const functions = math as unknown as Record<string, MathFunction>;
// mathjs types declare `expression` as a MathNode; at runtime it holds the parser transforms.
const { transform: transforms } = math.expression as unknown as {
  transform: Record<string, MathFunction | undefined>;
};

// A plain-function override drops the parser transform (1-based `concat` dim,
// end-inclusive `a:b` ranges), so each guarded function carries its own.
math.import(
  Object.fromEntries(
    Object.keys(RESULT_SIZE).map((name) => {
      const transform = transforms[name];
      const guarded = Object.assign(
        withSizeGuard(name, functions[name] as MathFunction),
        transform ? { transform: withSizeGuard(name, transform) } : {},
      );
      return [name, guarded];
    }),
  ),
  { override: true },
);

type SubsetMethod = (this: { size: () => number[] }, ...args: unknown[]) => unknown;
type MatrixClass = { prototype: { subset: SubsetMethod; size: () => number[] } };

// Indexed assignment (`A[i, j] = v`) grows a matrix through the instance's own
// matrix prototypes, which never call the guarded subset function. Both classes
// are created per mathjs instance, so patching them leaves the global mathjs
// instance untouched.
const { DenseMatrix, SparseMatrix } = math as unknown as Record<string, MatrixClass>;
for (const matrixClass of [DenseMatrix, SparseMatrix] as MatrixClass[]) {
  const { prototype } = matrixClass;
  const original = prototype.subset;
  prototype.subset = function (this, ...args) {
    if (args.length >= 2) {
      const size = this.size();
      const maxima = (args[0] as { max: () => unknown[] }).max();
      let count = 1;
      for (let i = 0; i < Math.max(size.length, maxima.length); i++) {
        count *= Math.max(1, size[i] ?? 0, Number(maxima[i] ?? -1) + 1);
      }
      if (!(count <= MAX_RESULT_ELEMENTS)) {
        throw new Error(
          `subset() would create ${count} elements, which exceeds the limit of ${MAX_RESULT_ELEMENTS} elements`,
        );
      }
      evaluationElements += count;
      if (evaluationElements > MAX_EVALUATION_ELEMENTS) {
        throw new Error(
          `The expression would create ${evaluationElements} elements, which exceeds the limit of ${MAX_EVALUATION_ELEMENTS} elements per evaluation`,
        );
      }
    }
    return original.apply(this, args);
  };
}

// Reading `evaluate` builds the parser, and AssignmentNode captures `subset` at
// that moment, so the guards are imported first and the parser disabled after.
const limitedEvaluate = math.evaluate;

math.import(Object.fromEntries(DISABLED_FUNCTIONS.map((name) => [name, disabled(name)])), {
  override: true,
});

const VALID_VAR_NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const RESERVED_NAMES = new Set([...DISABLED_FUNCTIONS, 'chain', 'typed', 'on', 'off', 'emit']);

const performCalculation = (
  expression: string,
  variables?: Record<string, unknown>,
  precision = 16,
): { result: string; formatted: string } => {
  try {
    if (variables) {
      for (const key of Object.keys(variables)) {
        if (!VALID_VAR_NAME.test(key)) {
          throw new Error(`Invalid variable name: ${key}`);
        }
        if (RESERVED_NAMES.has(key)) {
          throw new Error(`Reserved variable name: ${key}`);
        }
      }
    }

    const scope = { ...variables };
    evaluationElements = 0;
    const raw: unknown = limitedEvaluate(expression, scope);
    const result =
      typeof raw === 'object' && raw !== null ? format(raw, { precision }) : String(raw);
    return { result, formatted: result };
  } catch (error) {
    throw new ValidationError(
      `Calculation error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      'expression',
    );
  }
};

export const calculationResolvers = {
  Query: {
    /**
     * Perform a calculation
     */
    calculate: async (
      _parent: unknown,
      args: {
        input: {
          expression: string;
          variables?: Record<string, unknown>;
          precision?: number;
        };
      },
      context: GraphQLContext,
    ) => {
      await enforceCalculateRateLimit(context);
      const input = validate(calculationSchema, args.input);

      const { result, formatted } = performCalculation(
        input.expression,
        input.variables,
        input.precision,
      );

      return {
        input: input.expression,
        result,
        formatted,
        variables: input.variables || {},
        timestamp: new Date(),
      };
    },

    /**
     * Get calculation history for authenticated user
     */
    calculationHistory: async (
      _parent: unknown,
      args: {
        limit?: number;
        offset?: number;
      },
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);

      const limit = Math.max(Math.min(args.limit ?? 50, 200), 1);
      const offset = Math.max(args.offset ?? 0, 0);

      const rows = await context.prisma.calculationHistory.findMany({
        where: { userId: user.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        skip: offset,
        select: {
          id: true,
          userId: true,
          expression: true,
          result: true,
          mode: true,
          latex: true,
          createdAt: true,
        },
      });

      return rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        expression: row.expression,
        result: row.result,
        variables: {},
        timestamp: row.createdAt,
      }));
    },

    /**
     * Cursor-paginated calculation history (Relay-style)
     */
    calculationHistoryConnection: async (
      _parent: unknown,
      args: CursorPaginationArgs,
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);
      const where = { userId: user.id };

      const params = buildCursorParams(args, 200, 50);

      const [items, totalCount] = await Promise.all([
        context.prisma.calculationHistory.findMany({
          where,
          take: params.take,
          skip: params.skip,
          ...(params.cursor ? { cursor: params.cursor } : {}),
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            userId: true,
            expression: true,
            result: true,
            mode: true,
            latex: true,
            createdAt: true,
          },
        }),
        context.prisma.calculationHistory.count({ where }),
      ]);

      // Map rows to the CalculationHistory type shape
      const mapped = items.map((row) => ({
        id: row.id,
        userId: row.userId,
        expression: row.expression,
        result: row.result,
        variables: {},
        timestamp: row.createdAt,
      }));

      return buildConnection(mapped, params, totalCount);
    },

    /**
     * Health check endpoint
     */
    health: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      // Check database connection
      const dbStart = Date.now();
      let dbStatus = 'healthy';
      let dbLatency: number | undefined;
      let dbError: string | undefined;

      try {
        await context.prisma.$queryRaw`SELECT 1`;
        dbLatency = Date.now() - dbStart;
      } catch (error) {
        dbStatus = 'unhealthy';
        dbLatency = Date.now() - dbStart;
        dbError = error instanceof Error ? error.message : 'Unknown error';
      }

      // Check Redis connection
      const redisHealth = await redisHealthCheck();
      const { error: redisError, ...redisPublic } = redisHealth;

      // Raw driver errors name hosts and ports, so only admins see them.
      const isAdmin = context.user?.role === 'ADMIN';

      // Determine overall status:
      // - 'healthy' if DB is healthy and Redis is healthy or unconfigured
      // - 'degraded' if Redis is unhealthy but DB is healthy
      // - 'unhealthy' if DB is down
      const redisOk = redisHealth.status === 'healthy' || redisHealth.status === 'unconfigured';
      const overallStatus =
        dbStatus === 'unhealthy' ? 'unhealthy' : redisOk ? 'healthy' : 'degraded';

      return {
        status: overallStatus,
        timestamp: new Date(),
        database: {
          status: dbStatus,
          latency: dbLatency,
          error: isAdmin ? dbError : undefined,
        },
        redis: { ...redisPublic, error: isAdmin ? redisError : undefined },
        version: packageJson.version,
      };
    },
  },

  Mutation: {
    /**
     * Save calculation to history
     *
     * Evaluates the expression server-side, then persists the entry to the
     * CalculationHistory table so it appears in the user's history across
     * sessions and devices.
     */
    saveCalculation: async (
      _parent: unknown,
      args: {
        input: {
          expression: string;
          variables?: Record<string, unknown>;
          precision?: number;
          mode?: string | null;
          latex?: string | null;
        };
      },
      context: GraphQLContext,
    ) => {
      const user = requireAuth(context);
      const input = validate(calculationSchema, args.input);

      // Evaluate expression server-side so the stored result is authoritative.
      const { result } = performCalculation(input.expression, input.variables, input.precision);

      const mode = input.mode ?? 'approximate';

      const row = await context.prisma.calculationHistory.create({
        data: {
          userId: user.id,
          expression: input.expression,
          result,
          mode,
          ...(input.latex ? { latex: input.latex } : {}),
        },
        select: {
          id: true,
          userId: true,
          expression: true,
          result: true,
          mode: true,
          latex: true,
          createdAt: true,
        },
      });

      return {
        id: row.id,
        userId: row.userId,
        expression: row.expression,
        result: row.result,
        variables: input.variables ?? {},
        timestamp: row.createdAt,
      };
    },

    /**
     * Clear all calculation history for the authenticated user.
     */
    clearCalculationHistory: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      const user = requireAuth(context);

      await context.prisma.calculationHistory.deleteMany({
        where: { userId: user.id },
      });

      return true;
    },
  },
};
