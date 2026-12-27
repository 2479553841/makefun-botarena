# BotArena

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/2479553841/makefun-botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/2479553841/makefun-botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete static browser app where autonomous bot strategies compete in
replayable sealed-bid duels: watch a duel order by order, replay it move by
move from its seed, run a round-robin leaderboard, and compare two versions
of a bot on identical tasks. No network requests; everything runs from the
app's own files.

## Open the app

```sh
node serve.ts        # then open http://localhost:8080
```

Any static HTTP server over `game/` works too (Chrome does not load ES
modules from a double-clicked file). There is no build step.

## The duel

30 delivery orders, each needing 1–5 capacity and paying at most 8–28.
Each bot starts with 24 capacity, cost is 3 per unit, both bots bid hidden
integers (or pass), the lowest valid bid wins, seat 1 wins ties, and every
order sequence is played twice with seats swapped. The same seed and bots
always produce a byte-identical duel log; the replay screen shows the seed
and a short hash of the log.

## Bot interface

A bot is a frozen object in `game/src/bots.js` with `id`, `name`,
`version`, `blurb` and `decide(state)`. `decide` receives the visible state
(order size, price ceiling, cost, own remaining capacity, order index) and
returns a whole-number bid, or `null` to pass. Four reference families ship
with the app — Sprint, Marge, Taktik and Zufall-fix — each in a v1 and a
v2 policy for the version-comparison screen. To add a bot, add an object
of the same shape to `game/src/bots.js` and register it in `BOT_FAMILIES`;
the app never executes source typed into the page.

## Verify

```sh
node test/verify.mjs   # engine determinism, replay, leaderboard, comparison
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes game/, screenshots/, dossier.json
```
