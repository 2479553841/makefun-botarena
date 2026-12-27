// The four reference bot families, each with a v1 and a v2 policy. A bot is a frozen object with
// id, name, version, blurb and decide(state). decide returns a whole-number bid or null to pass.
// Add a bot by adding an object here; the app never executes source typed into the page.

const fits = (s) => s.capacity >= s.order.size;
const spanOf = (s) => s.order.ceiling - s.order.cost;
const cap = (s, bid) => (Number.isInteger(bid) && bid <= s.order.ceiling ? bid : null);

export const SPRINT_V1 = Object.freeze({
  id: 'sprint',
  name: 'Sprint',
  version: 1,
  blurb: 'Lowest profitable bid: wins volume, leaves almost no margin.',
  decide(s) {
    if (!fits(s)) return null;
    return cap(s, s.order.cost + 1);
  },
});

export const SPRINT_V2 = Object.freeze({
  id: 'sprint',
  name: 'Sprint',
  version: 2,
  blurb: 'Reserves capacity by passing on oversized orders in the opening.',
  decide(s) {
    if (!fits(s)) return null;
    if (s.orderIndex < 6 && s.order.size >= 4) return null;
    return cap(s, s.order.cost + 1);
  },
});

export const MARGE_V1 = Object.freeze({
  id: 'marge',
  name: 'Marge',
  version: 1,
  blurb: 'Bids around 70% of the ceiling above cost: fewer wins, better margin.',
  decide(s) {
    if (!fits(s)) return null;
    const span = spanOf(s);
    if (span < 1) return null;
    return cap(s, s.order.cost + Math.max(1, Math.floor(span * 0.7)));
  },
});

export const MARGE_V2 = Object.freeze({
  id: 'marge',
  name: 'Marge',
  version: 2,
  blurb: 'Cuts the margin target to about 55% to compete for more orders.',
  decide(s) {
    if (!fits(s)) return null;
    const span = spanOf(s);
    if (span < 1) return null;
    return cap(s, s.order.cost + Math.max(1, Math.floor(span * 0.55)));
  },
});

export const TAKTIK_V1 = Object.freeze({
  id: 'taktik',
  name: 'Taktik',
  version: 1,
  blurb: 'Raises its margin as remaining orders outgrow remaining capacity.',
  decide(s) {
    if (!fits(s)) return null;
    const span = spanOf(s);
    if (span < 1) return null;
    const pressure = s.ordersLeft / Math.max(1, s.capacity);
    return cap(s, s.order.cost + Math.min(span, Math.max(1, Math.ceil(pressure))));
  },
});

export const TAKTIK_V2 = Object.freeze({
  id: 'taktik',
  name: 'Taktik',
  version: 2,
  blurb: 'Keeps a late-game reserve by refusing large orders when capacity is tight.',
  decide(s) {
    if (!fits(s)) return null;
    if (s.ordersLeft > 10 && s.order.size >= 4 && s.capacity - s.order.size < 6) return null;
    const span = spanOf(s);
    if (span < 1) return null;
    const pressure = s.ordersLeft / Math.max(1, s.capacity);
    return cap(s, s.order.cost + Math.min(span, Math.max(1, Math.ceil(pressure))));
  },
});

export const ZUFALL_V1 = Object.freeze({
  id: 'zufall-fix',
  name: 'Zufall-fix',
  version: 1,
  blurb: 'Seeded pseudo-random: sometimes passes, otherwise a random margin up to 6.',
  decide(s) {
    if (!fits(s)) return null;
    if (s.random() < 0.18) return null;
    const span = spanOf(s);
    if (span < 1) return null;
    const margin = 1 + Math.floor(s.random() * Math.min(span, 6));
    return cap(s, s.order.cost + margin);
  },
});

export const ZUFALL_V2 = Object.freeze({
  id: 'zufall-fix',
  name: 'Zufall-fix',
  version: 2,
  blurb: 'Passes less often and reaches for a wider random margin up to 10.',
  decide(s) {
    if (!fits(s)) return null;
    if (s.random() < 0.1) return null;
    const span = spanOf(s);
    if (span < 1) return null;
    const margin = 1 + Math.floor(s.random() * Math.min(span, 10));
    return cap(s, s.order.cost + margin);
  },
});

export const BOT_FAMILIES = Object.freeze([
  Object.freeze({ id: 'sprint', name: 'Sprint', versions: Object.freeze([SPRINT_V1, SPRINT_V2]) }),
  Object.freeze({ id: 'marge', name: 'Marge', versions: Object.freeze([MARGE_V1, MARGE_V2]) }),
  Object.freeze({ id: 'taktik', name: 'Taktik', versions: Object.freeze([TAKTIK_V1, TAKTIK_V2]) }),
  Object.freeze({ id: 'zufall-fix', name: 'Zufall-fix', versions: Object.freeze([ZUFALL_V1, ZUFALL_V2]) }),
]);

export const BUILTIN_BOTS = Object.freeze(BOT_FAMILIES.flatMap((family) => family.versions));
export const LEAGUE_BOTS = Object.freeze(BOT_FAMILIES.map((family) => family.versions[0]));

export function getBot(id, version = 1) {
  return BUILTIN_BOTS.find((bot) => bot.id === id && bot.version === Number(version)) ?? null;
}

export function getFamily(id) {
  return BOT_FAMILIES.find((family) => family.id === id) ?? null;
}

export function botLabel(bot) {
  return `${bot.name} v${bot.version}`;
}
