# Math Engine

`@nextcalc/math-engine` is the core mathematical computation library with 24 subpath export modules.

## Modules

| Module | Import Path | Description |
|:-------|:------------|:------------|
| Parser | `@nextcalc/math-engine/parser` | Expression tokenizer, AST builder, evaluator |
| Symbolic | `@nextcalc/math-engine/symbolic` | Differentiation, integration, simplification, series, limits |
| CAS | `@nextcalc/math-engine/cas` | Computer algebra system core |
| Matrix | `@nextcalc/math-engine/matrix` | Linear algebra, eigenvalues, decompositions |
| Solver | `@nextcalc/math-engine/solver` | Algebraic + ODE equation solving |
| Stats | `@nextcalc/math-engine/stats` | Statistics, distributions, regression |
| Complex | `@nextcalc/math-engine/complex` | Complex number arithmetic |
| Units | `@nextcalc/math-engine/units` | Unit conversion engine |
| Fourier | `@nextcalc/math-engine/fourier` | FFT, IFFT, spectral analysis, Fourier series |
| Graph Theory | `@nextcalc/math-engine/graph-theory` | MST, SCC, coloring, max flow, TSP |
| Algorithms | `@nextcalc/math-engine/algorithms` | Sorting, searching, graph, DP, greedy, string algorithms |
| Game Theory | `@nextcalc/math-engine/game-theory` | Nash equilibrium, dominant strategies |
| Chaos Theory | `@nextcalc/math-engine/chaos` | Lorenz attractor, bifurcation |
| Calculus | `@nextcalc/math-engine/calculus` | Vector calculus, line/surface integrals |
| Differential | `@nextcalc/math-engine/differential` | ODE/PDE support |
| Problems | `@nextcalc/math-engine/problems` | Practice problem generation |
| Templates | `@nextcalc/math-engine/problems/templates` | Seeded problem-template engine for randomized drills |
| Equivalence | `@nextcalc/math-engine/equivalence` | CAS answer-equivalence grading (`checkEquivalence`, `checkGradedAnswer`) |
| Trace | `@nextcalc/math-engine/trace` | StepTrace -- structured, rule-tagged solution steps (`limitWithSteps`) |
| Verify | `@nextcalc/math-engine/verify` | Witness: independent checks of engine results, with receipts (`verifyRoots`, `verifyEvaluation`, `verifyGraphSamples`, `verifyRelationSamples`, `verifyDerivative`, `combineVerdict`) |
| Intent | `@nextcalc/math-engine/intent` | The Line's input reading and views (`normalizeLineInput`, `classifyInput`, `compileFunction1D`, `viewsFor`) |
| Prover | `@nextcalc/math-engine/prover` | Logic core + proof search |
| Knowledge | `@nextcalc/math-engine/knowledge` | Mathematical knowledge base |
| Content | `@nextcalc/math-engine/content` | Educational content, LaTeX/Markdown |
| WASM | `@nextcalc/math-engine/wasm` | Arbitrary precision (scaffolded: the loader throws until the WASM build exists; the JS mock is test-only) |

## Usage Examples

### Expression Parsing

```typescript
import { parse, evaluate } from '@nextcalc/math-engine';

const ast = parse('2 * sin(x) + 3');
const result = evaluate(ast, { variables: { x: Math.PI / 2 } });
// { success: true, value: 5 }
```

`evaluate` returns an `EvaluationResult`: `{ success: true, value: number | bigint | string }` or `{ success: false, error: EvaluationError }`. Variables are bound through `context.variables`.

### Symbolic Differentiation

```typescript
import { parse, evaluate, differentiate, simplify } from '@nextcalc/math-engine';

const expr = parse('x^3 + 2*x^2 + x');
const derivative = differentiate(expr, 'x');
const simplified = simplify(derivative);
const atTwo = evaluate(simplified, { variables: { x: 2 } });
// simplified is the AST of 3*x^2 + 4*x + 1; at x = 2 -> { success: true, value: 21 }
```

### Symbolic Integration

```typescript
import { parse, evaluate, integrate } from '@nextcalc/math-engine';

const antiderivative = integrate(parse('x * ln(x)'), 'x');
const atOne = evaluate(antiderivative, { variables: { x: 1 } });
// x^2/2 * ln(x) - x^2/4 (no constant of integration); at x = 1 -> { success: true, value: -0.25 }
```

### Taylor Series

```typescript
import { parse, evaluate, taylorSeries } from '@nextcalc/math-engine';

const series = taylorSeries(parse('sin(x)'), 'x', { center: 0, terms: 6 });
// series.polynomial is x - x^3/6 + x^5/120; series.terms holds the three non-zero terms
const atOne = evaluate(series.polynomial, { variables: { x: 1 } });
// { success: true, value: 0.8416666666666667 }
```

`taylorSeries` returns a `SeriesResult` (`terms`, `polynomial`, `latex`, optional `remainder`, `radiusOfConvergence` and `steps`). `terms: n` expands through degree `n - 1`.

### Graph Algorithms

Two graph shapes exist. Shortest paths (`dijkstra`, `bellmanFord`, ...) take the adjacency map built by `createGraph(edges, directed)` from an edge list of `{ from, to, weight }`. Graph-theory algorithms (`kruskal`, `tarjanSCC`, `maxFlow`, ...) take `{ vertices, edges: [from, to, weight][] }`. `pageRank` takes an adjacency list (`graph[i]` lists the vertices `i` links to).

```typescript
import { createGraph, dijkstra, kruskal, pageRank } from '@nextcalc/math-engine';

const shortest = dijkstra(
  createGraph([
    { from: 0, to: 1, weight: 4 },
    { from: 0, to: 2, weight: 1 },
    { from: 2, to: 1, weight: 2 },
  ]),
  0,
  1,
);
// shortest.path = [0, 2, 1], shortest.distance = 3

const mst = kruskal({
  vertices: 3,
  edges: [
    [0, 1, 4],
    [0, 2, 1],
    [2, 1, 2],
  ],
});
// mst.totalWeight = 3, mst.isConnected = true

const ranks = pageRank([[1, 2], [2], [0]]);
// ranks.ranks sums to 1, ranks.converged = true
```

### Number Theory

```typescript
import { isPrime, millerRabin, primeFactorize, modPow, crt } from '@nextcalc/math-engine';

isPrime(104729); // true
millerRabin(104729); // true
primeFactorize(360); // PrimeFactorization { factors: Map { 2 => 3, 3 => 2, 5 => 1 }, n: 360 }
modPow(2, 10, 1000); // 24
```

### Theorem Prover

```typescript
import { atom, implies, isTautology, NDProofBuilder } from '@nextcalc/math-engine';

const p = atom('P');
const q = atom('Q');
const formula = implies(implies(p, q), implies(p, q));
isTautology(formula); // true
```

## AST Types

The parser produces an AST using these node types (from `NodeType` enum):

- `ConstantNode` - Numeric literals
- `SymbolNode` - Variables
- `OperatorNode` - Binary operators (+, -, *, /, ^)
- `FunctionNode` - Function calls (sin, cos, ln, etc.)

Use builder functions: `createConstantNode()`, `createSymbolNode()`, `createOperatorNode()`.

## BigInt Safety

Since v1.1.0, `modPow` and `lucasLehmer` expose `number` signatures (`modPow(base, exp, m): number`, `lucasLehmer(p): boolean`) while computing internally with BigInt to prevent integer overflow. `randomBigIntBelow(max)` lives in `packages/math-engine/src/algorithms/crypto/bigint.ts`: it samples uniformly from `[0, max)` without unsafe `Number(bigint)` conversions, is shared by `rsa.ts` and the zero-knowledge-proof module (`zero-knowledge-proofs.ts`), and throws `RangeError` for `max <= 0n`. For bigint operands, `modPowBig(base, exponent, modulus)` in `number-theory/modular.ts` computes modular powers (a negative exponent uses the modular inverse).

## Performance

Key algorithms are optimized with typed arrays and efficient data structures:

- **Sieve of Eratosthenes** uses `Uint8Array` for O(n) memory with cache-friendly sequential access
- **PageRank** uses `Float64Array` for cache-friendly iteration over rank vectors
- **Tarjan SCC** uses an iterative DFS stack (no recursion) to avoid stack overflow on large graphs
- **Topological sort (Kahn)** uses an index pointer instead of `Array.shift()` for O(V+E) instead of O(V^2)
- **Math.min/max** on large arrays replaced with `.reduce()` to prevent call stack limits

## Type Safety

Production code has zero `as any` -- all AST visitors use proper discriminated union types via the `NodeType` enum. Type narrowing is enforced through `switch`/`case` on `node.type`, ensuring exhaustive handling of all AST node variants. Only test mock files contain `biome-ignore` exceptions for type assertions.
