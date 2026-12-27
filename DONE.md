# DONE

Built BotArena: a static browser app (`game/`, no network requests, no
build step) where deterministic bot strategies duel over 30 sealed-bid
delivery orders, played twice with seats swapped. Screens: live arena
(play/pause/step), replay from seed with per-order win/loss reasons and a
duel-log hash, round-robin leaderboard, v1-vs-v2 version comparison, and a
developer page with the bot interface plus duel-log JSON export/import.
Four reference bot families (Sprint, Marge, Taktik, Zufall-fix), each with
v1/v2 policies. `main.ts` copies `game/` and `screenshots/` to the output
directory and writes `dossier.json` with the vendored make.fun library.

Determinism: seeded PRNG (`game/src/prng.js`) drives the order sequence;
same seed and bots produce a byte-identical duel log, sealed with SHA-256
(`game/src/duel-log.js`, `game/src/sha256.js`).

Verified: `node test/verify.mjs` — 13 checks passed (SHA-256 answers,
seed repeatability, rule invariants, identical bytes/hash for same seed,
export/import round-trip with tamper detection, deterministic leaderboard
and comparison, local-only references, module graph loads). `main.ts` run
locally writes game/, 4 screenshots and dossier.json. Headless Chrome load
renders the arena with all five screens. README.md and this DONE.md were
completed the morning after the night run; app code unchanged.
