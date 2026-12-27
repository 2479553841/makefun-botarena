// The sealed-bid duel engine. It is pure and synchronous: generate 30 orders from a seed, play
// them twice with seats swapped, validate every bid, award each order, and return the complete
// log core. No DOM, clock, locale or network is touched here.

import { botRandom, createRandom } from './prng.js';

export const DUEL_RULES = Object.freeze({
  orders: 30,
  minSize: 1,
  maxSize: 5,
  minCeiling: 8,
  maxCeiling: 28,
  startCapacity: 24,
  costPerUnit: 3,
  playings: 2,
  moves: 60,
});

const COST_PER_UNIT = DUEL_RULES.costPerUnit;

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

function botDescriptor(bot) {
  if (!bot || typeof bot !== 'object') throw new TypeError('playDuel: a bot descriptor is required');
  if (typeof bot.id !== 'string' || typeof bot.name !== 'string' || !Number.isInteger(bot.version)) {
    throw new TypeError('playDuel: a bot needs id, name and an integer version');
  }
  return Object.freeze({ id: bot.id, name: bot.name, version: bot.version });
}

export function createOrderSequence(seedText) {
  const random = createRandom(String(seedText));
  const orders = [];
  for (let i = 0; i < DUEL_RULES.orders; i++) {
    const size = DUEL_RULES.minSize + Math.floor(random() * (DUEL_RULES.maxSize - DUEL_RULES.minSize + 1));
    const ceiling = DUEL_RULES.minCeiling + Math.floor(random() * (DUEL_RULES.maxCeiling - DUEL_RULES.minCeiling + 1));
    orders.push(freeze({
      index: i,
      number: i + 1,
      size,
      ceiling,
      cost: size * COST_PER_UNIT,
    }));
  }
  return Object.freeze(orders);
}

export function validateBid(order, capacity, bid) {
  if (typeof bid !== 'number' || !Number.isFinite(bid)) return { valid: false, reason: 'bid is not a finite number' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'bid is not a whole number' };
  if (capacity < order.size) return { valid: false, reason: `needs ${order.size} capacity, has ${capacity}` };
  if (bid <= order.cost) return { valid: false, reason: `must be above cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `above ceiling ${order.ceiling}` };
  return { valid: true, reason: null };
}

function decide(bot, state) {
  if (typeof bot.decide !== 'function') {
    return { submitted: null, valid: false, reason: 'bot has no decide function' };
  }
  let raw;
  try {
    raw = bot.decide(state);
  } catch (err) {
    const message = err && typeof err.message === 'string' ? err.message.slice(0, 120) : 'unknown error';
    return { submitted: null, valid: false, reason: `bot error: ${message}` };
  }
  if (raw === null || raw === undefined) return { submitted: null, valid: false, reason: 'passed' };
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return { submitted: null, valid: false, reason: 'bid is not a finite number' };
  }
  const check = validateBid(state.order, state.capacity, raw);
  return { submitted: raw, valid: check.valid, reason: check.reason };
}

function makeState(seat, playing, orderIndex, ordersLeft, order, capacity, score, history, random) {
  return freeze({
    seat,
    playing,
    orderIndex,
    ordersLeft,
    order,
    capacity,
    score,
    history: Object.freeze(history.slice()),
    random,
  });
}

export function playDuel({ seed, botA, botB }) {
  if (!botA || !botB) throw new TypeError('playDuel: two bots are required');
  const seedText = String(seed);
  const orders = createOrderSequence(seedText);
  const bots = { A: botDescriptor(botA), B: botDescriptor(botB) };
  const source = { A: botA, B: botB };
  const scores = { A: 0, B: 0 };
  const moves = [];
  const playings = [];

  for (let playing = 1; playing <= DUEL_RULES.playings; playing++) {
    const seatOf = playing === 1 ? { A: 'A', B: 'B' } : { A: 'B', B: 'A' };
    const capacity = { A: DUEL_RULES.startCapacity, B: DUEL_RULES.startCapacity };
    const streams = {
      A: botRandom(seedText, bots.A.id, bots.A.version, playing),
      B: botRandom(seedText, bots.B.id, bots.B.version, playing),
    };
    playings.push(freeze({
      playing,
      seats: { A: seatOf.A, B: seatOf.B },
      capacityStart: DUEL_RULES.startCapacity,
    }));

    for (let i = 0; i < orders.length; i++) {
      const order = orders[i];
      const before = { A: capacity.A, B: capacity.B };
      const scoreBefore = { A: scores.A, B: scores.B };
      const stateA = makeState(seatOf.A, playing, i, orders.length - i, order, capacity.A, scores.A, moves, streams.A);
      const stateB = makeState(seatOf.B, playing, i, orders.length - i, order, capacity.B, scores.B, moves, streams.B);
      const bidA = decide(source.A, stateA);
      const bidB = decide(source.B, stateB);

      let winner = null;
      let winnerSeat = null;
      let reasonCode = 'no-valid-bid';
      if (bidA.valid && bidB.valid) {
        if (bidA.submitted < bidB.submitted) {
          winner = 'A';
          reasonCode = 'lower-bid';
        } else if (bidB.submitted < bidA.submitted) {
          winner = 'B';
          reasonCode = 'lower-bid';
        } else {
          winner = seatOf.A === 'A' ? 'A' : 'B';
          reasonCode = 'seat-tie';
        }
        winnerSeat = winner === 'A' ? seatOf.A : seatOf.B;
      } else if (bidA.valid) {
        winner = 'A';
        winnerSeat = seatOf.A;
        reasonCode = 'only-valid-bid';
      } else if (bidB.valid) {
        winner = 'B';
        winnerSeat = seatOf.B;
        reasonCode = 'only-valid-bid';
      }

      const profit = winner === null ? 0 : (winner === 'A' ? bidA.submitted : bidB.submitted) - order.cost;
      if (winner !== null) {
        capacity[winner] -= order.size;
        scores[winner] += profit;
      }

      const event = freeze({
        move: moves.length + 1,
        playing,
        orderIndex: order.index,
        orderNumber: order.number,
        order,
        seats: { A: seatOf.A, B: seatOf.B },
        bids: { A: bidA, B: bidB },
        winner,
        winnerSeat,
        reasonCode,
        capacityBefore: before,
        capacityAfter: { A: capacity.A, B: capacity.B },
        scoreBefore,
        scoreAfter: { A: scores.A, B: scores.B },
        profit,
      });
      moves.push(event);
    }
  }

  const winner = scores.A > scores.B ? 'A' : scores.B > scores.A ? 'B' : 'draw';
  return {
    schema: 'botarena/duel-log/v1',
    engine: 'botarena-engine/1',
    seed: seedText,
    rules: DUEL_RULES,
    bots,
    orders,
    playings: Object.freeze(playings),
    moves: Object.freeze(moves),
    result: { winner, scores: { A: scores.A, B: scores.B } },
  };
}

export function finalMove(log) {
  return log.moves[log.moves.length - 1];
}

export function resultText(log) {
  if (log.result.winner === 'draw') return 'Draw';
  return `${log.bots[log.result.winner].name} wins`;
}
