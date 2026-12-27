// The five screens. Each render function is a pure composition of the shared UI pieces and the
// current engine output; actions are delegated by app.js through data-action attributes.

import { COMPARE_SEEDS } from './compare.js';
import { DUEL_RULES } from './engine.js';
import { shortHash } from './duel-log.js';
import * as ui from './ui.js';

function runButton(action, label) {
  return `<button type="button" class="btn primary" data-action="${action}">${label}</button>`;
}

export function renderArena(state) {
  const log = state.log;
  const controls = `${ui.seedField('seed', state.seed)}${ui.botField('a', state.a, 'Bot A')}${ui.botField('b', state.b, 'Bot B')}${runButton('run-arena', 'Run duel')}`;
  return `<section class="screen arena">
    ${ui.screenHead('Live duel', 'Sealed-bid arena', '30 delivery orders, played twice with the seats swapped. Lowest valid bid wins; equal bids go to Seat A.', controls)}
    ${ui.renderReceipt(log)}
    <div class="arena-grid">${ui.renderBotCard(log, 'A', state.cursor)}${ui.renderOrderCard(log, state.cursor)}${ui.renderBotCard(log, 'B', state.cursor)}</div>
    ${ui.renderTimeline(log, state.cursor, 'arena')}
    ${ui.renderTransport({ log, cursor: state.cursor, target: 'arena', autoplay: state.autoplay, speed: state.speed })}
    ${ui.statusLine(state)}
  </section>`;
}

export function renderReplay(state) {
  const log = state.replayLog;
  const controls = `${ui.seedField('replaySeed', state.replaySeed)}${ui.botField('replayA', state.replayA, 'Bot A')}${ui.botField('replayB', state.replayB, 'Bot B')}${runButton('load-replay', 'Load replay')}`;
  const imported = state.replayImported ? '<span class="status ok">Imported JSON log · hash verified</span>' : '';
  return `<section class="screen replay">
    ${ui.screenHead('Replay', 'Open a finished duel', 'Step every order from its seed or a verified JSON log. The explanation is generated from the stored move.', controls)}
    ${ui.renderReceipt(log, true)}
    ${imported}
    <div class="arena-grid">${ui.renderBotCard(log, 'A', state.replayCursor)}${ui.renderOrderCard(log, state.replayCursor, true)}${ui.renderBotCard(log, 'B', state.replayCursor)}</div>
    ${ui.renderTimeline(log, state.replayCursor, 'replay')}
    ${ui.renderTransport({ log, cursor: state.replayCursor, target: 'replay', autoplay: state.autoplay, speed: state.speed })}
    ${ui.statusLine(state)}
  </section>`;
}

function rowHtml(row, index) {
  const rank = index + 1;
  return `<tr class="${index === 0 ? 'leader-row' : ''}">
    <td class="rank${index === 0 ? ' first' : ''}">${rank}</td>
    <td><div class="bot-cell ${ui.botClass(row.id)}" style="--team:${row.id === 'sprint' ? 'var(--a)' : row.id === 'marge' ? 'var(--b)' : row.id === 'taktik' ? 'var(--violet)' : 'var(--gold)'}"><span class="team-dot"></span><span>${ui.esc(row.name)}<small>v${row.version} · ${row.ordersWon} orders won</small></span></div></td>
    <td class="num">${row.played}</td>
    <td class="num">${row.wins}</td>
    <td class="num">${row.draws}</td>
    <td class="num">${row.losses}</td>
    <td class="num pts">${row.points}</td>
    <td class="num avg">${ui.fmt1(row.averageScore)}</td>
  </tr>`;
}

export function renderLeaderboard(state) {
  const data = state.leaderboard;
  const controls = `<button type="button" class="btn ghost" data-action="run-league">Recompute</button>`;
  return `<section class="screen leaderboard">
    ${ui.screenHead('League', 'Round-robin leaderboard', 'Every pair of the four reference bots plays both seat orders. Each leg is a real duel, recomputed from the engine.', controls)}
    <div class="leaderboard-grid">
      <div class="panel table-wrap">
        <table aria-label="Round-robin leaderboard">
          <thead><tr><th>#</th><th>Bot</th><th class="num">P</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">Pts</th><th class="num">Avg score</th></tr></thead>
          <tbody>${data.table.map(rowHtml).join('')}</tbody>
        </table>
      </div>
      <aside class="panel league-side">
        <div class="panel-title">This table</div>
        <div class="side-stat"><span>Bots</span><strong>${data.botCount}</strong></div>
        <div class="side-stat"><span>Duels</span><strong>${data.duelCount}</strong></div>
        <div class="side-stat"><span>Orders</span><strong>${data.duelCount * DUEL_RULES.orders}</strong></div>
        <div class="side-stat"><span>Sealed bids</span><strong>${data.duelCount * DUEL_RULES.moves}</strong></div>
        <p class="side-note"><b>Points:</b> 3 win, 1 draw, 0 loss. <b>Average:</b> final duel score (both playings) across six legs. Every pair plays two legs with the seats swapped.</p>
        <p class="side-note">The page computes this from <code>runLeaderboard()</code>; no result is hard-coded.</p>
      </aside>
    </div>
    ${ui.statusLine(state)}
  </section>`;
}

function taskRow(task) {
  const winner = task.winner === 'x' ? 'X' : task.winner === 'y' ? 'Y' : 'tie';
  const winnerClass = task.winner === 'x' ? 'win-x' : task.winner === 'y' ? 'win-y' : 'win-tie';
  return `<tr>
    <td>${ui.esc(task.opponentName)}</td>
    <td><code>${ui.esc(task.seed)}</code></td>
    <td class="num">${task.xScore}</td>
    <td class="num">${task.yScore}</td>
    <td class="num ${task.delta > 0 ? 'win-x' : task.delta < 0 ? 'win-y' : 'win-tie'}">${task.delta > 0 ? '+' : ''}${task.delta}</td>
    <td class="${winnerClass}">${winner}</td>
  </tr>`;
}

function changedRow(change, cmp) {
  const winnerName = (label, fallback) => (label === 'x' ? `${cmp.x.name} v${cmp.x.version}` : label === 'opponent' ? fallback : 'no sale');
  return `<div class="changed"><span class="tag">${ui.esc(change.opponentName)} · ${ui.esc(change.seed)} · O${change.orderNumber} P${change.playing}</span><br>${winnerName(change.xWinner, change.opponentName)} vs ${winnerName(change.yWinner, change.opponentName)}; bids ${change.xBid ?? 'pass'} / ${change.yBid ?? 'pass'}; profit ${change.xProfit} / ${change.yProfit}.</div>`;
}

export function renderCompare(state) {
  const cmp = state.comparison;
  const controls = `<div class="field"><label for="compareFamily">Family</label><select id="compareFamily" data-field="compareFamily">${ui.familyOptions(state.compareFamily)}</select></div>
    <div class="field"><label for="compareX">Version X</label><select id="compareX" data-field="compareX">${ui.versionOptions(state.compareX)}</select></div>
    <div class="field"><label for="compareY">Version Y</label><select id="compareY" data-field="compareY">${ui.versionOptions(state.compareY)}</select></div>
    ${runButton('run-compare', 'Compare')}`;
  const shown = cmp.changed.slice(0, 8);
  return `<section class="screen compare">
    ${ui.screenHead('Version lab', 'Compare two bot versions', 'Both versions face the same three opponents on the same three seeds, from Seat A. Changed orders are listed from the stored logs.', controls)}
    <div class="compare-grid">
      <div class="panel">
        <div class="compare-summary">
          <div class="stat"><div class="stat-label">${ui.esc(cmp.x.name)} v${cmp.x.version} wins</div><div class="stat-value green">${cmp.summary.xWins}</div></div>
          <div class="stat"><div class="stat-label">${ui.esc(cmp.y.name)} v${cmp.y.version} wins</div><div class="stat-value rose">${cmp.summary.yWins}</div></div>
          <div class="stat"><div class="stat-label">Ties</div><div class="stat-value">${cmp.summary.ties}</div></div>
          <div class="stat"><div class="stat-label">Avg Δ X−Y</div><div class="stat-value gold">${cmp.summary.averageDelta > 0 ? '+' : ''}${ui.fmt1(cmp.summary.averageDelta)}</div></div>
        </div>
        <table class="task-table" aria-label="Version comparison tasks">
          <thead><tr><th>Opponent</th><th>Seed</th><th class="num">X</th><th class="num">Y</th><th class="num">Δ</th><th>Win</th></tr></thead>
          <tbody>${cmp.tasks.map(taskRow).join('')}</tbody>
        </table>
      </div>
      <div>
        <div class="panel">
          <div class="panel-title">Orders where the result changed · ${cmp.summary.changedCount}</div>
          <div class="changed-list">${shown.length === 0 ? '<div class="empty">No changed orders on these tasks.</div>' : shown.map((change) => changedRow(change, cmp)).join('')}${cmp.changed.length > shown.length ? `<div class="status">${cmp.changed.length - shown.length} more changed moves are in the logs.</div>` : ''}</div>
        </div>
        <div class="dev-strip" style="margin-top:9px">
          <div class="panel-title">Developer interface</div>
          <div class="code">const bot = {
  id: "sprint", name: "Sprint", version: 1,
  decide(state) {
    return state.order.cost + 1; // integer, or null to pass
  }
};</div>
          <div class="dev-actions"><button type="button" class="btn small" data-action="copy-log">Copy current log</button><button type="button" class="btn small" data-action="export-log">Export JSON</button><button type="button" class="btn small ghost" data-action="tab" data-screen="developer">Developer page</button></div>
          ${ui.statusLine(state)}
        </div>
      </div>
    </div>
  </section>`;
}

export function renderDeveloper(state) {
  const log = state.replayLog ?? state.log;
  const controls = '';
  return `<section class="screen developer">
    ${ui.screenHead('Build', 'Developer page', 'A bot is a deterministic function of visible state. A log is the complete, hash-sealed record of a duel.', controls)}
    <div class="developer-grid">
      <div class="panel">
        <div class="dev-section">
          <h3>Bot interface</h3>
          <p>Add an object to <code>game/src/bots.js</code>. <code>decide(state)</code> returns a whole-number bid or <code>null</code> to pass.</p>
          <div class="code">const bot = {
  id: "my-bot",
  name: "My bot",
  version: 1,
  decide(state) {
    const { order, capacity, score, ordersLeft } = state;
    if (capacity &lt; order.size) return null;
    return order.cost + 1;
  }
};</div>
        </div>
        <div class="dev-section">
          <h3>Visible state</h3>
          <ul>
            <li><code>order</code>: <code>size</code>, <code>ceiling</code>, <code>cost</code> for the current order.</li>
            <li><code>capacity</code>, <code>score</code>: this bot only; the opponent's is never exposed.</li>
            <li><code>seat</code>, <code>playing</code>, <code>orderIndex</code>, <code>ordersLeft</code>.</li>
            <li><code>history</code>: completed public moves; <code>random()</code>: this bot's seeded stream.</li>
          </ul>
        </div>
        <div class="dev-section">
          <h3>Add a bot in three steps</h3>
          <p>1. Copy an existing object in <code>bots.js</code>. 2. Change id, name, version and <code>decide</code>. 3. Reload the page; the new bot appears in the selectors and the league if it is in <code>LEAGUE_BOTS</code>.</p>
          <p>No build step, no network, no <code>eval</code>: the page only runs the modules shipped with it.</p>
        </div>
      </div>
      <div class="panel">
        <div class="dev-section">
          <h3>Duel log · <code>botarena/duel-log/v1</code></h3>
          <div class="hash-full">${ui.esc(log.hash)}</div>
          <div class="status">Seed <b>${ui.esc(log.seed)}</b> · ${log.moves.length} moves · ${log.orders.length} orders</div>
        </div>
        <div class="dev-section">
          <h3>Export and import</h3>
          <textarea class="log-box" data-field="importText" spellcheck="false" placeholder="Paste a duel-log JSON here, or choose a file.">${ui.esc(state.importText)}</textarea>
          <div class="dev-actions">
            <label class="btn small">Choose file<input type="file" accept=".json,application/json" data-import-file hidden></label>
            <button type="button" class="btn small primary" data-action="import-log">Import log</button>
            <button type="button" class="btn small" data-action="export-log">Export JSON</button>
            <button type="button" class="btn small" data-action="copy-log">Copy canonical</button>
          </div>
          ${ui.statusLine(state)}
          <p class="status">Export writes the canonical bytes, hash included. Import recomputes the hash and refuses a mismatch.</p>
        </div>
        <div class="dev-section">
          <h3>Determinism</h3>
          <p>The engine uses xmur3 + Mulberry32, integer-only rules and canonical JSON. The same seed and bot versions produce byte-identical logs in Node and Chrome.</p>
          <div class="dev-actions"><button type="button" class="btn small" data-action="determinism-check">Check current log</button></div>
          <p class="status">Full hash shown above. Short hash: <code>${ui.esc(shortHash(log.hash))}</code>.</p>
        </div>
        <div class="dev-section">
          <h3>Functions the app exposes</h3>
          <p><code>playDuel</code>, <code>sealDuelLog</code>, <code>exportDuelLog</code>, <code>importDuelLog</code>, <code>runLeaderboard</code>, <code>compareBotVersions</code>, <code>explainEvent</code>.</p>
        </div>
      </div>
    </div>
    ${ui.statusLine(state)}
  </section>`;
}

export const COMPARE_DEFAULT_SEEDS = COMPARE_SEEDS;
