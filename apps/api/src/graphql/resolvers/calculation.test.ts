/**
 * Calculation resolver hardening tests: the anonymous `calculate` query runs on
 * a limited mathjs instance (no shared-state mutation, no parser escape hatches,
 * element caps on allocating functions), and `health` reveals raw dependency
 * errors only to admins.
 */

import { evaluate } from 'mathjs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/cache', () => ({
  redisHealthCheck: vi
    .fn()
    .mockResolvedValue({ status: 'unhealthy', error: 'ECONNREFUSED 10.0.0.7:6379' }),
}));

import type { GraphQLContext } from '../../lib/context';
import { calculationResolvers, MAX_RESULT_ELEMENTS } from './calculation';

const user = (role: 'USER' | 'ADMIN') =>
  ({ id: `${role.toLowerCase()}1`, role }) as unknown as NonNullable<GraphQLContext['user']>;

function context(userValue: GraphQLContext['user'], queryRaw?: () => Promise<unknown>) {
  return {
    user: userValue,
    prisma: { $queryRaw: vi.fn(queryRaw ?? (() => Promise.resolve([{ '?column?': 1 }]))) },
    loaders: {},
    req: { headers: {} },
  } as unknown as GraphQLContext;
}

const calculate = (expression: string) =>
  calculationResolvers.Query.calculate(null, { input: { expression } }, context(null));

describe('Query.calculate on the limited mathjs instance', () => {
  it('still evaluates ordinary expressions, matrices and linear algebra', async () => {
    expect((await calculate('2 + 3 * 4')).result).toBe('14');
    expect((await calculate('det([[1, 2], [3, 4]])')).result).toBe('-2');
    expect((await calculate('inv([[1, 2], [3, 4]])')).result).toBe('[[-2, 1], [1.5, -0.5]]');
    expect((await calculate('size(zeros(3, 4))')).result).toBe('[3, 4]');
    expect((await calculate('sum(1:100)')).result).toBe('5050');
    expect((await calculate('size(kron(ones(2, 2), ones(3, 3)))')).result).toBe('[6, 6]');
    expect((await calculate('5 cm to mm')).result).toBe('50 mm');
  });

  it.each([
    'createUnit("zzqfoo")',
    'import({ zzqbar: 1 }, { override: true })',
    'evaluate("1 + 1")',
    'parse("1 + 1")',
    'compile("1 + 1")',
    'simplify("x + x")',
    'derivative("x^2", "x")',
    'resolve(parse("x"), {})',
    'config({ number: "BigNumber" })',
  ])('rejects %s', async (expression) => {
    await expect(calculate(expression)).rejects.toThrow('Calculation error');
  });

  it('cannot mutate state shared with later requests or the global mathjs instance', async () => {
    await expect(calculate('createUnit("zzqshared")')).rejects.toThrow('Calculation error');
    await expect(calculate('2 zzqshared')).rejects.toThrow('Calculation error');
    expect(() => evaluate('2 zzqshared')).toThrow();
    expect((await calculate('1 / 3')).result).toBe(String(1 / 3));
  });

  it.each([
    `zeros(400, 400)`,
    `ones([400, 400])`,
    `identity(400)`,
    `random([400, 400])`,
    `randomInt([400, 400], 0, 9)`,
    `range(0, 200000)`,
    `0:200000`,
    `resize([1], [400, 400])`,
    `matrixFromFunction([400, 400], f(i) = 1)`,
    `kron(ones(400), ones(400))`,
    `diag(ones(400))`,
    `concat(ones(60000), ones(60000))`,
    `setCartesian(1:400, 1:400)`,
    `setPowerset(1:18)`,
    `diag(ones(10), 20000)`,
    `zeros(2000, 2000, 0)`,
    `resize([1], [400, 400, 0])`,
    `subset([1], index(400, 400), 1)`,
    `x = [1]; x[400, 400] = 1`,
    `x = [1]; x[3000, 3000] = 1`,
    `pickRandom(1:10, 200000)`,
  ])(
    'rejects %s because its result exceeds the element cap before allocating',
    async (expression) => {
      await expect(calculate(expression)).rejects.toThrow(/exceeds .* elements/);
    },
  );

  it('accepts an allocation exactly at the element cap', async () => {
    const atCap = `size(zeros(${MAX_RESULT_ELEMENTS}, 1)) == [${MAX_RESULT_ELEMENTS}, 1]`;
    expect((await calculate(atCap)).result).toBe('[true, true]');
    await expect(calculate(`zeros(${MAX_RESULT_ELEMENTS + 1}, 1)`)).rejects.toThrow(/exceeds/);
  });

  it('leaves the global mathjs instance unpatched', () => {
    expect(evaluate('size(subset([1], index(1000, 1000), 1))')).toEqual([1000, 1000]);
  });

  // Known gap, kept visible: 400 calls of 400 elements stay under the
  // per-evaluation budget.
  it.fails.each([`map(1:400, f(i) = ones(400))`])('does not yet reject %s', async (expression) => {
    await expect(calculate(expression)).rejects.toThrow(/exceeds/);
  });

  it('keeps small indexed assignments, subsets, diagonals and random picks working', async () => {
    expect((await calculate('x = [1, 2]; x[3] = 7; x')).result).toBe('[[1, 2, 7]]');
    expect((await calculate('subset([1, 2], index(3), 9)')).result).toBe('[1, 2, 9]');
    expect((await calculate('subset("ab", index(3), "c")')).result).toBe('abc');
    expect((await calculate('size(diag([1, 2], 3))')).result).toBe('[2, 5]');
    expect((await calculate('size(pickRandom(1:10, 5))')).result).toBe('[5]');
  });

  it('caps the elements one evaluation allocates across all guarded calls', async () => {
    const perCall = MAX_RESULT_ELEMENTS - 10_000;
    const calls = Math.ceil((10 * MAX_RESULT_ELEMENTS) / perCall) + 1;
    await expect(calculate(`map(1:${calls}, f(i) = size(ones(${perCall})))`)).rejects.toThrow(
      /exceeds/,
    );
    expect((await calculate(`size(ones(${perCall}))`)).result).toBe(`[${perCall}]`);
  });
});

describe('Query.health error disclosure', () => {
  const dbDown = () => Promise.reject(new Error('connect ECONNREFUSED db.internal:5432'));

  it.each([
    ['anonymous', null],
    ['a regular user', user('USER')],
  ])('hides raw database and redis errors from %s', async (_label, userValue) => {
    const result = await calculationResolvers.Query.health(null, {}, context(userValue, dbDown));
    expect(result.status).toBe('unhealthy');
    expect(result.database.status).toBe('unhealthy');
    expect(result.database.error).toBeUndefined();
    expect(result.redis.status).toBe('unhealthy');
    expect(result.redis.error).toBeUndefined();
  });

  it('shows raw database and redis errors to an admin', async () => {
    const result = await calculationResolvers.Query.health(
      null,
      {},
      context(user('ADMIN'), dbDown),
    );
    expect(result.database.error).toBe('connect ECONNREFUSED db.internal:5432');
    expect(result.redis.error).toBe('ECONNREFUSED 10.0.0.7:6379');
  });

  it('reports the api package version, not the npm_package_version fallback', async () => {
    const { default: pkg } = await import('../../../package.json', { with: { type: 'json' } });
    const saved = process.env['npm_package_version'];
    delete process.env['npm_package_version'];
    try {
      const result = await calculationResolvers.Query.health(null, {}, context(null));
      expect(result.version).toBe(pkg.version);
    } finally {
      if (saved !== undefined) process.env['npm_package_version'] = saved;
    }
  });
});
