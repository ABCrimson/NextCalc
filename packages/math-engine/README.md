# @nextcalc/math-engine

Core mathematical computation library for NextCalc Pro: expression parsing, symbolic algebra, linear algebra, statistics, graph/game theory, number theory, and more -- all consumed via subpath exports so callers only pull in the modules they need.

## Tech Stack

- **Language:** TypeScript 7 native (the Go-based compiler is the real `typecheck` gate for this package)
- **Numeric backend:** Math.js 15.x for expression parsing/evaluation, with a custom type-safe AST layer on top
- **Arbitrary precision:** WASM scaffolding in `src/wasm/` (Emscripten/MPFR build still pending -- see [docs/ROADMAP.md](../../docs/ROADMAP.md); production **throws** if the module isn't built, no silent float fallback; the mock is test-only)
- **Testing:** Vitest + property-based testing via `fast-check`

> Exact pinned versions: dependencies shared with other workspaces are `catalog:` pins in the [`pnpm-workspace.yaml`](../../pnpm-workspace.yaml) catalog; the rest are pinned in [`package.json`](package.json).

## Module Index

Each row is an importable subpath, e.g. `import { differentiate } from '@nextcalc/math-engine/symbolic'`. The bare package entry point (`@nextcalc/math-engine`) re-exports the most commonly used functions across modules.

| Subpath                | Description                                                                                                                                                                                                           |
| :--------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.` (root)             | Barrel re-export of the most commonly used functions across all modules                                                                                                                                               |
| `./parser`             | Expression tokenizer, AST builder (`NodeType` enum, `createConstantNode()`/`createSymbolNode()`/`createOperatorNode()`), evaluator                                                                                    |
| `./symbolic`           | Symbolic differentiation, integration (15+ rules), simplification, Taylor series, limits                                                                                                                              |
| `./cas`                | Computer algebra system core -- pattern matching, expression simplification                                                                                                                                           |
| `./matrix`             | Linear algebra: multiplication, inverse, eigenvalues, decompositions                                                                                                                                                  |
| `./solver`             | Algebraic + ODE equation solving                                                                                                                                                                                      |
| `./stats`              | Statistics, distributions, regression                                                                                                                                                                                 |
| `./complex`            | Complex number arithmetic (`Complex` class)                                                                                                                                                                           |
| `./units`              | Unit conversion engine (SI + imperial)                                                                                                                                                                                |
| `./fourier`            | FFT, IFFT, spectral analysis, Fourier series -- see [examples/fourier.md](examples/fourier.md)                                                                                                                        |
| `./graph-theory`       | Graph algorithms: MST (Kruskal/Prim), topological sort, SCC (Tarjan/Kosaraju), max flow + min cut, TSP heuristics, coloring, bipartite/cycle checks -- see [examples/graph-theory.md](examples/graph-theory.md)       |
| `./game-theory`        | Nash equilibrium, dominant strategies                                                                                                                                                                                 |
| `./chaos`              | Lorenz attractor, bifurcation maps                                                                                                                                                                                    |
| `./calculus`           | Vector calculus, line/surface integrals                                                                                                                                                                               |
| `./differential`       | Differential equations (ODE/PDE support)                                                                                                                                                                              |
| `./algorithms`         | Sorting, searching, shortest paths (Dijkstra, A*, Bellman-Ford, Floyd-Warshall), PageRank, cryptography (RSA, Miller-Rabin), quantum simulation, ML algorithms                                                        |
| `./knowledge`          | Mathematical knowledge base (formulas, theorems)                                                                                                                                                                      |
| `./problems`           | Practice problem generation                                                                                                                                                                                           |
| `./problems/templates` | Seeded problem-template engine for randomized drill practice                                                                                                                                                          |
| `./equivalence`        | CAS answer-equivalence grading (`checkEquivalence`, `checkGradedAnswer`)                                                                                                                                              |
| `./trace`              | StepTrace -- structured, rule-tagged step-by-step emission (`DISPLAY_RULES`, `limitWithSteps`)                                                                                                                        |
| `./verify`             | Witness: independent checks of engine results, with receipts (`verifyRoots`, `verifyEvaluation`, `verifyGraphSamples`, `verifyRelationSamples`, `verifyDerivative`, `combineVerdict`, the verdict and check id lists) |
| `./intent`             | The Line's input reading and views: `normalizeLineInput`, `classifyInput`, `compileFunction1D`, `viewsFor`                                                                                                            |
| `./prover`             | Logic core + proof search (BFS/DFS/iterative deepening)                                                                                                                                                               |
| `./content`            | Educational content (lessons, LaTeX/Markdown explanations)                                                                                                                                                            |
| `./wasm`               | Arbitrary precision arithmetic (`getWASMManager()`, `getHighPrecision()`) -- scaffolded, no native build yet                                                                                                          |

Two additional source directories, `src/algebra/` and `src/number-theory/`, don't have dedicated subpath exports -- they're consumed through the root entry point and through `./algorithms` respectively.

## Usage Examples

```typescript
import { parse, evaluate, differentiate, simplify } from '@nextcalc/math-engine';

const ast = parse('2 * sin(x) + 3');
const result = evaluate(ast, { variables: { x: Math.PI / 2 } });
// { success: true, value: 5 }

const derivative = simplify(differentiate(parse('x^3 + 2*x^2 + x'), 'x'));
const atTwo = evaluate(derivative, { variables: { x: 2 } });
// 3*x^2 + 4*x + 1 at x = 2 -> { success: true, value: 21 }
```

`evaluate` returns a discriminated `EvaluationResult`: `{ success: true, value }` or `{ success: false, error }`. Variables are bound through `context.variables`.

```typescript
import { kruskal, tarjanSCC, maxFlow } from '@nextcalc/math-engine/graph-theory';
import { dijkstra, pageRank } from '@nextcalc/math-engine/algorithms';
import { fft, fourierSeries } from '@nextcalc/math-engine/fourier';
```

See [examples/fourier.md](examples/fourier.md) and [examples/graph-theory.md](examples/graph-theory.md) for worked, module-specific examples, and [docs/reference/math-engine.md](../../docs/reference/math-engine.md) for the full API reference including AST types, BigInt-safety notes, and performance characteristics.

## Commands

```bash
pnpm --filter @nextcalc/math-engine test       # Vitest
pnpm --filter @nextcalc/math-engine typecheck  # tsc -b (tsconfig.src.json and tsconfig.test.json)
```

Lint and format run once for the whole repository from the root (`pnpm check`, `pnpm format`).

## Type Safety

Production code has zero `as any` -- all AST visitors use the `NodeType` discriminated union with exhaustive `switch`/`case` narrowing. Only test mock files carry `biome-ignore` exceptions for type assertions.
