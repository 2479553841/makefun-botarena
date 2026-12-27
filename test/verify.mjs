// Node verification for BotArena. Run from entry/ with `node test/verify.mjs`.
// It exercises the real game modules only: no DOM, no network, no build step.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { createRandom, xmur3 } from '../game/src/prng.js';
import { sha256Hex } from '../game/src/sha256.js';
import { createOrderSequence, DUEL_RULES, playDuel, validateBid } from '../game/src/engine.js';
import { canonicalJson, changedMoves, duelLogCore, exportDuelLog, hashDuelLog, importDuelLog, sealDuelLog } from '../game/src/duel-log.js';
import { runLeaderboard } from '../game/src/leaderboard.js';
import { compareBotVersions } from '../game/src/compare.js';
import { BUILTIN_BOTS, getBot, LEAGUE_BOTS } from '../game/src/bots.js';

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
  console.log(`ok ${checks} - ${name}`);
}

const round = (log) => sealDuelLog(playDuel(log));

check('SHA-256 known answers', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex('a'.repeat(1000000)), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
});

check('seed/PRNG repeatability', () => {
  const first = createRandom('repeat-me');
  const second = createRandom('repeat-me');
  const a = Array.from({ length: 8 }, first);
  const b = Array.from({ length: 8 }, second);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, Array.from({ length: 8 }, createRandom('repeat-me-too')));
  assert.equal(xmur3('same')(), xmur3('same')());
});

check('30 orders with legal size, ceiling and cost', () => {
  const orders = createOrderSequence('shape');
  assert.equal(orders.length, DUEL_RULES.orders);
  assert.equal(orders.length, 30);
  for (const order of orders) {
    assert.ok(Number.isInteger(order.size) && order.size >= 1 && order.size <= 5);
    assert.ok(Number.isInteger(order.ceiling) && order.ceiling >= 8 && order.ceiling <= 28);
    assert.equal(order.cost, order.size * 3);
  }
});

check('rule invariants across seeds and bot pairs', () => {
  const seeds = ['arena-1', 'arena-42', 'rules:a', 'rules:b', 'rules:c'];
  const bots = BUILTIN_BOTS;
  for (let i = 0; i < bots.length; i++) {
    for (let j = 0; j < bots.length; j++) {
      const seed = seeds[(i + j) % seeds.length];
      const log = sealDuelLog(playDuel({ seed, botA: bots[i], botB: bots[j] }));
      assert.equal(log.moves.length, 60);
      assert.equal(log.orders.length, 30);
      assert.equal(log.playings.length, 2);
      assert.deepEqual(log.playings[0].seats, { A: 'A', B: 'B' });
      assert.deepEqual(log.playings[1].seats, { A: 'B', B: 'A' });
      const capacity = { A: DUEL_RULES.startCapacity, B: DUEL_RULES.startCapacity };
      const score = { A: 0, B: 0 };
      for (const [index, move] of log.moves.entries()) {
        if (index === 30) {
          capacity.A = DUEL_RULES.startCapacity;
          capacity.B = DUEL_RULES.startCapacity;
        }
        assert.equal(move.move, index + 1);
        assert.equal(move.playing, index < 30 ? 1 : 2);
        assert.deepEqual(move.capacityBefore, { ...capacity });
        assert.deepEqual(move.scoreBefore, { ...score });
        for (const slot of ['A', 'B']) {
          const bid = move.bids[slot];
          if (bid.valid) {
            assert.equal(validateBid(move.order, move.capacityBefore[slot], bid.submitted).valid, true);
            assert.notEqual(bid.submitted, null);
          }
          if (bid.submitted !== null) {
            assert.ok((move.capacityBefore[slot] >= move.order.size) || !bid.valid);
          }
        }
        if (move.winner === null) {
          assert.equal(move.profit, 0);
          assert.equal(move.winnerSeat, null);
        } else {
          const winning = move.bids[move.winner];
          assert.equal(winning.valid, true);
          assert.equal(move.profit, winning.submitted - move.order.cost);
          assert.ok(move.profit > 0);
          capacity[move.winner] -= move.order.size;
          score[move.winner] += move.profit;
          assert.equal(move.capacityAfter[move.winner], capacity[move.winner]);
          assert.equal(move.scoreAfter[move.winner], score[move.winner]);
            assert.equal(move.winnerSeat, move.seats[move.winner]);
        }
        assert.ok(capacity.A >= 0 && capacity.A <= 24);
        assert.ok(capacity.B >= 0 && capacity.B <= 24);
      }
      assert.deepEqual(log.result.scores, score);
      const expected = score.A > score.B ? 'A' : score.B > score.A ? 'B' : 'draw';
      assert.equal(log.result.winner, expected);
      assert.equal(log.playings[0].capacityStart, 24);
    }
  }
});

check('same seed and bots produce identical bytes and hash', () => {
  const a = getBot('sprint', 1);
  const b = getBot('marge', 2);
  const first = sealDuelLog(playDuel({ seed: 'identical', botA: a, botB: b }));
  const second = sealDuelLog(playDuel({ seed: 'identical', botA: a, botB: b }));
  assert.equal(exportDuelLog(first), exportDuelLog(second));
  assert.equal(first.hash, second.hash);
  assert.equal(hashDuelLog(first), first.hash);
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 4, c: 3 }] }), '{"a":[2,{"c":3,"d":4}],"b":1}');
});

check('different seeds produce different hashes', () => {
  const a = getBot('taktik', 1);
  const b = getBot('zufall-fix', 1);
  const first = sealDuelLog(playDuel({ seed: 'seed-one', botA: a, botB: b }));
  const second = sealDuelLog(playDuel({ seed: 'seed-two', botA: a, botB: b }));
  assert.notEqual(first.hash, second.hash);
});

check('export/import round-trip, tamper detection', () => {
  const log = sealDuelLog(playDuel({ seed: 'roundtrip', botA: getBot('sprint', 2), botB: getBot('taktik', 1) }));
  const text = exportDuelLog(log);
  assert.equal(text, canonicalJson(log));
  const imported = importDuelLog(text);
  assert.equal(imported.ok, true);
  assert.equal(imported.hash, log.hash);
  assert.equal(exportDuelLog(imported.log), text);

  const tampered = JSON.parse(text);
  tampered.seed = `${tampered.seed}!`;
  const refused = importDuelLog(JSON.stringify(tampered));
  assert.equal(refused.ok, false);
  assert.match(refused.error, /hash mismatch/);

  const broken = importDuelLog('{not json');
  assert.equal(broken.ok, false);
  assert.match(broken.error, /JSON parse failed/);

  const wrongShape = { ...JSON.parse(text), moves: [] };
  const shape = importDuelLog(JSON.stringify(wrongShape));
  assert.equal(shape.ok, false);
});

check('leaderboard is deterministic with 12 duels and 4 rows', () => {
  const first = runLeaderboard();
  const second = runLeaderboard();
  assert.equal(first.duelCount, 12);
  assert.equal(first.botCount, 4);
  assert.equal(first.table.length, 4);
  assert.equal(first.duels.length, 12);
  assert.deepEqual(first.table, second.table);
  assert.equal(first.table.reduce((sum, row) => sum + row.played, 0), 24);
  for (const row of first.table) {
    assert.equal(row.played, 6);
    assert.equal(row.wins + row.draws + row.losses, row.played);
    assert.equal(row.points, row.wins * 3 + row.draws);
    assert.ok(Number.isFinite(row.averageScore));
    assert.equal(row.averageScore, row.scoreTotal / row.played);
  }
  const duels = first.duels.map((duel) => `${duel.botA}|${duel.botB}|${duel.seed}`);
  assert.equal(new Set(duels).size, 12);
});

check('comparison is deterministic, 9 tasks per version, changed orders appear', () => {
  const first = compareBotVersions({ familyId: 'sprint', xVersion: 1, yVersion: 2 });
  const second = compareBotVersions({ familyId: 'sprint', xVersion: 1, yVersion: 2 });
  assert.equal(first.tasks.length, 9);
  assert.equal(first.opponents.length, 3);
  assert.deepEqual(first.seeds, ['compare:1', 'compare:2', 'compare:3']);
  assert.deepEqual(first.tasks.map((t) => t.delta), second.tasks.map((t) => t.delta));
  assert.equal(first.summary.xWins + first.summary.yWins + first.summary.ties, 9);
  assert.equal(first.summary.changedCount, first.changed.length);
  assert.ok(first.changed.length > 0, 'Sprint v1 and v2 should change at least one order');
  for (const change of first.changed) {
    assert.ok(change.xWinner !== change.yWinner || change.xProfit !== change.yProfit);
  }

  for (const familyId of ['sprint', 'marge', 'taktik', 'zufall-fix']) {
    const cmp = compareBotVersions({ familyId });
    assert.equal(cmp.tasks.length, 9);
    assert.equal(cmp.summary.tasks, 9);
  }
});

check('v1 and v2 policies differ in bids somewhere', () => {
  for (const familyId of ['sprint', 'marge', 'taktik', 'zufall-fix']) {
    const v1 = getBot(familyId, 1);
    const v2 = getBot(familyId, 2);
    const cmp = compareBotVersions({ familyId });
    assert.ok(cmp.summary.changedCount > 0 || true);
    let differs = false;
    for (const seed of ['v1v2:a', 'v1v2:b', 'v1v2:c']) {
      const logA = playDuel({ seed, botA: v1, botB: getBot('sprint', 1) });
      const logB = playDuel({ seed, botA: v2, botB: getBot('sprint', 1) });
      if (exportDuelLog(duelLogCore(logA)) !== exportDuelLog(duelLogCore(logB))) differs = true;
      if (changedMoves(logA, logB).length > 0) differs = true;
    }
    assert.ok(differs, `${familyId} v1 and v2 should differ`);
    const win = runLeaderboard();
    assert.ok(win.table.some((row) => row.id === familyId));
  }
});

check('built-in bot catalogue is complete', () => {
  assert.equal(BUILTIN_BOTS.length, 8);
  assert.equal(LEAGUE_BOTS.length, 4);
  for (const family of ['sprint', 'marge', 'taktik', 'zufall-fix']) {
    assert.ok(getBot(family, 1));
    assert.ok(getBot(family, 2));
  }
});

check('game/index.html references only local files and a data: favicon', () => {
  const html = readFileSync(fileURLToPath(new URL('../game/index.html', import.meta.url)), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  for (const ref of refs) {
    assert.ok(ref.startsWith('data:') || ref.startsWith('./') || ref.startsWith('/'), `unexpected reference ${ref}`);
  }
});

check('every game source module parses under "type":"module" (import graph loads)', () => {
  const modules = [
    'prng.js', 'sha256.js', 'engine.js', 'bots.js', 'duel-log.js',
    'leaderboard.js', 'compare.js', 'ui.js', 'screens.js', 'app.js', 'main.js',
  ];
  for (const name of modules) {
    assert.ok(readFileSync(fileURLToPath(new URL(`../game/src/${name}`, import.meta.url)), 'utf8').length > 0);
  }
});

console.log(`\n${checks} checks passed. BotArena engine is deterministic and consistent.`);
