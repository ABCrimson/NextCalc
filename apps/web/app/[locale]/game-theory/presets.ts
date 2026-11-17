/**
 * Classic two-player normal-form games offered as presets on the game-theory page.
 *
 * Every matrix is indexed `[row][column] = [player1Payoff, player2Payoff]`; `rowLabels` and
 * `colLabels` name each strategy by its `gameTheory.strategy.*` message key, in index order.
 */

export type PresetKey2x2 =
  | 'prisoners-dilemma'
  | 'battle-of-sexes'
  | 'chicken-game'
  | 'stag-hunt'
  | 'matching-pennies'
  | 'hawk-dove'
  | 'coordination'
  | 'deadlock'
  | 'hero-game'
  | 'assurance-game';

export type PresetKey3x3 =
  | 'rock-paper-scissors'
  | 'extended-matching-pennies'
  | 'three-strategy-coordination'
  | 'voting-game'
  | 'market-entry'
  | 'traffic-light'
  | 'resource-allocation'
  | 'auction'
  | 'signaling'
  | 'election';

export type PresetKey = PresetKey2x2 | PresetKey3x3;

export type StrategyKey =
  | 'cooperate'
  | 'defect'
  | 'opera'
  | 'football'
  | 'straight'
  | 'swerve'
  | 'stag'
  | 'hare'
  | 'heads'
  | 'tails'
  | 'hawk'
  | 'dove'
  | 'optionA'
  | 'optionB'
  | 'volunteer'
  | 'freeRide'
  | 'rock'
  | 'paper'
  | 'scissors'
  | 'strategyA'
  | 'strategyB'
  | 'strategyC';

export interface Preset {
  key: PresetKey;
  label: string;
  description: string;
  matrix: number[][][];
  size: 2 | 3;
  rowLabels: StrategyKey[];
  colLabels: StrategyKey[];
}

export const PRESETS_2x2: Preset[] = [
  {
    key: 'prisoners-dilemma',
    label: "Prisoner's Dilemma",
    description: 'Each player tempted to defect despite mutual cooperation being optimal',
    matrix: [
      [
        [3, 3],
        [0, 5],
      ],
      [
        [5, 0],
        [1, 1],
      ],
    ],
    size: 2,
    rowLabels: ['cooperate', 'defect'],
    colLabels: ['cooperate', 'defect'],
  },
  {
    key: 'battle-of-sexes',
    label: 'Battle of the Sexes',
    description: 'Two players prefer to coordinate but disagree on which equilibrium',
    matrix: [
      [
        [2, 1],
        [0, 0],
      ],
      [
        [0, 0],
        [1, 2],
      ],
    ],
    size: 2,
    rowLabels: ['opera', 'football'],
    colLabels: ['opera', 'football'],
  },
  {
    key: 'chicken-game',
    label: 'Chicken Game',
    description: 'Anti-coordination game where yielding is rational to avoid mutual disaster',
    matrix: [
      [
        [0, 0],
        [3, 1],
      ],
      [
        [1, 3],
        [2, 2],
      ],
    ],
    size: 2,
    rowLabels: ['straight', 'swerve'],
    colLabels: ['straight', 'swerve'],
  },
  {
    key: 'stag-hunt',
    label: 'Stag Hunt',
    description: 'Coordination game with a payoff-dominant and a risk-dominant equilibrium',
    matrix: [
      [
        [4, 4],
        [0, 3],
      ],
      [
        [3, 0],
        [3, 3],
      ],
    ],
    size: 2,
    rowLabels: ['stag', 'hare'],
    colLabels: ['stag', 'hare'],
  },
  {
    key: 'matching-pennies',
    label: 'Matching Pennies',
    description: 'Pure zero-sum game with no pure strategy Nash equilibrium',
    matrix: [
      [
        [1, -1],
        [-1, 1],
      ],
      [
        [-1, 1],
        [1, -1],
      ],
    ],
    size: 2,
    rowLabels: ['heads', 'tails'],
    colLabels: ['heads', 'tails'],
  },
  {
    key: 'hawk-dove',
    label: 'Hawk-Dove',
    description: 'Evolutionary game modeling aggressive vs. passive conflict strategies',
    matrix: [
      [
        [-1, -1],
        [4, 0],
      ],
      [
        [0, 4],
        [2, 2],
      ],
    ],
    size: 2,
    rowLabels: ['hawk', 'dove'],
    colLabels: ['hawk', 'dove'],
  },
  {
    key: 'coordination',
    label: 'Pure Coordination',
    description: 'Players benefit only when they choose the same strategy',
    matrix: [
      [
        [2, 2],
        [0, 0],
      ],
      [
        [0, 0],
        [2, 2],
      ],
    ],
    size: 2,
    rowLabels: ['optionA', 'optionB'],
    colLabels: ['optionA', 'optionB'],
  },
  {
    key: 'deadlock',
    label: 'Deadlock',
    description: 'Mutual defection is the dominant equilibrium for both players',
    // DC > DD > CC > CD: defecting dominates and, unlike the Prisoner's Dilemma, players also
    // prefer mutual defection to mutual cooperation.
    matrix: [
      [
        [1, 1],
        [0, 3],
      ],
      [
        [3, 0],
        [2, 2],
      ],
    ],
    size: 2,
    rowLabels: ['cooperate', 'defect'],
    colLabels: ['cooperate', 'defect'],
  },
  {
    key: 'hero-game',
    label: 'Hero Game',
    description: 'One player must volunteer to sacrifice while the other free-rides',
    matrix: [
      [
        [3, 3],
        [1, 4],
      ],
      [
        [4, 1],
        [0, 0],
      ],
    ],
    size: 2,
    rowLabels: ['volunteer', 'freeRide'],
    colLabels: ['volunteer', 'freeRide'],
  },
  {
    key: 'assurance-game',
    label: 'Assurance Game',
    description: 'Cooperation is payoff-dominant but only rational if the other cooperates',
    matrix: [
      [
        [4, 4],
        [1, 2],
      ],
      [
        [2, 1],
        [3, 3],
      ],
    ],
    size: 2,
    rowLabels: ['cooperate', 'defect'],
    colLabels: ['cooperate', 'defect'],
  },
];

export const PRESETS_3x3: Preset[] = [
  {
    key: 'rock-paper-scissors',
    label: 'Rock-Paper-Scissors',
    description: 'Classic zero-sum cyclic game with no pure strategy equilibrium',
    matrix: [
      [
        [0, 0],
        [-1, 1],
        [1, -1],
      ],
      [
        [1, -1],
        [0, 0],
        [-1, 1],
      ],
      [
        [-1, 1],
        [1, -1],
        [0, 0],
      ],
    ],
    size: 3,
    rowLabels: ['rock', 'paper', 'scissors'],
    colLabels: ['rock', 'paper', 'scissors'],
  },
  {
    key: 'extended-matching-pennies',
    label: 'Extended Matching Pennies',
    description: 'Three-strategy zero-sum game generalising matching pennies',
    matrix: [
      [
        [0, 0],
        [1, -1],
        [-1, 1],
      ],
      [
        [-1, 1],
        [0, 0],
        [1, -1],
      ],
      [
        [1, -1],
        [-1, 1],
        [0, 0],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'three-strategy-coordination',
    label: 'Three-Strategy Coordination',
    description: 'Players choose among three technologies; alignment maximises payoffs',
    matrix: [
      [
        [4, 4],
        [0, 0],
        [0, 0],
      ],
      [
        [0, 0],
        [3, 3],
        [0, 0],
      ],
      [
        [0, 0],
        [0, 0],
        [2, 2],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'voting-game',
    label: 'Voting Game',
    description: 'Three candidates; voters balance sincerity against strategic voting',
    matrix: [
      [
        [3, 3],
        [1, 2],
        [0, 1],
      ],
      [
        [2, 1],
        [3, 3],
        [1, 2],
      ],
      [
        [1, 0],
        [2, 1],
        [3, 3],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'market-entry',
    label: 'Market Entry',
    description: 'Firms decide whether to enter a market at high, medium, or low scale',
    matrix: [
      [
        [-2, -2],
        [2, 1],
        [3, 0],
      ],
      [
        [1, 2],
        [1, 1],
        [2, 0],
      ],
      [
        [0, 3],
        [0, 2],
        [2, 2],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'traffic-light',
    label: 'Traffic Light',
    description: 'Drivers choose speed; coordination at intersections avoids collisions',
    matrix: [
      [
        [2, 2],
        [0, 3],
        [0, 1],
      ],
      [
        [3, 0],
        [-1, -1],
        [1, 0],
      ],
      [
        [1, 0],
        [0, 1],
        [1, 1],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'resource-allocation',
    label: 'Resource Allocation',
    description: 'Players allocate effort across three projects with spillover effects',
    matrix: [
      [
        [3, 2],
        [1, 3],
        [0, 1],
      ],
      [
        [2, 1],
        [3, 3],
        [1, 2],
      ],
      [
        [1, 0],
        [2, 1],
        [2, 2],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'auction',
    label: 'First-Price Auction',
    description: 'Bidders choose low, medium, or high bids; winner pays their bid',
    matrix: [
      [
        [2, 0],
        [0, 3],
        [0, 2],
      ],
      [
        [3, 0],
        [1, 1],
        [0, 2],
      ],
      [
        [2, 0],
        [2, 0],
        [0, 0],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'signaling',
    label: 'Signaling Game',
    description: 'Informed sender signals type; receiver chooses to trust or ignore',
    matrix: [
      [
        [3, 3],
        [1, 1],
        [0, 2],
      ],
      [
        [2, 1],
        [2, 2],
        [1, 1],
      ],
      [
        [1, 0],
        [1, 1],
        [3, 3],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'election',
    label: 'Election Game',
    description: 'Three parties choose policy positions; voters reward centrist convergence',
    matrix: [
      [
        [2, 1],
        [1, 2],
        [0, 1],
      ],
      [
        [2, 0],
        [2, 2],
        [2, 0],
      ],
      [
        [1, 0],
        [2, 1],
        [1, 2],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
];
