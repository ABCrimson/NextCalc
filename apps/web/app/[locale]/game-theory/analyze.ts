import { NormalFormGame } from '@nextcalc/math-engine/game-theory';

/** A fully mixed equilibrium of a 2x2 game: each player's probabilities over [row/col 0, row/col 1]. */
export interface MixedEquilibrium {
  player1: [number, number];
  player2: [number, number];
  /** Expected payoff of [player 1, player 2] under the equilibrium mix. */
  payoffs: [number, number];
}

export interface GameAnalysis {
  /** Pure-strategy Nash equilibria as [row, column] strategy indices. */
  nashEquilibria: Array<{ player1: number; player2: number }>;
  /** Strategies removed by iterated elimination of strictly dominated strategies, by original index. */
  dominatedStrategies: { player1: number[]; player2: number[] };
  /** The fully mixed equilibrium of a 2x2 game, or null when none exists or the game is not 2x2. */
  mixedEquilibrium: MixedEquilibrium | null;
}

const EPSILON = 1e-9;

/**
 * Analyse a two-player normal-form game given as `matrix[row][col] = [p1Payoff, p2Payoff]`.
 */
export function analyzeGame(payoffMatrix: number[][][]): GameAnalysis {
  const player1Payoffs = payoffMatrix.map((row) => row.map((cell) => cell[0] ?? 0));
  const player2Payoffs = payoffMatrix.map((row) => row.map((cell) => cell[1] ?? 0));
  const game = new NormalFormGame(player1Payoffs, player2Payoffs);

  const nashEquilibria = game.findPureNashEquilibria().map((eq) => ({
    player1: typeof eq.strategies[0] === 'number' ? eq.strategies[0] : 0,
    player2: typeof eq.strategies[1] === 'number' ? eq.strategies[1] : 0,
  }));

  const { eliminated } = game.eliminateDominatedStrategies();
  const byPlayer = (player: number) =>
    eliminated
      .filter((e) => e.player === player)
      .map((e) => e.strategy)
      .sort((a, b) => a - b);

  return {
    nashEquilibria,
    dominatedStrategies: { player1: byPlayer(0), player2: byPlayer(1) },
    mixedEquilibrium: findMixedEquilibrium(game, player1Payoffs, player2Payoffs),
  };
}

/**
 * The engine finds strictly mixed equilibria by support enumeration and skips supports whose
 * indifference system is singular. Its first answer is accepted only when it is fully mixed and
 * both players are indifferent between their two strategies against the opponent's mix, to a
 * tolerance relative to the largest payoff.
 */
function findMixedEquilibrium(
  game: NormalFormGame,
  a: number[][],
  b: number[][],
): MixedEquilibrium | null {
  if (a.length !== 2 || a.some((row) => row.length !== 2)) return null;

  const mixed = game.findMixedNashEquilibrium();
  if (!mixed) return null;
  const [s1, s2] = mixed.strategies;
  if (typeof s1 === 'number' || typeof s2 === 'number' || !s1 || !s2) return null;

  const p = s1[0] ?? Number.NaN;
  const q = s2[0] ?? Number.NaN;
  const fullyMixed = (x: number) => x > EPSILON && x < 1 - EPSILON;
  if (!fullyMixed(p) || !fullyMixed(q)) return null;

  const at = (m: number[][], r: number, c: number) => m[r]?.[c] ?? 0;
  const row0 = at(a, 0, 0) * q + at(a, 0, 1) * (1 - q);
  const row1 = at(a, 1, 0) * q + at(a, 1, 1) * (1 - q);
  const col0 = at(b, 0, 0) * p + at(b, 1, 0) * (1 - p);
  const col1 = at(b, 0, 1) * p + at(b, 1, 1) * (1 - p);
  const scale = Math.max(1, ...a.flat().map(Math.abs), ...b.flat().map(Math.abs));
  const tolerance = 1e-12 * scale;
  if (Math.abs(row0 - row1) > tolerance || Math.abs(col0 - col1) > tolerance) return null;

  return {
    player1: [p, 1 - p],
    player2: [q, 1 - q],
    payoffs: [row0, col0],
  };
}
