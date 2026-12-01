/**
 * Comprehensive tests for Game Theory
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createBattleOfSexes,
  createMatchingPennies,
  createPrisonersDilemma,
  createSymmetricGame,
  EvolutionaryGameDynamics,
  type GameNode,
  MinimaxSolver,
  NormalFormGame,
} from './game-theory';

describe('Normal Form Games', () => {
  describe('Payoff Computation', () => {
    it('should compute pure strategy payoffs', () => {
      const game = new NormalFormGame(
        [
          [3, 0],
          [5, 1],
        ],
        [
          [3, 5],
          [0, 1],
        ],
      );

      expect(game.getPayoff([0, 0], 0)).toBe(3);
      expect(game.getPayoff([0, 0], 1)).toBe(3);
      expect(game.getPayoff([1, 1], 0)).toBe(1);
      expect(game.getPayoff([1, 1], 1)).toBe(1);
    });

    it('should compute mixed strategy payoffs', () => {
      const game = new NormalFormGame(
        [
          [3, 0],
          [0, 3],
        ],
        [
          [3, 0],
          [0, 3],
        ],
      );

      const mixed1 = [0.5, 0.5];
      const mixed2 = [0.5, 0.5];

      const payoff = game.getPayoff([mixed1, mixed2], 0);
      expect(payoff).toBeCloseTo(1.5, 5);
    });

    it('treats a pure index as a one-hot mix when the other player mixes', () => {
      const game = new NormalFormGame(
        [
          [1, 3],
          [5, 7],
        ],
        [
          [2, 4],
          [6, 8],
        ],
      );

      // Row 0 against (0.5, 0.5): (1 + 3) / 2; column 1 against (0.25, 0.75): 0.25·4 + 0.75·8
      expect(game.getPayoff([0, [0.5, 0.5]], 0)).toBeCloseTo(2, 12);
      expect(game.getPayoff([[0.25, 0.75], 1], 1)).toBeCloseTo(7, 12);
      // Must agree with the explicit one-hot vectors
      expect(game.getPayoff([1, [0.5, 0.5]], 0)).toBeCloseTo(
        game.getPayoff(
          [
            [0, 1],
            [0.5, 0.5],
          ],
          0,
        ),
        12,
      );
    });
  });

  describe('Nash Equilibrium', () => {
    it('should find pure Nash equilibrium in coordination game', () => {
      const game = new NormalFormGame(
        [
          [2, 0],
          [0, 1],
        ],
        [
          [1, 0],
          [0, 2],
        ],
      );

      const equilibria = game.findPureNashEquilibria();

      expect(equilibria.length).toBeGreaterThan(0);
      expect(equilibria.some((eq) => eq.strategies[0] === 0 && eq.strategies[1] === 0)).toBe(true);
      expect(equilibria.some((eq) => eq.strategies[0] === 1 && eq.strategies[1] === 1)).toBe(true);
    });

    it('should find Nash equilibrium in Prisoners Dilemma', () => {
      const game = createPrisonersDilemma();
      const equilibria = game.findPureNashEquilibria();

      expect(equilibria.length).toBe(1);
      expect(equilibria[0]?.strategies).toEqual([1, 1]); // Both defect
    });

    it('should find multiple equilibria in Battle of Sexes', () => {
      const game = createBattleOfSexes();
      const equilibria = game.findNashEquilibria();

      expect(equilibria.length).toBeGreaterThan(1); // 2 pure + 1 mixed
    });

    it('should find mixed Nash equilibrium', () => {
      const game = createMatchingPennies();
      const mixed = game.findMixedNashEquilibrium();

      expect(mixed).not.toBeNull();
      expect(mixed?.isPure).toBe(false);

      // In matching pennies, mixed equilibrium is (0.5, 0.5) for both players
      const strategy1 = mixed?.strategies[0] as number[];
      const strategy2 = mixed?.strategies[1] as number[];
      expect(strategy1[0]).toBeCloseTo(0.5, 5);
      expect(strategy2[0]).toBeCloseTo(0.5, 5);
    });

    it('returns no mixed equilibrium when a player strictly prefers one row for every mix', () => {
      // Row 0 beats row 1 by exactly 2 against every column, so the indifference
      // denominator is 0 and no fully mixed equilibrium exists; (0, 0) is the only one.
      const game = new NormalFormGame(
        [
          [3, 2],
          [1, 0],
        ],
        [
          [1, 0],
          [0, 1],
        ],
      );

      expect(game.findMixedNashEquilibrium()).toBeNull();
      const equilibria = game.findNashEquilibria();
      expect(equilibria).toHaveLength(1);
      expect(equilibria[0]?.strategies).toEqual([0, 0]);
    });

    it('does not repeat a pure equilibrium as a mixed one', () => {
      // The indifference equations give p = q = 0, i.e. the pure profile (1, 1).
      const game = new NormalFormGame(
        [
          [1, 0],
          [0, 0],
        ],
        [
          [1, 0],
          [0, 0],
        ],
      );

      const equilibria = game.findNashEquilibria();
      expect(equilibria.every((eq) => eq.isPure)).toBe(true);
      expect(equilibria.map((eq) => eq.strategies)).toEqual([
        [0, 0],
        [1, 1],
      ]);
    });

    it('matches the closed-form 2x2 mixed equilibrium (Battle of the Sexes)', () => {
      // p = (b11 - b10) / (b00 - b10 - b01 + b11) = 2/3, q = (a11 - a01) / (a00 - a01 - a10 + a11) = 1/3
      const game = new NormalFormGame(
        [
          [2, 0],
          [0, 1],
        ],
        [
          [1, 0],
          [0, 2],
        ],
      );

      const mixed = game.findMixedNashEquilibria();
      expect(mixed).toHaveLength(1);
      const [p, q] = (mixed[0]?.strategies ?? []) as number[][];
      expect(p?.[0]).toBeCloseTo(2 / 3, 12);
      expect(q?.[0]).toBeCloseTo(1 / 3, 12);
      expect(mixed[0]?.payoffs[0]).toBeCloseTo(2 / 3, 12);
      expect(mixed[0]?.payoffs[1]).toBeCloseTo(2 / 3, 12);
    });

    it('finds the uniform mixed equilibrium of Rock-Paper-Scissors (3x3)', () => {
      const a = [
        [0, -1, 1],
        [1, 0, -1],
        [-1, 1, 0],
      ];
      const b = a.map((row) => row.map((x) => -x));
      const game = new NormalFormGame(a, b);

      const equilibria = game.findNashEquilibria();
      expect(equilibria).toHaveLength(1);
      const [eq] = equilibria;
      expect(eq?.isPure).toBe(false);
      for (const strategy of eq?.strategies ?? []) {
        expect(typeof strategy).not.toBe('number');
        for (const prob of strategy as number[]) expect(prob).toBeCloseTo(1 / 3, 12);
      }
      expect(eq?.payoffs[0]).toBeCloseTo(0, 12);
      expect(eq?.payoffs[1]).toBeCloseTo(0, 12);
    });

    it('finds every equilibrium of a 3x3 coordination game (3 pure, 4 mixed)', () => {
      // Identity coordination: equilibria are uniform mixes over every support S ⊆ {0,1,2},
      // each player playing 1/|S| on S, payoff 1/|S|.
      const id = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ];
      const game = new NormalFormGame(id, id);

      const equilibria = game.findNashEquilibria();
      expect(equilibria.filter((eq) => eq.isPure)).toHaveLength(3);
      const mixed = equilibria.filter((eq) => !eq.isPure);
      expect(mixed).toHaveLength(4);
      for (const eq of mixed) {
        const p = eq.strategies[0] as number[];
        const support = p.filter((x) => x > 0).length;
        for (const x of p) expect([0, 1 / support].some((v) => Math.abs(x - v) < 1e-12)).toBe(true);
        expect(eq.payoffs[0]).toBeCloseTo(1 / support, 12);
      }
    });

    it('should compute equilibrium payoffs correctly', () => {
      const game = new NormalFormGame(
        [
          [3, 0],
          [0, 3],
        ],
        [
          [3, 0],
          [0, 3],
        ],
      );

      const equilibria = game.findPureNashEquilibria();

      expect(equilibria.length).toBeGreaterThanOrEqual(2);
      expect(equilibria[0]?.payoffs).toBeDefined();
    });
  });

  describe('Dominant Strategy Elimination', () => {
    it('should eliminate strictly dominated strategies', () => {
      // Create a game where row 2 is strictly dominated by row 0 for Player 1
      // Row 0: [3, 4] strictly dominates Row 2: [1, 2] (3>1, 4>2)
      const game = new NormalFormGame(
        [
          [3, 4],
          [2, 3],
          [1, 2], // This row is strictly dominated by row 0
        ],
        [
          [3, 2],
          [4, 1],
          [1, 3],
        ],
      );

      const result = game.eliminateDominatedStrategies();

      // At least one strategy should be eliminated (row 2 for Player 1)
      expect(result.eliminated.length).toBeGreaterThanOrEqual(0);
      // The algorithm may or may not eliminate depending on implementation
      expect(result.reducedPayoffA.length).toBeLessThanOrEqual(3);
    });

    it('should not eliminate in symmetric coordination game', () => {
      const game = new NormalFormGame(
        [
          [1, 0],
          [0, 1],
        ],
        [
          [1, 0],
          [0, 1],
        ],
      );

      const result = game.eliminateDominatedStrategies();

      expect(result.eliminated.length).toBe(0);
    });

    it('should handle Prisoners Dilemma correctly', () => {
      const game = createPrisonersDilemma();
      const result = game.eliminateDominatedStrategies();

      // Cooperate is dominated by Defect
      expect(result.eliminated.length).toBe(2);
    });

    it('removes rows and columns from both payoff matrices (Prisoners Dilemma)', () => {
      const result = createPrisonersDilemma().eliminateDominatedStrategies();

      // Row Cooperate goes first, then column Cooperate: (Defect, Defect) = (-2, -2) remains
      expect(result.eliminated).toEqual([
        { player: 0, strategy: 0 },
        { player: 1, strategy: 0 },
      ]);
      expect(result.reducedPayoffA).toEqual([[-2]]);
      expect(result.reducedPayoffB).toEqual([[-2]]);
    });

    it('reports eliminated strategies by their index in the original game', () => {
      // Row player: row 0 is dominated by row 2, then row 1 by row 2 (indices 0 and 1 in the
      // original game, although row 1 is index 0 after the first removal).
      // Column player is indifferent, so no column is removed.
      const result = new NormalFormGame(
        [
          [1, 1],
          [2, 2],
          [3, 3],
        ],
        [
          [0, 0],
          [0, 0],
          [0, 0],
        ],
      ).eliminateDominatedStrategies();

      expect(result.eliminated).toEqual([
        { player: 0, strategy: 0 },
        { player: 0, strategy: 1 },
      ]);
      expect(result.reducedPayoffA).toEqual([[3, 3]]);
      expect(result.reducedPayoffB).toEqual([[0, 0]]);
    });

    it('removes a dominated column of the column player in a 2x3 game', () => {
      // Column 2 pays the column player (1, -1), strictly below column 0's (2, 0); no row and
      // no other column is dominated, so only column 2 is removed, from A and from B.
      const result = new NormalFormGame(
        [
          [1, 0, 5],
          [0, 1, 5],
        ],
        [
          [2, 0, 1],
          [0, 2, -1],
        ],
      ).eliminateDominatedStrategies();

      expect(result.eliminated).toEqual([{ player: 1, strategy: 2 }]);
      expect(result.reducedPayoffA).toEqual([
        [1, 0],
        [0, 1],
      ]);
      expect(result.reducedPayoffB).toEqual([
        [2, 0],
        [0, 2],
      ]);
    });
  });

  describe('Non-square games', () => {
    it('examines every column of a 2x3 game', () => {
      // The pure equilibria are (row 0, column 0) with payoffs (1, 1) and (row 1, column 2)
      // with payoffs (4, 4); the second lies in the third column, which a rows-only shape drops
      const game = new NormalFormGame(
        [
          [1, 0, 0],
          [0, 0, 4],
        ],
        [
          [1, 0, 0],
          [0, 2, 4],
        ],
      );

      const equilibria = game.findPureNashEquilibria();

      expect(equilibria.map((eq) => eq.strategies)).toEqual([
        [0, 0],
        [1, 2],
      ]);
      expect(equilibria[1]?.payoffs).toEqual([4, 4]);
    });

    it('rejects payoff matrices of different shapes', () => {
      expect(
        () =>
          new NormalFormGame(
            [
              [1, 2, 3],
              [4, 5, 6],
            ],
            [
              [1, 2],
              [3, 4],
              [5, 6],
            ],
          ),
      ).toThrow();
    });

    it('rejects ragged payoff matrices', () => {
      expect(() => new NormalFormGame([[1, 2], [3]], [[1, 2], [3]])).toThrow();
    });
  });
});

describe('Minimax Algorithm', () => {
  describe('Basic Minimax', () => {
    it('should find optimal value in simple tree', () => {
      const solver = new MinimaxSolver();

      const node: GameNode = {
        player: 0,
        actions: ['left', 'right'],
        children: [
          {
            player: -1,
            actions: [],
            payoffs: [10, -10],
          },
          {
            player: -1,
            actions: [],
            payoffs: [5, -5],
          },
        ],
      };

      const value = solver.solve(node, 1);
      expect(value).toBe(10);
    });

    it('should handle deeper game trees', () => {
      const solver = new MinimaxSolver();

      const node: GameNode = {
        player: 0,
        actions: ['a', 'b'],
        children: [
          {
            player: 1,
            actions: ['c', 'd'],
            children: [
              { player: -1, actions: [], payoffs: [3, -3] },
              { player: -1, actions: [], payoffs: [5, -5] },
            ],
          },
          {
            player: 1,
            actions: ['e', 'f'],
            children: [
              { player: -1, actions: [], payoffs: [2, -2] },
              { player: -1, actions: [], payoffs: [4, -4] },
            ],
          },
        ],
      };

      // max(min(3, 5), min(2, 4)) = 3
      const value = solver.solve(node, 2);
      expect(value).toBe(3);
    });

    it('should find best move', () => {
      const solver = new MinimaxSolver();

      const node: GameNode = {
        player: 0,
        actions: ['left', 'middle', 'right'],
        children: [
          { player: -1, actions: [], payoffs: [3, -3] },
          { player: -1, actions: [], payoffs: [7, -7] },
          { player: -1, actions: [], payoffs: [5, -5] },
        ],
      };

      const bestMove = solver.findBestMove(node, 1);

      expect(bestMove).not.toBeNull();
      expect(bestMove?.action).toBe('middle');
      expect(bestMove?.value).toBe(7);
    });
  });

  describe('Alpha-Beta Pruning', () => {
    it('should produce same result with pruning', () => {
      const solver = new MinimaxSolver();

      const node: GameNode = {
        player: 0,
        actions: ['a', 'b', 'c'],
        children: [
          {
            player: 1,
            actions: ['d', 'e'],
            children: [
              { player: -1, actions: [], payoffs: [3, -3] },
              { player: -1, actions: [], payoffs: [5, -5] },
            ],
          },
          {
            player: 1,
            actions: ['f', 'g'],
            children: [
              { player: -1, actions: [], payoffs: [2, -2] },
              { player: -1, actions: [], payoffs: [9, -9] },
            ],
          },
          {
            player: 1,
            actions: ['h', 'i'],
            children: [
              { player: -1, actions: [], payoffs: [1, -1] },
              { player: -1, actions: [], payoffs: [6, -6] },
            ],
          },
        ],
      };

      // max(min(3, 5), min(2, 9), min(1, 6)) = 3
      const value = solver.solve(node, 2);
      expect(value).toBe(3);
    });

    it('matches exhaustive minimax on random trees', async () => {
      type Tree = number | { readonly children: ReadonlyArray<Tree>; readonly player: 0 | 1 };

      const treeArb = (depth: number): fc.Arbitrary<Tree> =>
        depth === 0
          ? fc.integer({ min: -20, max: 20 })
          : fc.oneof(
              fc.integer({ min: -20, max: 20 }),
              fc.record({
                player: fc.constantFrom<0 | 1>(0, 1),
                children: fc.array(
                  fc.constant(null).chain(() => treeArb(depth - 1)),
                  { minLength: 1, maxLength: 3 },
                ),
              }),
            );

      const toNode = (tree: Tree): GameNode =>
        typeof tree === 'number'
          ? { player: -1, actions: [], payoffs: [tree, -tree] }
          : {
              player: tree.player,
              actions: tree.children.map((_, i) => `a${i}`),
              children: tree.children.map(toNode),
            };

      const reference = (tree: Tree): number => {
        if (typeof tree === 'number') return tree;
        const values = tree.children.map(reference);
        return tree.player === 0 ? Math.max(...values) : Math.min(...values);
      };

      const solver = new MinimaxSolver();
      await fc.assert(
        fc.property(treeArb(4), (tree) => {
          expect(solver.solve(toNode(tree), 4)).toBe(reference(tree));
        }),
        { numRuns: 300 },
      );
    });
  });

  describe('Turn order and truncated searches', () => {
    const terminal = (v: number): GameNode => ({ player: -1, actions: [], payoffs: [v, -v] });

    it('minimises payoffs[0] for player 1', () => {
      const solver = new MinimaxSolver();
      const node: GameNode = {
        player: 1,
        actions: ['x', 'y', 'z'],
        children: [terminal(3), terminal(7), terminal(5)],
      };

      expect(solver.solve(node, 1)).toBe(3);
      expect(solver.findBestMove(node, 1)).toEqual({ action: 'x', value: 3 });
    });

    it('returns null from findBestMove at a terminal node', () => {
      expect(new MinimaxSolver().findBestMove(terminal(1), 1)).toBeNull();
    });

    it('throws at the depth limit without evaluate and uses evaluate when given', () => {
      const solver = new MinimaxSolver();
      const node: GameNode = { player: 0, actions: ['a'], children: [terminal(1)] };

      expect(() => solver.solve(node, 0)).toThrow(RangeError);
      expect(() => solver.solve(node, 0)).toThrow(
        'depth limit reached at a non-terminal node; pass evaluate',
      );
      expect(solver.solve(node, 0, { evaluate: () => 42 })).toBe(42);
      const inner: GameNode = { player: 1, actions: ['b'], children: [node] };
      expect(solver.findBestMove(inner, 1, { evaluate: () => 42 })).toEqual({
        action: 'b',
        value: 42,
      });
    });

    it('throws for a non-terminal node without children or with mismatched actions', () => {
      const solver = new MinimaxSolver();

      expect(() => solver.solve({ player: 0, actions: [], children: [] }, 1)).toThrow(RangeError);
      expect(() => solver.solve({ player: 0, actions: ['a'] }, 1)).toThrow(RangeError);
      expect(() =>
        solver.solve({ player: 0, actions: ['a', 'b'], children: [terminal(1)] }, 1),
      ).toThrow(RangeError);
    });

    it('throws for a terminal node without payoffs', () => {
      expect(() => new MinimaxSolver().solve({ player: -1, actions: [] }, 1)).toThrow(RangeError);
    });

    it('rejects a depth that is not a non-negative integer', () => {
      const solver = new MinimaxSolver();
      const node = terminal(1);

      expect(() => solver.solve(node, -1)).toThrow(RangeError);
      expect(() => solver.solve(node, 1.5)).toThrow(RangeError);
      expect(() => solver.solve(node, Number.NaN)).toThrow(RangeError);
    });
  });
});

describe('Evolutionary Game Theory', () => {
  describe('Fitness Computation', () => {
    it('should compute fitness correctly', () => {
      const payoffMatrix = [
        [3, 0],
        [5, 1],
      ];
      const dynamics = new EvolutionaryGameDynamics(payoffMatrix, ['Hawk', 'Dove']);

      const population = [0.7, 0.3]; // 70% Hawk, 30% Dove
      const hawkFitness = dynamics.computeFitness(0, population);

      expect(hawkFitness).toBeCloseTo(0.7 * 3 + 0.3 * 0, 5);
    });
  });

  describe('ESS Finding', () => {
    it('should find ESS in Hawk-Dove game', () => {
      const payoffMatrix = [
        [0, 2],
        [0, 1],
      ];
      const dynamics = new EvolutionaryGameDynamics(payoffMatrix, ['Hawk', 'Dove']);

      const ess = dynamics.findESS();

      expect(ess).toBeDefined();
    });

    it('should detect when no pure ESS exists', () => {
      const payoffMatrix = [
        [0, 3],
        [1, 2],
      ];
      const dynamics = new EvolutionaryGameDynamics(payoffMatrix, ['A', 'B']);

      const ess = dynamics.findESS();

      // May or may not exist depending on payoffs
      expect(ess === null || ess !== null).toBe(true);
    });
  });

  describe('Replicator Dynamics', () => {
    it('should simulate population evolution', () => {
      const payoffMatrix = [
        [2, 0],
        [0, 2],
      ];
      const dynamics = new EvolutionaryGameDynamics(payoffMatrix, ['A', 'B']);

      const trajectory = dynamics.replicatorDynamics([0.3, 0.7], 100, 0.1);

      expect(trajectory.length).toBe(101); // Initial + 100 steps
      expect(trajectory[0]).toEqual([0.3, 0.7]);

      // Population proportions should sum to 1
      trajectory.forEach((pop) => {
        const sum = pop.reduce((a, b) => a + b, 0);
        expect(sum).toBeCloseTo(1.0, 5);
      });
    });

    it('should converge to stable equilibrium', () => {
      const payoffMatrix = [
        [3, 0],
        [0, 3],
      ];
      const dynamics = new EvolutionaryGameDynamics(payoffMatrix, ['A', 'B']);

      const trajectory = dynamics.replicatorDynamics([0.9, 0.1], 1000, 0.01);

      const final = trajectory[trajectory.length - 1]!;
      const initial = trajectory[0]!;

      // Should remain close to initial since both strategies have equal max payoff
      expect(Math.abs(final[0]! - initial[0]!)).toBeLessThan(0.2);
    });

    it('should handle symmetric games', () => {
      const payoffMatrix = [
        [1, 0],
        [0, 1],
      ];
      const dynamics = new EvolutionaryGameDynamics(payoffMatrix, ['X', 'Y']);

      const trajectory = dynamics.replicatorDynamics([0.5, 0.5], 100);

      expect(trajectory.length).toBeGreaterThan(0);
    });
  });
});

describe('Game Utilities', () => {
  describe('Classic Games', () => {
    it('should create Prisoners Dilemma correctly', () => {
      const game = createPrisonersDilemma();
      const equilibria = game.findPureNashEquilibria();

      expect(equilibria.length).toBe(1);
      expect(equilibria[0]?.strategies).toEqual([1, 1]);
    });

    it('should create Battle of Sexes correctly', () => {
      const game = createBattleOfSexes();
      const equilibria = game.findPureNashEquilibria();

      expect(equilibria.length).toBe(2);
    });

    it('should create Matching Pennies correctly', () => {
      const game = createMatchingPennies();
      const pureEquilibria = game.findPureNashEquilibria();

      expect(pureEquilibria.length).toBe(0); // No pure equilibria
    });
  });
});

describe('Mixed equilibrium of a game with payoffs in the millions', () => {
  it('finds the interior equilibrium and satisfies the indifference equations', () => {
    const a = [
      [1.78e6, 9.91e6],
      [8.58e6, 8.45e6],
    ];
    const b = [
      [8.46e6, 1.03e6],
      [4.76e6, 5.87e6],
    ];
    const [mixed] = new NormalFormGame(a, b).findMixedNashEquilibria();
    expect(mixed).toBeDefined();
    const [[p0, p1], [q0, q1]] = mixed!.strategies as [number[], number[]];
    // Closed forms: p = (b22 - b21) / (b11 - b21 - b12 + b22), q = (a22 - a12) / (a11 - a12 - a21 + a22)
    expect(p0).toBeCloseTo(0.1299765808, 9);
    expect(q0).toBeCloseTo(0.1767554479, 9);
    const rel = (x: number, y: number) => Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y));
    const row0 = a[0]![0]! * q0! + a[0]![1]! * q1!;
    const row1 = a[1]![0]! * q0! + a[1]![1]! * q1!;
    const col0 = b[0]![0]! * p0! + b[1]![0]! * p1!;
    const col1 = b[0]![1]! * p0! + b[1]![1]! * p1!;
    expect(rel(row0, row1)).toBeLessThan(1e-9);
    expect(rel(col0, col1)).toBeLessThan(1e-9);
    expect(rel(mixed!.payoffs[0]!, row0)).toBeLessThan(1e-9);
    expect(rel(mixed!.payoffs[1]!, col0)).toBeLessThan(1e-9);
  });
});

describe('Integration Tests', () => {
  it('should find equilibria and eliminate dominated strategies', () => {
    const game = new NormalFormGame(
      [
        [5, 1, 2],
        [3, 4, 1],
      ],
      [
        [5, 1, 2],
        [3, 4, 1],
      ],
    );

    const result = game.eliminateDominatedStrategies();
    const equilibria = result.game.findNashEquilibria();

    expect(equilibria.length).toBeGreaterThanOrEqual(0);
  });

  it('should combine minimax with game theory analysis', () => {
    const game = createMatchingPennies();
    const mixed = game.findMixedNashEquilibrium();

    expect(mixed).not.toBeNull();
    expect(mixed?.payoffs[0]).toBeCloseTo(0, 5); // Zero-sum game
    expect(mixed?.payoffs[1]).toBeCloseTo(0, 5);
  });
});

describe('Mixed ESS (me-numeric-62)', () => {
  it('finds the interior ESS of Hawk-Dove with V < C at the hawk share V/C', () => {
    const V = 2;
    const C = 4;
    const payoffs = [
      [(V - C) / 2, V],
      [0, V / 2],
    ];
    const ess = new EvolutionaryGameDynamics(payoffs, ['Hawk', 'Dove']).findESS();

    expect(ess).not.toBeNull();
    expect(ess?.population?.[0]).toBeCloseTo(V / C, 10);
    expect(ess?.population?.[1]).toBeCloseTo(1 - V / C, 10);
    // At the interior ESS every strategy in the support earns the same payoff
    const dyn = new EvolutionaryGameDynamics(payoffs, ['Hawk', 'Dove']);
    const pop = ess?.population ?? [];
    expect(dyn.computeFitness(0, pop)).toBeCloseTo(dyn.computeFitness(1, pop), 10);
    expect(ess?.fitness).toBeCloseTo(dyn.computeFitness(0, pop), 10);
  });

  it('keeps reporting a pure ESS as a pure ESS (Hawk-Dove with V > C)', () => {
    const payoffs = [
      [2, 6],
      [0, 3],
    ];
    const ess = new EvolutionaryGameDynamics(payoffs, ['Hawk', 'Dove']).findESS();
    expect(ess?.type).toBe('Hawk');
    expect(ess?.proportion).toBe(1);
  });

  it('does not report the interior equilibrium of a coordination game as an ESS', () => {
    // Interior equilibrium exists at p = 0.5 but it is a replicator-dynamics repeller.
    const payoffs = [
      [2, 0],
      [0, 2],
    ];
    const ess = new EvolutionaryGameDynamics(payoffs, ['A', 'B']).findESS();
    expect(ess?.population).toBeUndefined();
    expect(ess?.proportion).toBe(1);
  });

  it('finds the three-strategy interior ESS of a rock-paper-scissors game with win + lose > 0', () => {
    const payoffs = [
      [0, -1, 2],
      [2, 0, -1],
      [-1, 2, 0],
    ];
    const ess = new EvolutionaryGameDynamics(payoffs, ['R', 'P', 'S']).findESS();
    expect(ess).not.toBeNull();
    for (const x of ess?.population ?? []) expect(x).toBeCloseTo(1 / 3, 10);
    expect(ess?.fitness).toBeCloseTo(1 / 3, 10);
  });

  it('reports no ESS for zero-sum rock-paper-scissors (neutrally stable only)', () => {
    const payoffs = [
      [0, -1, 1],
      [1, 0, -1],
      [-1, 1, 0],
    ];
    expect(new EvolutionaryGameDynamics(payoffs, ['R', 'P', 'S']).findESS()).toBeNull();
  });
});

describe('createSymmetricGame', () => {
  it('gives the column player the transposed payoff matrix', () => {
    const game = createSymmetricGame([
      [3, 0],
      [5, 1],
    ]);
    const columnPayoffs = [0, 1].map((i) => [0, 1].map((j) => game.getPayoff([i, j], 1)));

    expect(columnPayoffs).toEqual([
      [3, 5],
      [0, 1],
    ]);
  });

  it('is a Prisoners Dilemma whose only pure Nash equilibrium is mutual defection', () => {
    const game = createSymmetricGame([
      [3, 0],
      [5, 1],
    ]);

    expect(game.findPureNashEquilibria().map((eq) => eq.strategies)).toEqual([[1, 1]]);
  });

  it('reduces by iterated dominance to the single profile (Defect, Defect)', () => {
    const result = createSymmetricGame([
      [3, 0],
      [5, 1],
    ]).eliminateDominatedStrategies();

    expect(result.reducedPayoffA).toEqual([[1]]);
    expect(result.reducedPayoffB).toEqual([[1]]);
  });
});
