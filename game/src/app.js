// Application state, delegated controls, autoplay, JSON download/copy, import and the browser
// self-test. The screens themselves are in screens.js; the engine never reads from this module.

import { playDuel } from './engine.js';
import { getBot, getFamily } from './bots.js';
import { exportDuelLog, importDuelLog, sealDuelLog, shortHash } from './duel-log.js';
import { runLeaderboard } from './leaderboard.js';
import { compareBotVersions } from './compare.js';
import { botValue, parseBotValue, renderShell } from './ui.js';
import { renderArena, renderCompare, renderDeveloper, renderLeaderboard, renderReplay } from './screens.js';

const params = new URLSearchParams(window.location.search);
const SCREENS = new Set(['arena', 'replay', 'leaderboard', 'compare', 'developer']);

function initialBot(name) {
  const id = params.get(name) ?? (name === 'a' ? 'sprint' : 'marge');
  const version = Number(params.get(name === 'a' ? 'av' : 'bv') ?? 1);
  return getBot(id, version) ?? getBot(name === 'a' ? 'sprint' : 'marge', 1);
}

function clampStep(value) {
  const n = Number.parseInt(value ?? '', 10);
  if (!Number.isInteger(n)) return -1;
  return Math.max(-1, Math.min(59, n));
}

function initialVersion(name, fallback) {
  const n = Number(params.get(name) ?? fallback);
  return n === 2 ? 2 : 1;
}

const first = initialBot('a');
const second = initialBot('b');
const sceneParam = params.get('scene');
const familyParam = getFamily(params.get('family') ?? '') ? params.get('family') : 'sprint';

const state = {
  screen: SCREENS.has(sceneParam) ? sceneParam : 'arena',
  seed: params.get('seed') ?? 'arena-1',
  a: botValue(first),
  b: botValue(second),
  log: null,
  cursor: clampStep(params.get('step')),
  replaySeed: params.get('rseed') ?? params.get('seed') ?? 'arena-1',
  replayA: botValue(first),
  replayB: botValue(second),
  replayLog: null,
  replayCursor: clampStep(params.get('rstep') ?? params.get('step')),
  replayImported: false,
  autoplay: false,
  speed: 1,
  timer: null,
  leaderboard: null,
  comparison: null,
  compareFamily: familyParam,
  compareX: initialVersion('x', 1),
  compareY: initialVersion('y', 2),
  importText: '',
  status: '',
  statusKind: '',
  shot: params.get('shot') === '1',
  selftest: params.get('selftest') === '1',
};

function buildLog(seed, aValue, bValue) {
  const botA = parseBotValue(aValue, 'sprint@1');
  const botB = parseBotValue(bValue, 'marge@1');
  return sealDuelLog(playDuel({ seed: String(seed), botA, botB }));
}

function setStatus(message, kind = '') {
  state.status = message;
  state.statusKind = kind;
}

function freshComparison() {
  return compareBotVersions({
    familyId: state.compareFamily,
    xVersion: Number(state.compareX),
    yVersion: Number(state.compareY),
  });
}

function ensureScreenData() {
  if (state.screen === 'leaderboard' && state.leaderboard === null) state.leaderboard = runLeaderboard();
  if (state.screen === 'compare' && state.comparison === null) state.comparison = freshComparison();
}

function screenHtml() {
  if (state.screen === 'arena') return renderArena(state);
  if (state.screen === 'replay') return renderReplay(state);
  if (state.screen === 'leaderboard') return renderLeaderboard(state);
  if (state.screen === 'compare') return renderCompare(state);
  return renderDeveloper(state);
}

function render() {
  ensureScreenData();
  const app = document.getElementById('app');
  if (!app) return;
  app.innerHTML = renderShell(state, screenHtml());
  document.body.classList.toggle('shot', state.shot);
}

function stopAuto() {
  if (state.timer !== null) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  state.autoplay = false;
}

function currentCursor(target) {
  return target === 'replay' ? state.replayCursor : state.cursor;
}

function setCursor(target, value) {
  const cursor = Math.max(-1, Math.min(59, value));
  if (target === 'replay') state.replayCursor = cursor;
  else state.cursor = cursor;
}

function currentLog(target) {
  return target === 'replay' ? state.replayLog : state.log;
}

function schedule() {
  if (state.timer !== null) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  if (!state.autoplay) return;
  const target = state.screen === 'replay' ? 'replay' : 'arena';
  const log = currentLog(target);
  const cursor = currentCursor(target);
  if (!log || cursor >= 59) {
    state.autoplay = false;
    render();
    return;
  }
  const delay = Math.max(80, 900 / state.speed);
  state.timer = setTimeout(() => {
    state.timer = null;
    if (!state.autoplay) return;
    setCursor(target, currentCursor(target) + 1);
    render();
    schedule();
  }, delay);
}

function startPlay(target) {
  const log = currentLog(target);
  if (!log) return;
  if (currentCursor(target) >= 59) setCursor(target, -1);
  state.autoplay = true;
  render();
  schedule();
}

function navigate(screen) {
  if (!SCREENS.has(screen)) return;
  stopAuto();
  state.screen = screen;
  setStatus('', '');
  ensureScreenData();
  render();
}

function runArena() {
  state.log = buildLog(state.seed, state.a, state.b);
  state.cursor = -1;
  state.status = '';
  state.statusKind = '';
  state.autoplay = true;
  render();
  schedule();
}

function loadReplay() {
  state.replayLog = buildLog(state.replaySeed, state.replayA, state.replayB);
  state.replayCursor = 0;
  state.replayImported = false;
  state.autoplay = false;
  setStatus('', '');
  render();
}

function downloadLog(log) {
  const text = exportDuelLog(log);
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  const safeSeed = log.seed.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '') || 'duel';
  anchor.download = `botarena-${safeSeed}-${shortHash(log.hash)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  setStatus(`Exported ${anchor.download}`, 'ok');
  render();
}

async function copyLog(log) {
  const text = exportDuelLog(log);
  try {
    await navigator.clipboard.writeText(text);
    setStatus('Canonical duel log copied to the clipboard.', 'ok');
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
      setStatus('Canonical duel log copied to the clipboard.', 'ok');
    } catch {
      setStatus('Clipboard is unavailable in this browser.', 'bad');
    }
    area.remove();
  }
  render();
}

function importLog() {
  const text = state.importText.trim();
  if (text === '') {
    setStatus('Paste a duel-log JSON or choose a .json file first.', 'bad');
    render();
    return;
  }
  const result = importDuelLog(text);
  if (!result.ok) {
    const suffix = result.computedHash ? ` (stored ${shortHash(result.storedHash)}, computed ${shortHash(result.computedHash)})` : '';
    setStatus(`${result.error}${suffix}`, 'bad');
    render();
    return;
  }
  state.replayLog = result.log;
  state.replaySeed = result.log.seed;
  state.replayA = botValue(result.log.bots.A);
  state.replayB = botValue(result.log.bots.B);
  state.replayCursor = 0;
  state.replayImported = true;
  state.screen = 'replay';
  state.autoplay = false;
  setStatus('Imported JSON log; hash verified.', 'ok');
  render();
}

function determinismCheck() {
  const source = state.replayLog ?? state.log;
  const logA = buildLog(source.seed, botValue(source.bots.A), botValue(source.bots.B));
  const logB = buildLog(source.seed, botValue(source.bots.A), botValue(source.bots.B));
  const same = exportDuelLog(logA) === exportDuelLog(logB) && logA.hash === logB.hash;
  setStatus(
    same ? `Deterministic: two runs produced ${shortHash(logA.hash)} byte for byte.` : 'Determinism check failed: the two runs differ.',
    same ? 'ok' : 'bad',
  );
  render();
}

function handleAction(element) {
  const action = element.dataset.action;
  const target = element.dataset.target;
  if (action === 'tab') return navigate(element.dataset.screen);
  if (action === 'run-arena') return runArena();
  if (action === 'load-replay') return loadReplay();
  if (action === 'run-league') {
    state.leaderboard = runLeaderboard();
    return render();
  }
  if (action === 'run-compare') {
    state.comparison = freshComparison();
    return render();
  }
  if (action === 'toggle-play') {
    if (state.autoplay) {
      stopAuto();
      return render();
    }
    return startPlay(target);
  }
  if (action === 'step-back') {
    stopAuto();
    setCursor(target, currentCursor(target) - 1);
    return render();
  }
  if (action === 'step-forward') {
    stopAuto();
    setCursor(target, currentCursor(target) + 1);
    return render();
  }
  if (action === 'jump') {
    stopAuto();
    setCursor(target, Number(element.dataset.move));
    return render();
  }
  if (action === 'export-log') return downloadLog(state.replayLog ?? state.log);
  if (action === 'copy-log') return copyLog(state.replayLog ?? state.log);
  if (action === 'import-log') return importLog();
  if (action === 'determinism-check') return determinismCheck();
  return undefined;
}

function readSeedInput(field, value) {
  if (field === 'seed') state.seed = value;
  else if (field === 'replaySeed') state.replaySeed = value;
  else if (field === 'importText') state.importText = value;
}

function bindEvents() {
  const app = document.getElementById('app');
  if (!app) return;
  app.addEventListener('click', (event) => {
    const element = event.target.closest('[data-action]');
    if (element) handleAction(element);
  });
  app.addEventListener('input', (event) => {
    const target = event.target;
    if (!target.matches('[data-field]')) return;
    const field = target.dataset.field;
    if (field === 'seed' || field === 'replaySeed' || field === 'importText') readSeedInput(field, target.value);
  });
  app.addEventListener('change', (event) => {
    const target = event.target;
    if (target.matches('[data-import-file]')) {
      const file = target.files && target.files[0];
      if (!file) return;
      file.text().then((text) => {
        state.importText = text;
        setStatus(`Loaded ${file.name}; press Import log to verify it.`, '');
        render();
      }).catch(() => {
        setStatus(`Could not read ${file.name}.`, 'bad');
        render();
      });
      return;
    }
    if (!target.matches('[data-field]')) return;
    const field = target.dataset.field;
    if (field === 'speed') {
      state.speed = Number(target.value) === 0.5 ? 0.5 : Number(target.value) === 2 ? 2 : 1;
      if (state.autoplay) schedule();
      return render();
    }
    if (field === 'compareFamily') state.compareFamily = target.value;
    else if (field === 'compareX') state.compareX = Number(target.value);
    else if (field === 'compareY') state.compareY = Number(target.value);
    else if (field === 'seed') state.seed = target.value;
    else if (field === 'replaySeed') state.replaySeed = target.value;
    else if (field === 'a') state.a = target.value;
    else if (field === 'b') state.b = target.value;
    else if (field === 'replayA') state.replayA = target.value;
    else if (field === 'replayB') state.replayB = target.value;
    render();
  });
}

function runSelfTest() {
  const report = {
    ok: false,
    checks: {},
    errors: [...(window.__bootErrors ?? [])],
    externalResources: [],
    externalRefs: [],
  };
  const previousError = console.error;
  console.error = (...args) => {
    report.errors.push(args.map((arg) => String(arg)).join(' '));
    previousError.apply(console, args);
  };
  try {
    const a = getBot('sprint', 1);
    const b = getBot('marge', 1);
    const logA = sealDuelLog(playDuel({ seed: 'selftest:determinism', botA: a, botB: b }));
    const logB = sealDuelLog(playDuel({ seed: 'selftest:determinism', botA: a, botB: b }));
    const sameSeedSameBytes = exportDuelLog(logA) === exportDuelLog(logB);
    const sameHash = logA.hash === logB.hash;
    state.screen = 'arena';
    state.seed = logA.seed;
    state.a = botValue(a);
    state.b = botValue(b);
    state.log = logA;
    state.cursor = -1;
    state.autoplay = false;
    render();
    const seedShown = document.querySelector('[data-seed]')?.textContent === logA.seed;
    const hashShown = document.querySelector('[data-hash]')?.textContent === shortHash(logA.hash);
    state.cursor = 0;
    render();
    const currentCells = document.querySelectorAll('.cell.current').length;
    state.cursor = 29;
    render();
    state.cursor = 30;
    render();
    state.cursor = 59;
    render();
    const finalBanner = document.querySelector('.banner')?.textContent ?? '';
    const finalWinner = logA.result.winner;
    const resources = performance.getEntriesByType('resource').map((entry) => entry.name);
    const externalResources = resources.filter((name) => {
      try {
        return new URL(name).origin !== window.location.origin;
      } catch {
        return true;
      }
    });
    const externalRefs = [...document.querySelectorAll('[src],[href]')]
      .map((element) => element.getAttribute('src') ?? element.getAttribute('href'))
      .filter((value) => value !== null && !value.startsWith('data:') && !value.startsWith('./') && !value.startsWith('/') && !value.startsWith('#'));
    report.checks = {
      sameSeedSameBytes,
      sameHash,
      moves: logA.moves.length === 60,
      seedShown,
      hashShown,
      stepped: currentCells === 1,
      finalWinner: finalWinner === logA.result.winner,
      finalBanner: finalBanner.length > 0,
      noExternalResources: externalResources.length === 0,
      noExternalRefs: externalRefs.length === 0,
    };
    report.ok = Object.values(report.checks).every(Boolean) && report.errors.length === 0;
    report.hash = logA.hash;
    report.shortHash = shortHash(logA.hash);
    report.moves = logA.moves.length;
    report.finalBanner = finalBanner;
    report.externalResources = externalResources;
    report.externalRefs = externalRefs;
  } catch (error) {
    report.errors.push(String(error && error.stack ? error.stack : error));
  } finally {
    console.error = previousError;
  }
  const output = document.getElementById('selftest-result');
  if (output) output.textContent = JSON.stringify(report);
  document.documentElement.dataset.selftest = report.ok ? 'pass' : 'fail';
  window.__selftest = report;
}

function markReady() {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.__botarenaReady = true;
      document.documentElement.dataset.ready = '1';
    });
  });
}

export function bootBotArena() {
  state.log = buildLog(state.seed, state.a, state.b);
  state.replayLog = state.log;
  if (state.screen === 'replay') state.replayCursor = Math.max(-1, Math.min(59, state.replayCursor < 0 ? 0 : state.replayCursor));
  ensureScreenData();
  bindEvents();
  render();
  markReady();
  if (state.selftest) setTimeout(runSelfTest, 0);
}