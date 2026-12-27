// The built-in league: every pair of the four v1 bots plays two legs, one with each bot in Seat A.
// Each leg is a real duel from playDuel, so the table is recomputed from the engine, never stored.

import { LEAGUE_BOTS } from './bots.js';
import { playDuel } from './engine.js';

function emptyRow(bot) {
  return {
    id: bot.id,
    name: bot.name,
    version: bot.version,
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    points: 0,
    scoreTotal: 0,
    ordersWon: 0,
  };
}

export function runLeaderboard() {
  const rows = new Map(LEAGUE_BOTS.map((bot) => [bot.id, emptyRow(bot)]));
  const duels = [];

  for (let i = 0; i < LEAGUE_BOTS.length; i++) {
    for (let j = i + 1; j < LEAGUE_BOTS.length; j++) {
      const first = LEAGUE_BOTS[i];
      const second = LEAGUE_BOTS[j];
      const pair = [first.id, second.id].sort().join('+');
      const legs = [
        { botA: first, botB: second, seed: `league:${pair}:1` },
        { botA: second, botB: first, seed: `league:${pair}:2` },
      ];
      for (const leg of legs) {
        const log = playDuel({ seed: leg.seed, botA: leg.botA, botB: leg.botB });
        duels.push({ seed: leg.seed, botA: leg.botA.id, botB: leg.botB.id, result: log.result, hash: null, log });
        for (const slot of ['A', 'B']) {
          const bot = log.bots[slot];
          const row = rows.get(bot.id);
          row.played += 1;
          row.scoreTotal += log.result.scores[slot];
          row.ordersWon += log.moves.filter((move) => move.winner === slot).length;
          if (log.result.winner === 'draw') {
            row.draws += 1;
            row.points += 1;
          } else if (log.result.winner === slot) {
            row.wins += 1;
            row.points += 3;
          } else {
            row.losses += 1;
          }
        }
      }
    }
  }

  const table = [...rows.values()]
    .map((row) => ({ ...row, averageScore: row.played === 0 ? 0 : row.scoreTotal / row.played }))
    .sort((a, b) => b.points - a.points || b.averageScore - a.averageScore || a.name.localeCompare(b.name));

  return { table, duels, duelCount: duels.length, botCount: LEAGUE_BOTS.length };
}
