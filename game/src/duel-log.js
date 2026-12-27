// The duel log contract: canonical JSON, SHA-256 hashing, sealing, export, import validation and
// the order-by-order explanation used by the replay screen. A log is replayable without the bots.

import { sha256Hex } from './sha256.js';

export const LOG_SCHEMA = 'botarena/duel-log/v1';

export function canonicalJson(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(`canonicalJson: ${value} is not finite`);
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  throw new TypeError(`canonicalJson: a ${typeof value} has no JSON form`);
}

export function duelLogCore(log) {
  const { hash, ...core } = log;
  return core;
}

export function hashDuelLog(log) {
  return sha256Hex(canonicalJson(duelLogCore(log)));
}

export function sealDuelLog(core) {
  return { ...core, hash: hashDuelLog(core) };
}

export function exportDuelLog(log) {
  return canonicalJson(log);
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validBot(value) {
  return isObject(value) && typeof value.id === 'string' && typeof value.name === 'string' && Number.isInteger(value.version);
}

function shapeError(log) {
  if (!isObject(log)) return 'the log is not a JSON object';
  if (log.schema !== LOG_SCHEMA) return `unknown schema: ${String(log.schema)}`;
  if (typeof log.seed !== 'string') return 'the seed is missing';
  if (!isObject(log.bots) || !validBot(log.bots.A) || !validBot(log.bots.B)) return 'the bot descriptors are incomplete';
  if (!Array.isArray(log.orders) || log.orders.length !== 30) return 'the order list must hold 30 orders';
  if (!Array.isArray(log.moves) || log.moves.length !== 60) return 'the move list must hold 60 moves';
  if (!Array.isArray(log.playings) || log.playings.length !== 2) return 'the log must hold two playings';
  if (!isObject(log.result) || !['A', 'B', 'draw'].includes(log.result.winner)) return 'the result is invalid';
  if (!isObject(log.result.scores) || typeof log.result.scores.A !== 'number' || typeof log.result.scores.B !== 'number') return 'the result scores are invalid';
  if (typeof log.hash !== 'string' || !/^[0-9a-f]{64}$/.test(log.hash)) return 'the hash is missing or not 64 lowercase hex characters';
  return null;
}

export function importDuelLog(text) {
  let log;
  try {
    log = JSON.parse(String(text));
  } catch (err) {
    return { ok: false, error: `JSON parse failed: ${err.message}` };
  }
  const shape = shapeError(log);
  if (shape !== null) return { ok: false, error: shape };
  const storedHash = log.hash;
  let computedHash;
  try {
    computedHash = hashDuelLog(log);
  } catch (err) {
    return { ok: false, error: `hash failed: ${err.message}` };
  }
  if (storedHash !== computedHash) {
    return {
      ok: false,
      error: 'hash mismatch: this log was edited or came from a different engine',
      storedHash,
      computedHash,
    };
  }
  return { ok: true, log, hash: computedHash };
}

export function shortHash(hash) {
  return typeof hash === 'string' && hash.length >= 12 ? hash.slice(0, 12) : '—';
}

export function botName(log, slot) {
  return log.bots[slot]?.name ?? slot;
}

export function winnerName(log, event) {
  return event.winner === null ? null : botName(log, event.winner);
}

export function profitFor(log, event, slot) {
  return event.winner === slot ? event.profit : 0;
}

function bidPhrase(log, event, slot) {
  const bid = event.bids[slot];
  const name = botName(log, slot);
  if (bid.submitted === null) return `${name} passes`;
  if (bid.valid) return `${name} bids ${bid.submitted} (valid)`;
  return `${name} bids ${bid.submitted} (invalid: ${bid.reason})`;
}

export function explainEvent(log, event) {
  const order = event.order;
  const seatA = botName(log, event.seats.A);
  const seatB = botName(log, event.seats.B);
  const lines = [
    `Order ${event.orderNumber}: ${order.size} units, cost ${order.cost}, ceiling ${order.ceiling}.`,
    `Seat A: ${seatA}; Seat B: ${seatB}.`,
    `${bidPhrase(log, event, 'A')}; ${bidPhrase(log, event, 'B')}.`,
  ];
  if (event.winner === null) {
    lines.push('Neither bid is valid, so the order goes to nobody.');
    return lines.join(' ');
  }
  const name = winnerName(log, event);
  const winningBid = event.bids[event.winner].submitted;
  if (event.reasonCode === 'lower-bid') {
    lines.push(`The lower valid bid wins: ${name} takes it at ${winningBid}.`);
  } else if (event.reasonCode === 'only-valid-bid') {
    lines.push(`Only ${name}'s bid is valid, so it takes the order at ${winningBid}.`);
  } else if (event.reasonCode === 'seat-tie') {
    lines.push(`Both valid bids are ${winningBid}; Seat ${event.winnerSeat} wins the tie, so ${name} takes it.`);
  }
  lines.push(`Profit ${winningBid} − ${order.cost} = ${event.profit}; capacity ${event.capacityBefore[event.winner]} → ${event.capacityAfter[event.winner]}.`);
  return lines.join(' ');
}

export function changedMoves(logX, logY) {
  const found = [];
  const count = Math.min(logX.moves.length, logY.moves.length);
  for (let i = 0; i < count; i++) {
    const x = logX.moves[i];
    const y = logY.moves[i];
    const xLabel = x.winner === null ? null : x.winner === 'A' ? 'x' : 'opponent';
    const yLabel = y.winner === null ? null : y.winner === 'A' ? 'x' : 'opponent';
    const xProfit = profitFor(logX, x, 'A');
    const yProfit = profitFor(logY, y, 'A');
    if (xLabel !== yLabel || xProfit !== yProfit) {
      found.push({
        move: i + 1,
        orderNumber: x.orderNumber,
        playing: x.playing,
        xBid: x.bids.A.submitted,
        yBid: y.bids.A.submitted,
        xWinner: xLabel,
        yWinner: yLabel,
        xProfit,
        yProfit,
        xName: botName(logX, 'A'),
        yName: botName(logY, 'A'),
      });
    }
  }
  return found;
}
