// Presentation helpers: escaping, formatting, the shared receipt, bot cards, the order card, the
// 60-move timeline, transport controls and the app shell. No engine decisions live here.

import { DUEL_RULES } from './engine.js';
import { botName, explainEvent, shortHash, winnerName } from './duel-log.js';
import { BUILTIN_BOTS, getBot } from './bots.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

export function fmtInt(value) {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function fmt1(value) {
  return Number(value).toFixed(1);
}

export function pct(value, max) {
  if (!max) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}

export function botValue(bot) {
  return `${bot.id}@${bot.version}`;
}

export function parseBotValue(value, fallback = 'sprint@1') {
  const text = typeof value === 'string' && value.includes('@') ? value : fallback;
  const [id, versionText] = text.split('@');
  const bot = getBot(id, Number(versionText));
  return bot ?? getBot('sprint', 1);
}

export function botClass(id) {
  if (id === 'sprint') return 'sprint';
  if (id === 'marge') return 'marge';
  if (id === 'taktik') return 'taktik';
  if (id === 'zufall-fix') return 'zufall';
  return 'sprint';
}

export function botOptions(selectedValue) {
  return BUILTIN_BOTS.map((bot) => {
    const value = botValue(bot);
    return `<option value="${esc(value)}"${value === selectedValue ? ' selected' : ''}>${esc(bot.name)} v${bot.version}</option>`;
  }).join('');
}

export function versionOptions(selected) {
  return [1, 2].map((version) => `<option value="${version}"${Number(selected) === version ? ' selected' : ''}>v${version}</option>`).join('');
}

export function familyOptions(selectedId) {
  return ['sprint', 'marge', 'taktik', 'zufall-fix'].map((id) => {
    const name = id === 'zufall-fix' ? 'Zufall-fix' : id.charAt(0).toUpperCase() + id.slice(1);
    return `<option value="${id}"${id === selectedId ? ' selected' : ''}>${name}</option>`;
  }).join('');
}

export function seedField(field, value) {
  return `<div class="field"><label for="${field}">Seed</label><input class="seed" id="${field}" data-field="${field}" value="${esc(value)}" spellcheck="false" autocomplete="off"></div>`;
}

export function botField(field, value, label) {
  return `<div class="field"><label for="${field}">${esc(label)}</label><select id="${field}" data-field="${field}">${botOptions(value)}</select></div>`;
}

export function renderReceipt(log, replay = false) {
  return `<section class="receipt${replay ? ' replay-receipt' : ''}" aria-label="Seed and duel-log hash">
    <div class="receipt-item"><span class="receipt-label">Seed</span><span class="receipt-value" data-seed>${esc(log.seed)}</span></div>
    <div class="receipt-divider"></div>
    <div class="receipt-item"><span class="receipt-label">Duel-log hash · SHA-256</span><span class="receipt-value mono" data-hash>${esc(shortHash(log.hash))}</span></div>
    <div class="receipt-note"><strong>Same seed, same bytes.</strong><br>The full 64-hex hash is on the Developer page.</div>
  </section>`;
}

function familyBlurb(bot) {
  return getBot(bot.id, bot.version)?.blurb ?? '';
}

export function renderBotCard(log, slot, cursor) {
  const event = cursor >= 0 ? log.moves[cursor] : null;
  const bot = log.bots[slot];
  const capacity = event ? event.capacityAfter[slot] : DUEL_RULES.startCapacity;
  const score = event ? event.scoreAfter[slot] : 0;
  const seat = event ? (event.seats.A === slot ? 'A' : 'B') : slot === 'A' ? 'A' : 'B';
  const playing = event ? event.playing : 1;
  const wins = event ? log.moves.slice(0, cursor + 1).filter((move) => move.winner === slot).length : 0;
  const capPct = pct(capacity, DUEL_RULES.startCapacity);
  const blurb = familyBlurb(bot);
  return `<article class="bot-card ${slot === 'A' ? 'a' : 'b'}" title="${esc(blurb)}">
    <div class="bot-top">
      <div><div class="bot-name">${esc(bot.name)}</div><div class="bot-version">v${bot.version} · ${esc(blurb.split(':')[0])}</div></div>
      <span class="seat-badge">Seat ${seat}</span>
    </div>
    <div>
      <div class="score-label">Total points</div>
      <div class="score">${fmtInt(score)}<small>pts</small></div>
    </div>
    <div>
      <div class="cap-head"><span class="cap-label">Capacity · playing ${playing}</span><span class="cap-value">${capacity} / ${DUEL_RULES.startCapacity}</span></div>
      <div class="cap-bar"><div class="cap-fill" style="width:${capPct.toFixed(1)}%"></div></div>
    </div>
    <div class="bot-foot"><span>Orders won <strong>${wins}</strong></span><span>${event ? `move ${event.move}/60` : 'ready'}</span></div>
  </article>`;
}

function renderBid(log, slot, event) {
  const bot = log.bots[slot];
  const bid = event ? event.bids[slot] : null;
  const winner = event !== null && event.winner === slot;
  const value = bid === null ? '—' : bid.submitted === null ? 'PASS' : fmtInt(bid.submitted);
  const note = bid === null ? 'sealed' : bid.valid ? 'valid bid' : esc(bid.reason);
  const classes = ['bid', slot === 'A' ? 'a' : 'b', winner ? 'winner' : '', bid !== null && !bid.valid ? 'invalid' : ''].join(' ').trim();
  return `<div class="${classes}">
    <div class="bid-bot"><span>${esc(bot.name)}</span><span>Seat ${event ? (event.seats.A === slot ? 'A' : 'B') : slot}</span></div>
    <div class="bid-value">${value}</div>
    <div class="bid-note">${note}</div>
  </div>`;
}

export function renderOrderCard(log, cursor, replay = false) {
  const event = cursor >= 0 ? log.moves[cursor] : null;
  const order = event ? event.order : log.orders[0];
  const playing = event ? event.playing : 1;
  const seatA = botName(log, event ? event.seats.A : 'A');
  const seatB = botName(log, event ? event.seats.B : 'B');
  let banner;
  if (event === null) {
    banner = `<div class="banner neutral">Bids sealed <small>both commit before either is revealed</small></div>`;
  } else if (event.winner === null) {
    banner = `<div class="banner none">No sale <small>neither bid was valid</small></div>`;
  } else {
    const detail = event.reasonCode === 'seat-tie' ? 'seat tie-break' : event.reasonCode === 'lower-bid' ? 'lower valid bid' : 'only valid bid';
    banner = `<div class="banner">${esc(winnerName(log, event))} wins the order <small>${detail}</small></div>`;
  }
  const explanation = event
    ? `<div class="why-label">Why this order was won</div>${esc(explainEvent(log, event))}`
    : 'Both bots see the order size, its ceiling and their own capacity. Neither sees the other bid.';
  return `<article class="order-card${replay ? ' replay-card' : ''}">
    <div class="order-top">
      <div>
        <div class="order-kicker">Playing ${playing} / ${DUEL_RULES.playings} · move ${event ? event.move : '—'} / ${DUEL_RULES.moves}</div>
        <div class="order-title">Order ${String(order.number).padStart(2, '0')}<span> / ${DUEL_RULES.orders}</span></div>
      </div>
      <div class="order-seat-note">Seat A: <b>${esc(seatA)}</b><br>Seat B: <b>${esc(seatB)}</b></div>
    </div>
    <div class="meta-row">
      <div class="meta"><div class="meta-label">Size</div><div class="meta-value">${order.size}<small>units</small></div></div>
      <div class="meta"><div class="meta-label">Ceiling</div><div class="meta-value">${order.ceiling}<small>pts</small></div></div>
      <div class="meta"><div class="meta-label">Cost</div><div class="meta-value">${order.cost}<small>pts</small></div></div>
    </div>
    <div class="bids">${renderBid(log, 'A', event)}${renderBid(log, 'B', event)}</div>
    ${banner}
    <div class="explain">${explanation}</div>
  </article>`;
}

export function renderTimeline(log, cursor, target) {
  const rows = [1, 2].map((playing) => {
    const cells = [];
    for (let orderIndex = 0; orderIndex < DUEL_RULES.orders; orderIndex++) {
      const index = (playing - 1) * DUEL_RULES.orders + orderIndex;
      const move = log.moves[index];
      const revealed = cursor >= 0 && index <= cursor;
      const classes = ['cell', move.winner === 'A' ? 'a' : move.winner === 'B' ? 'b' : 'none', revealed ? '' : 'future', index === cursor ? 'current' : ''].filter(Boolean).join(' ');
      cells.push(`<button type="button" class="${classes}" data-action="jump" data-target="${target}" data-move="${index}" aria-label="Jump to order ${orderIndex + 1}, playing ${playing}" title="Order ${orderIndex + 1} · playing ${playing} · ${move.winner === null ? 'no sale' : move.winner === 'A' ? botName(log, 'A') : botName(log, 'B')}"></button>`);
    }
    return `<div class="timeline-row"><span class="playing-label">P${playing}</span><div class="cells">${cells.join('')}</div></div>`;
  }).join('');
  return `<section class="timeline" aria-label="Duel timeline">
    <div class="timeline-head"><span class="timeline-title">30 orders × 2 seat playings</span><span class="legend"><span><i style="background:var(--a)"></i>Seat A wins</span><span><i style="background:var(--b)"></i>Seat B wins</span><span><i style="background:#35415c"></i>No sale</span></span></div>
    ${rows}
  </section>`;
}

export function renderTransport({ log, cursor, target, autoplay, speed }) {
  const has = Boolean(log);
  const atEnd = has && cursor >= DUEL_RULES.moves - 1;
  const playLabel = autoplay ? 'Pause' : atEnd ? 'Replay' : 'Play';
  return `<div class="transport" aria-label="Replay controls">
    <button type="button" class="btn primary" data-action="toggle-play" data-target="${target}"${has ? '' : ' disabled'}>${playLabel}</button>
    <button type="button" class="btn" data-action="step-back" data-target="${target}"${has ? '' : ' disabled'}>Step back</button>
    <button type="button" class="btn" data-action="step-forward" data-target="${target}"${has ? '' : ' disabled'}>Step forward</button>
    <select class="btn speed" data-field="speed" aria-label="Playback speed"><option value="0.5"${speed === 0.5 ? ' selected' : ''}>0.5×</option><option value="1"${speed === 1 ? ' selected' : ''}>1×</option><option value="2"${speed === 2 ? ' selected' : ''}>2×</option></select>
    <span class="transport-status">${has ? `Move <strong>${cursor + 1}</strong> / ${DUEL_RULES.moves}` : 'Ready · 60 sealed bids'}</span>
    <span class="spacer"></span>
    <span class="transport-status">${has ? `${esc(shortHash(log.hash))} · deterministic` : 'Run a duel to begin'}</span>
  </div>`;
}

export function renderShell(state, content) {
  const tabs = [
    ['arena', 'Arena'],
    ['replay', 'Replay'],
    ['leaderboard', 'Leaderboard'],
    ['compare', 'Compare'],
    ['developer', 'Developer'],
  ].map(([id, label]) => `<button type="button" data-action="tab" data-screen="${id}" class="${state.screen === id ? 'active' : ''}"${state.screen === id ? ' aria-current="page"' : ''}>${label}</button>`).join('');
  return `<div class="app">
    <header class="topbar">
      <div class="brand"><div class="brand-mark" aria-hidden="true"></div><div><div class="brand-title">BOTARENA</div><div class="brand-sub">Sealed-bid delivery duels</div></div></div>
      <nav class="nav" aria-label="Screens">${tabs}</nav>
      <div class="top-meta"><strong>${state.shot ? 'Capture mode' : 'Offline · deterministic'}</strong><br>30 orders · 60 sealed bids</div>
    </header>
    <main class="main">${content}</main>
    <footer class="foot"><span><b>BotArena</b> · every result is computed by the duel engine</span><span>Same seed → same duel → same log hash</span></footer>
  </div>`;
}

export function screenHead(kicker, title, sub, controls) {
  return `<div class="screen-head">
    <div><div class="kicker">${esc(kicker)}</div><h1 class="screen-title">${esc(title)}</h1><p class="screen-sub">${esc(sub)}</p></div>
    <div class="controls">${controls}</div>
  </div>`;
}

export function statusLine(state) {
  if (!state.status) return '';
  const cls = state.statusKind === 'ok' ? 'status ok' : state.statusKind === 'bad' ? 'status bad' : 'status';
  return `<div class="${cls}" role="status">${esc(state.status)}</div>`;
}
