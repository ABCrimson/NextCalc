/**
 * Game Theory Algorithms
 *
 * Comprehensive implementation of game-theoretic concepts:
 * - Normal form games
 * - Nash equilibrium computation
 * - Dominant strategy elimination
 * - Minimax algorithm for zero-sum games
 * - Game tree analysis
 * - Evolutionary game theory
 *
 * @module game-theory
 *
 * @example
 * ```typescript
 * // Define a game (Prisoner's Dilemma)
 * const game = new NormalFormGame(
 *   [[-1, -1], [-3, 0]],
 *   [[-1, -1], [0, -3]]
 * );
 *
 * // Find Nash equilibrium
 * const equilibria = game.findNashEquilibria();
 *
 * // Minimax for zero-sum game
 * const minimax = new MinimaxSolver();
 * const value = minimax.solve(gameTree, depth); // minimax value of payoffs[0]
 * const best = minimax.findBestMove(gameTree, depth); // { action, value } or null
 * ```
 */

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

/**
 * Payoff matrix type (rows × columns)
 */
export type PayoffMatrix = ReadonlyArray<ReadonlyArray<number>>;

/**
 * Mixed strategy (probability distribution over actions)
 */
export type MixedStrategy = ReadonlyArray<number>;

/**
 * Pure strategy (single action index)
 */
export type PureStrategy = number;

/**
 * Strategy profile (one strategy per player)
 */
export type StrategyProfile = ReadonlyArray<PureStrategy | MixedStrategy>;

/**
 * Nash equilibrium result
 */
export interface NashEquilibrium {
  /** Strategy for each player */
  readonly strategies: StrategyProfile;
  /** Expected payoff for each player */
  readonly payoffs: ReadonlyArray<number>;
  /** Whether this is a pure strategy equilibrium */
  readonly isPure: boolean;
  /** Confidence/stability measure */
  readonly stability: number;
}

/**
 * Game tree node
 */
export interface GameNode {
  /** Current player (0, 1, or -1 for terminal) */
  readonly player: number;
  /** Available actions */
  readonly actions: ReadonlyArray<string>;
  /** Child nodes for each action */
  readonly children?: ReadonlyArray<GameNode>;
  /** Payoffs if terminal node */
  readonly payoffs?: ReadonlyArray<number>;
  /** Node value (for minimax) */
  value?: number;
}

/**
 * Evolutionary strategy
 */
export interface EvolutionaryStrategy {
  /** Strategy type name */
  readonly type: string;
  /** Fitness value */
  readonly fitness: number;
  /** Population proportion */
  readonly proportion: number;
  /** Strategy mix played by the whole population; present only for a mixed ESS */
  readonly population?: MixedStrategy;
}

// ============================================================================
// NORMAL FORM GAMES
// ============================================================================

/** Support probabilities at or below this are treated as zero (the profile has a smaller support). */
const PROBABILITY_EPSILON = 1e-12;

/** All k-element subsets of {0, …, n-1}, each in increasing order. */
function subsetsOfSize(n: number, k: number): number[][] {
  const result: number[][] = [];
  const current: number[] = [];
  const extend = (start: number): void => {
    if (current.length === k) {
      result.push([...current]);
      return;
    }
    for (let i = start; i <= n - (k - current.length); i++) {
      current.push(i);
      extend(i + 1);
      current.pop();
    }
  };
  extend(0);
  return result;
}

/**
 * Solve the indifference system of one support pair.
 *
 * `payoff[r][c]` is a player's payoff for its support action r against the opponent's support
 * action c. Finds the opponent mix x (Σ x = 1) that equalises all r at a common value w:
 * Σ_c payoff[r][c] x_c = w. Gaussian elimination with partial pivoting on the (k+1)x(k+1)
 * system; returns null when it is singular (a degenerate game with no unique solution).
 */
function solveIndifference(
  payoff: ReadonlyArray<ReadonlyArray<number>>,
): { probs: number[]; value: number } | null {
  const k = payoff.length;
  const size = k + 1;
  // Unknowns x_0 … x_{k-1}, w; augmented column at index `size`
  // The w column and the normalisation row are scaled by the payoff magnitude so every entry is
  // comparable to the payoffs; the value is unscaled after elimination.
  const scale = Math.max(1, ...payoff.flat().map(Math.abs));
  const system: number[][] = payoff.map((row) => [...row, -scale, 0]);
  system.push([...Array<number>(k).fill(scale), 0, scale]);

  for (let col = 0; col < size; col++) {
    let pivot = col;
    for (let r = col + 1; r < size; r++) {
      if (Math.abs(system[r]![col]!) > Math.abs(system[pivot]![col]!)) pivot = r;
    }
    if (Math.abs(system[pivot]![col]!) < 1e-12 * scale) return null;
    [system[col], system[pivot]] = [system[pivot]!, system[col]!];

    const pivotRow = system[col]!;
    for (let r = 0; r < size; r++) {
      if (r === col) continue;
      const row = system[r]!;
      const factor = row[col]! / pivotRow[col]!;
      if (factor === 0) continue;
      for (let c = col; c <= size; c++) row[c] = row[c]! - factor * pivotRow[c]!;
    }
  }

  const solution = system.map((row, r) => row[size]! / row[r]!);
  return { probs: solution.slice(0, k), value: solution[k]! * scale };
}

/**
 * Normal form (strategic form) game
 */
export class NormalFormGame {
  private readonly payoffs: ReadonlyArray<PayoffMatrix>;
  private readonly numActions: ReadonlyArray<number>;

  /**
   * Create a normal form game
   *
   * Every payoff matrix is indexed `[rowPlayerAction][columnPlayerAction]`, so all
   * matrices share one rectangular m x n shape: m row-player actions, n column-player actions.
   *
   * @param payoffs - Payoff matrices for each player (2-player game)
   * @throws Error if a matrix is ragged or the matrices differ in shape
   */
  constructor(...payoffs: PayoffMatrix[]) {
    const rows = payoffs[0]?.length ?? 0;
    const cols = payoffs[0]?.[0]?.length ?? 0;
    for (const matrix of payoffs) {
      if (matrix.length !== rows || matrix.some((row) => row.length !== cols)) {
        throw new Error(
          `NormalFormGame: every payoff matrix must be ${rows}x${cols} (rows: row player, columns: column player)`,
        );
      }
    }

    this.payoffs = payoffs;
    this.numActions = [rows, cols];
  }

  /**
   * Get payoff for a strategy profile
   */
  getPayoff(strategies: StrategyProfile, player: number): number {
    const payoffMatrix = this.payoffs[player];
    if (!payoffMatrix) return 0;

    const strategy1 = strategies[0];
    const strategy2 = strategies[1];

    if (typeof strategy1 === 'number' && typeof strategy2 === 'number') {
      // Pure strategies
      return payoffMatrix[strategy1]?.[strategy2] ?? 0;
    }

    // Mixed strategies: a pure index becomes its one-hot probability vector
    const toMixed = (
      strategy: PureStrategy | MixedStrategy | undefined,
      count: number,
    ): ReadonlyArray<number> =>
      typeof strategy === 'number'
        ? Array.from({ length: count }, (_, k) => (k === strategy ? 1 : 0))
        : (strategy ?? []);

    let expectedPayoff = 0;
    const mixed1 = toMixed(strategy1, this.numActions[0]!);
    const mixed2 = toMixed(strategy2, this.numActions[1]!);

    for (let i = 0; i < payoffMatrix.length; i++) {
      for (let j = 0; j < (payoffMatrix[i]?.length ?? 0); j++) {
        const prob = (mixed1[i] ?? 0) * (mixed2[j] ?? 0);
        const payoff = payoffMatrix[i]?.[j] ?? 0;
        expectedPayoff += prob * payoff;
      }
    }

    return expectedPayoff;
  }

  /**
   * Find all pure strategy Nash equilibria
   */
  findPureNashEquilibria(): Array<NashEquilibrium> {
    const equilibria: Array<NashEquilibrium> = [];

    for (let i = 0; i < this.numActions[0]!; i++) {
      for (let j = 0; j < this.numActions[1]!; j++) {
        if (this.isPureNashEquilibrium([i, j])) {
          const payoffs = this.payoffs.map((_, player) => this.getPayoff([i, j], player));

          equilibria.push({
            strategies: [i, j],
            payoffs,
            isPure: true,
            stability: 1.0,
          });
        }
      }
    }

    return equilibria;
  }

  /**
   * Check if a pure strategy profile is a Nash equilibrium
   */
  private isPureNashEquilibrium(profile: [number, number]): boolean {
    const [s1, s2] = profile;

    // Check if player 1 can improve by deviating
    for (let i = 0; i < this.numActions[0]!; i++) {
      if (i !== s1) {
        const currentPayoff = this.getPayoff([s1, s2], 0);
        const deviationPayoff = this.getPayoff([i, s2], 0);
        if (deviationPayoff > currentPayoff) {
          return false;
        }
      }
    }

    // Check if player 2 can improve by deviating
    for (let j = 0; j < this.numActions[1]!; j++) {
      if (j !== s2) {
        const currentPayoff = this.getPayoff([s1, s2], 1);
        const deviationPayoff = this.getPayoff([s1, j], 1);
        if (deviationPayoff > currentPayoff) {
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Find the first strictly mixed Nash equilibrium (see `findMixedNashEquilibria`), or null.
   */
  findMixedNashEquilibrium(): NashEquilibrium | null {
    return this.findMixedNashEquilibria()[0] ?? null;
  }

  /**
   * Find the strictly mixed Nash equilibria by support enumeration (any m x n game).
   *
   * For every pair of supports I (row actions) and J (column actions) with |I| = |J| = k ≥ 2,
   * solve the indifference equations: the column mix q on J makes the row player indifferent
   * across I, and the row mix p on I makes the column player indifferent across J. A solution
   * is kept when every support probability is strictly positive and no action outside the
   * support pays more. This finds every mixed equilibrium of a nondegenerate game. Equilibria
   * of a degenerate game that need unequal support sizes, or that form a continuum (singular
   * indifference system), are not reported. Profiles with a support of size 1 are pure and
   * come from `findPureNashEquilibria`. Cost grows as C(m, k)·C(n, k) systems of size k + 1.
   */
  findMixedNashEquilibria(): Array<NashEquilibrium> {
    const [m, n] = [this.numActions[0]!, this.numActions[1]!];
    const a = this.payoffs[0];
    const b = this.payoffs[1];
    if (!a || !b) return [];

    const scale = Math.max(1, ...a.flat().map(Math.abs), ...b.flat().map(Math.abs));
    const tolerance = 1e-9 * scale;
    const equilibria: Array<NashEquilibrium> = [];

    for (let k = 2; k <= Math.min(m, n); k++) {
      for (const rows of subsetsOfSize(m, k)) {
        for (const cols of subsetsOfSize(n, k)) {
          // q on cols: Σ_j A[i][j] q_j = u for i in rows, Σ q_j = 1
          const q = solveIndifference(rows.map((i) => cols.map((j) => a[i]![j]!)));
          // p on rows: Σ_i B[i][j] p_i = v for j in cols, Σ p_i = 1
          const p = solveIndifference(cols.map((j) => rows.map((i) => b[i]![j]!)));
          if (!q || !p) continue;
          if (q.probs.some((x) => x <= PROBABILITY_EPSILON)) continue;
          if (p.probs.some((x) => x <= PROBABILITY_EPSILON)) continue;

          const rowMix = Array<number>(m).fill(0);
          rows.forEach((i, idx) => {
            rowMix[i] = p.probs[idx]!;
          });
          const colMix = Array<number>(n).fill(0);
          cols.forEach((j, idx) => {
            colMix[j] = q.probs[idx]!;
          });

          // No row outside the support may beat u; no column outside may beat v
          const rowPays = (i: number) => colMix.reduce((sum, qj, j) => sum + a[i]![j]! * qj, 0);
          const colPays = (j: number) => rowMix.reduce((sum, pi, i) => sum + b[i]![j]! * pi, 0);
          let bestResponse = true;
          for (let i = 0; i < m && bestResponse; i++) {
            if (!rows.includes(i) && rowPays(i) > q.value + tolerance) bestResponse = false;
          }
          for (let j = 0; j < n && bestResponse; j++) {
            if (!cols.includes(j) && colPays(j) > p.value + tolerance) bestResponse = false;
          }
          if (!bestResponse) continue;

          equilibria.push({
            strategies: [rowMix, colMix],
            payoffs: [q.value, p.value],
            isPure: false,
            // Rough stability measure: 2·min over players of (smallest support probability · k);
            // 2 for the uniform mix
            stability: 2 * k * Math.min(...p.probs, ...q.probs),
          });
        }
      }
    }

    return equilibria;
  }

  /**
   * Find all Nash equilibria: pure ones first, then strictly mixed ones (support enumeration)
   */
  findNashEquilibria(): Array<NashEquilibrium> {
    return [...this.findPureNashEquilibria(), ...this.findMixedNashEquilibria()];
  }

  /**
   * Eliminate strictly dominated strategies (iterated, pure-strategy dominance)
   *
   * `eliminated` lists strategies in removal order by their index in this (original) game.
   */
  eliminateDominatedStrategies(): {
    game: NormalFormGame;
    eliminated: Array<{ player: number; strategy: number }>;
    reducedPayoffA: PayoffMatrix;
    reducedPayoffB: PayoffMatrix;
  } {
    const eliminated: Array<{ player: number; strategy: number }> = [];
    let currentGame: NormalFormGame = this;
    // Original indices of the strategies still present, per player
    const remaining = this.numActions.map((count) => Array.from({ length: count }, (_, i) => i));
    let changed = true;

    while (changed) {
      changed = false;

      for (const player of [0, 1]) {
        for (let s = 0; s < currentGame.numActions[player]!; s++) {
          if (currentGame.isStrictlyDominated(player, s)) {
            const [original] = remaining[player]!.splice(s, 1);
            eliminated.push({ player, strategy: original! });
            currentGame = currentGame.removeStrategy(player, s);
            changed = true;
            break;
          }
        }
        if (changed) break;
      }
    }

    return {
      game: currentGame,
      eliminated,
      reducedPayoffA: currentGame.payoffs[0] ?? [],
      reducedPayoffB: currentGame.payoffs[1] ?? [],
    };
  }

  /**
   * Check if a strategy is strictly dominated
   */
  private isStrictlyDominated(player: number, strategy: number): boolean {
    const payoffMatrix = this.payoffs[player];
    if (!payoffMatrix) return false;

    const otherPlayer = 1 - player;

    // Check against each other strategy
    for (let other = 0; other < this.numActions[player]!; other++) {
      if (other === strategy) continue;

      let dominates = true;

      // Check all possible opponent strategies
      for (let opp = 0; opp < this.numActions[otherPlayer]!; opp++) {
        const profile1 = player === 0 ? [strategy, opp] : [opp, strategy];
        const profile2 = player === 0 ? [other, opp] : [opp, other];

        const payoff1 = this.getPayoff(profile1 as [number, number], player);
        const payoff2 = this.getPayoff(profile2 as [number, number], player);

        if (payoff1 >= payoff2) {
          dominates = false;
          break;
        }
      }

      if (dominates) return true;
    }

    return false;
  }

  /**
   * Remove a strategy from the game: a row (player 0) or a column (player 1) of every matrix
   */
  private removeStrategy(player: number, strategy: number): NormalFormGame {
    const newPayoffs = this.payoffs.map((matrix) =>
      player === 0
        ? matrix.filter((_, i) => i !== strategy)
        : matrix.map((row) => row.filter((_, j) => j !== strategy)),
    );

    return new NormalFormGame(...newPayoffs);
  }
}

// ============================================================================
// MINIMAX ALGORITHM
// ============================================================================

/**
 * Options for {@link MinimaxSolver}
 */
export interface MinimaxOptions {
  /** Static evaluation of payoffs[0] at a non-terminal node when the depth limit is reached */
  readonly evaluate?: (node: GameNode) => number;
}

/**
 * Minimax solver for two-player zero-sum games.
 *
 * Player 0 maximises `payoffs[0]` and player 1 minimises it; the turn order comes from
 * `GameNode.player`.
 */
export class MinimaxSolver {
  /**
   * Value of a game tree under optimal play (alpha-beta pruned).
   *
   * @param node - Root of the game tree
   * @param depth - Search depth, a non-negative integer
   * @param options - `evaluate` scores non-terminal nodes at the depth limit
   * @returns The minimax value of `payoffs[0]`
   * @throws RangeError for an invalid depth, a malformed node, or a non-terminal node at the
   * depth limit when `options.evaluate` is missing
   */
  solve(node: GameNode, depth: number, options?: MinimaxOptions): number {
    assertDepth(depth);
    return this.search(node, depth, -Infinity, Infinity, options?.evaluate);
  }

  /**
   * Best move from a position: the maximising action for player 0, the minimising one for player 1.
   *
   * @returns `null` for a terminal node
   * @throws RangeError for an invalid depth, a malformed node, or `depth` 0 at a non-terminal node
   */
  findBestMove(
    node: GameNode,
    depth: number,
    options?: MinimaxOptions,
  ): {
    action: string;
    value: number;
  } | null {
    assertDepth(depth);
    if (node.player === -1) {
      return null;
    }

    const children = checkedChildren(node);
    if (depth === 0) {
      throw new RangeError('depth must be at least 1 to choose a move');
    }

    const maximizing = node.player === 0;
    let bestValue = maximizing ? -Infinity : Infinity;
    let bestIndex = 0;

    for (let i = 0; i < children.length; i++) {
      const value = this.search(children[i]!, depth - 1, -Infinity, Infinity, options?.evaluate);

      if (maximizing ? value > bestValue : value < bestValue) {
        bestValue = value;
        bestIndex = i;
      }
    }

    return { action: node.actions[bestIndex]!, value: bestValue };
  }

  private search(
    node: GameNode,
    depth: number,
    alpha: number,
    beta: number,
    evaluate: ((node: GameNode) => number) | undefined,
  ): number {
    if (node.player === -1) {
      const payoff = node.payoffs?.[0];
      if (payoff === undefined) {
        throw new RangeError('terminal node has no payoffs');
      }
      return payoff;
    }

    const children = checkedChildren(node);

    if (depth === 0) {
      if (evaluate === undefined) {
        throw new RangeError('depth limit reached at a non-terminal node; pass evaluate');
      }
      return evaluate(node);
    }

    if (node.player === 0) {
      let best = -Infinity;

      for (const child of children) {
        best = Math.max(best, this.search(child, depth - 1, alpha, beta, evaluate));
        alpha = Math.max(alpha, best);

        if (beta <= alpha) {
          break; // Beta cutoff
        }
      }

      return best;
    }

    let best = Infinity;

    for (const child of children) {
      best = Math.min(best, this.search(child, depth - 1, alpha, beta, evaluate));
      beta = Math.min(beta, best);

      if (beta <= alpha) {
        break; // Alpha cutoff
      }
    }

    return best;
  }
}

function assertDepth(depth: number): void {
  if (!Number.isInteger(depth) || depth < 0) {
    throw new RangeError(`depth must be a non-negative integer, got ${depth}`);
  }
}

/** Children of a non-terminal node, validated against its player and actions */
function checkedChildren(node: GameNode): ReadonlyArray<GameNode> {
  if (node.player !== 0 && node.player !== 1) {
    throw new RangeError(`player must be 0, 1 or -1, got ${node.player}`);
  }
  const children = node.children;
  if (children === undefined || children.length === 0) {
    throw new RangeError('non-terminal node has no children');
  }
  if (children.length !== node.actions.length) {
    throw new RangeError(
      `non-terminal node has ${children.length} children for ${node.actions.length} actions`,
    );
  }
  return children;
}

// ============================================================================
// EVOLUTIONARY GAME THEORY
// ============================================================================

/**
 * Evolutionary game dynamics
 */
export class EvolutionaryGameDynamics {
  private readonly payoffMatrix: PayoffMatrix;
  private readonly strategies: Array<string>;

  constructor(payoffMatrix: PayoffMatrix, strategies: Array<string>) {
    this.payoffMatrix = payoffMatrix;
    this.strategies = strategies;
  }

  /**
   * Compute fitness for a strategy given population distribution
   */
  computeFitness(strategy: number, population: MixedStrategy): number {
    let fitness = 0;

    for (let j = 0; j < population.length; j++) {
      const payoff = this.payoffMatrix[strategy]?.[j] ?? 0;
      const proportion = population[j] ?? 0;
      fitness += payoff * proportion;
    }

    return fitness;
  }

  /**
   * Find an evolutionarily stable strategy (ESS) of the symmetric game.
   *
   * Pure strategies are tested first with the Maynard Smith conditions. If none is an
   * ESS, interior mixed candidates are tested over every support of two or more
   * strategies (up to 12 strategies): the candidate p equalises the payoff v on its
   * support, earns strictly less than v outside it, and the symmetrised payoff matrix
   * is negative definite on the tangent space of the support (Haigh/Bishop-Cannings).
   *
   * @returns The ESS (`population` set for a mixed one) or null if none is found
   */
  findESS(): EvolutionaryStrategy | null {
    const n = this.strategies.length;

    // Check each pure strategy
    for (let i = 0; i < n; i++) {
      if (this.isESS(i)) {
        const population = Array(n).fill(0);
        population[i] = 1;

        return {
          type: this.strategies[i]!,
          fitness: this.computeFitness(i, population),
          proportion: 1.0,
        };
      }
    }

    return this.findMixedESS();
  }

  /**
   * Search interior mixed ESS candidates over all supports of size >= 2.
   */
  private findMixedESS(): EvolutionaryStrategy | null {
    const n = this.strategies.length;
    if (n < 2 || n > 12) return null;
    const eps = 1e-9;
    const a = (i: number, j: number): number => this.payoffMatrix[i]?.[j] ?? 0;

    for (let mask = 3; mask < 1 << n; mask++) {
      const support: number[] = [];
      for (let i = 0; i < n; i++) if (mask & (1 << i)) support.push(i);
      const m = support.length;
      if (m < 2) continue;

      // Solve A_S p - v·1 = 0, 1ᵀp = 1 for (p, v)
      const sys: number[][] = [];
      for (let r = 0; r < m; r++) {
        const row = support.map((j) => a(support[r]!, j));
        row.push(-1, 0);
        sys.push(row);
      }
      sys.push([...Array<number>(m).fill(1), 0, 1]);
      const sol = solveLinear(sys);
      if (!sol) continue;

      const p = sol.slice(0, m);
      const v = sol[m]!;
      if (p.some((x) => !(x > eps))) continue;

      // Strategies outside the support must do strictly worse than v
      const full = Array<number>(n).fill(0);
      support.forEach((j, k) => {
        full[j] = p[k]!;
      });
      let outsideOk = true;
      for (let j = 0; j < n && outsideOk; j++) {
        if (!(mask & (1 << j)) && !(this.computeFitness(j, full) < v - eps)) outsideOk = false;
      }
      if (!outsideOk) continue;

      // Negative definiteness of the symmetrised matrix on {x : Σx = 0} over the support
      const tangent = m - 1;
      const proj: number[][] = [];
      for (let r = 0; r < tangent; r++) {
        const row: number[] = [];
        for (let c = 0; c < tangent; c++) {
          const sym = (i: number, j: number) =>
            (a(support[i]!, support[j]!) + a(support[j]!, support[i]!)) / 2;
          // Z = [e_r - e_{m-1}], so (ZᵀBZ)[r][c] = B[r][c] - B[r][m-1] - B[m-1][c] + B[m-1][m-1]
          row.push(-(sym(r, c) - sym(r, m - 1) - sym(m - 1, c) + sym(m - 1, m - 1)));
        }
        proj.push(row);
      }
      if (!isPositiveDefinite(proj, eps)) continue;

      return {
        type: `${support.map((j) => this.strategies[j]!).join('/')} (mixed)`,
        fitness: v,
        proportion: 1.0,
        population: full,
      };
    }

    return null;
  }

  /**
   * Check if a strategy is an ESS
   */
  private isESS(strategy: number): boolean {
    const n = this.strategies.length;
    const ownFitness = this.payoffMatrix[strategy]?.[strategy] ?? 0;

    for (let other = 0; other < n; other++) {
      if (other === strategy) continue;

      const otherVsSelf = this.payoffMatrix[other]?.[strategy] ?? 0;
      const otherVsOther = this.payoffMatrix[other]?.[other] ?? 0;
      const selfVsOther = this.payoffMatrix[strategy]?.[other] ?? 0;

      // ESS condition: either u(s,s) > u(s',s) or u(s,s) = u(s',s) and u(s,s') > u(s',s')
      if (ownFitness < otherVsSelf) {
        return false;
      }

      if (ownFitness === otherVsSelf && selfVsOther <= otherVsOther) {
        return false;
      }
    }

    return true;
  }

  /**
   * Simulate replicator dynamics
   */
  replicatorDynamics(
    initialPopulation: MixedStrategy,
    steps: number,
    dt = 0.1,
  ): Array<MixedStrategy> {
    const trajectory: Array<MixedStrategy> = [initialPopulation];
    let current = [...initialPopulation];

    for (let t = 0; t < steps; t++) {
      const fitnesses = current.map((_, i) => this.computeFitness(i, current));
      const avgFitness = fitnesses.reduce((sum, f, i) => sum + f * (current[i] ?? 0), 0);

      const next = current.map((xi, i) => {
        const fi = fitnesses[i] ?? 0;
        return Math.max(0, xi + dt * xi * (fi - avgFitness));
      });

      // Normalize
      const sum = next.reduce((a, b) => a + b, 0);
      current = next.map((x) => x / sum);

      trajectory.push([...current]);
    }

    return trajectory;
  }
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Solve a square augmented system [A | b] by Gaussian elimination with partial pivoting.
 * Returns null when the matrix is singular.
 */
function solveLinear(aug: number[][]): number[] | null {
  const size = aug.length;
  for (let col = 0; col < size; col++) {
    let pivot = col;
    for (let r = col + 1; r < size; r++) {
      if (Math.abs(aug[r]![col]!) > Math.abs(aug[pivot]![col]!)) pivot = r;
    }
    if (Math.abs(aug[pivot]![col]!) < 1e-12) return null;
    [aug[col], aug[pivot]] = [aug[pivot]!, aug[col]!];
    for (let r = col + 1; r < size; r++) {
      const f = aug[r]![col]! / aug[col]![col]!;
      for (let c = col; c <= size; c++) aug[r]![c]! -= f * aug[col]![c]!;
    }
  }
  const x = Array<number>(size).fill(0);
  for (let r = size - 1; r >= 0; r--) {
    let sum = aug[r]![size]!;
    for (let c = r + 1; c < size; c++) sum -= aug[r]![c]! * x[c]!;
    x[r] = sum / aug[r]![r]!;
  }
  return x;
}

/**
 * Cholesky-based test that a symmetric matrix is positive definite.
 */
function isPositiveDefinite(matrix: number[][], eps: number): boolean {
  const size = matrix.length;
  const l: number[][] = matrix.map(() => Array<number>(size).fill(0));
  for (let i = 0; i < size; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = matrix[i]![j]!;
      for (let k = 0; k < j; k++) sum -= l[i]![k]! * l[j]![k]!;
      if (i === j) {
        if (!(sum > eps)) return false;
        l[i]![j] = Math.sqrt(sum);
      } else {
        l[i]![j] = sum / l[j]![j]!;
      }
    }
  }
  return true;
}

/**
 * Create a symmetric game: both players face the same payoffs for the same
 * action pair, so the column player's matrix (indexed `[row][column]`) is the
 * transpose of the row player's.
 */
export function createSymmetricGame(payoffMatrix: PayoffMatrix): NormalFormGame {
  const transpose = (payoffMatrix[0] ?? []).map((_, j) => payoffMatrix.map((row) => row[j] ?? 0));
  return new NormalFormGame(payoffMatrix, transpose);
}

/**
 * Create Prisoner's Dilemma game
 */
export function createPrisonersDilemma(): NormalFormGame {
  // (Cooperate, Defect) × (Cooperate, Defect)
  const p1 = [
    [-1, -3], // Cooperate: (-1, -1) or (-3, 0)
    [0, -2], // Defect: (0, -3) or (-2, -2)
  ];

  const p2 = [
    [-1, 0], // Cooperate: (-1, -1) or (0, -3)
    [-3, -2], // Defect: (-3, 0) or (-2, -2)
  ];

  return new NormalFormGame(p1, p2);
}

/**
 * Create Battle of the Sexes game
 */
export function createBattleOfSexes(): NormalFormGame {
  const p1 = [
    [2, 0],
    [0, 1],
  ];

  const p2 = [
    [1, 0],
    [0, 2],
  ];

  return new NormalFormGame(p1, p2);
}

/**
 * Create Matching Pennies (zero-sum) game
 */
export function createMatchingPennies(): NormalFormGame {
  const p1 = [
    [1, -1],
    [-1, 1],
  ];

  const p2 = [
    [-1, 1],
    [1, -1],
  ];

  return new NormalFormGame(p1, p2);
}
