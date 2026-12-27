// Version comparison: run version X and version Y against the same three opponents on the same
// three seeds, both in Seat A, then report the task deltas and the moves whose result changed.

import { LEAGUE_BOTS, getBot, getFamily } from './bots.js';
import { playDuel } from './engine.js';
import { changedMoves } from './duel-log.js';

export const COMPARE_SEEDS = Object.freeze(['compare:1', 'compare:2', 'compare:3']);

export function compareBotVersions({ familyId, xVersion = 1, yVersion = 2, seeds = COMPARE_SEEDS }) {
  const family = getFamily(familyId);
  if (!family) throw new Error(`unknown family: ${familyId}`);
  const x = getBot(family.id, xVersion);
  const y = getBot(family.id, yVersion);
  if (!x || !y) throw new Error(`unknown version for ${family.id}`);
  const opponents = LEAGUE_BOTS.filter((bot) => bot.id !== family.id);
  const tasks = [];
  let xWins = 0;
  let yWins = 0;
  let ties = 0;
  let deltaTotal = 0;
  let changedCount = 0;
  const changed = [];

  for (const opponent of opponents) {
    for (const seed of seeds) {
      const logX = playDuel({ seed, botA: x, botB: opponent });
      const logY = playDuel({ seed, botA: y, botB: opponent });
      const xScore = logX.result.scores.A;
      const yScore = logY.result.scores.A;
      const delta = xScore - yScore;
      deltaTotal += delta;
      const winner = delta > 0 ? 'x' : delta < 0 ? 'y' : 'tie';
      if (winner === 'x') xWins += 1;
      else if (winner === 'y') yWins += 1;
      else ties += 1;
      const diffs = changedMoves(logX, logY);
      changedCount += diffs.length;
      for (const diff of diffs) changed.push({ ...diff, opponentId: opponent.id, opponentName: opponent.name, seed });
      tasks.push({
        opponentId: opponent.id,
        opponentName: opponent.name,
        seed,
        xScore,
        yScore,
        delta,
        winner,
        changed: diffs.length,
        xOrders: logX.moves.filter((m) => m.winner === 'A').length,
        yOrders: logY.moves.filter((m) => m.winner === 'A').length,
      });
    }
  }

  const tasksCount = tasks.length;
  return {
    family,
    x,
    y,
    seeds: [...seeds],
    opponents,
    tasks,
    changed,
    summary: {
      tasks: tasksCount,
      xWins,
      yWins,
      ties,
      deltaTotal,
      averageDelta: tasksCount === 0 ? 0 : deltaTotal / tasksCount,
      changedCount,
    },
  };
}
