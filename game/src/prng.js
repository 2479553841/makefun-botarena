// Seeded randomness for BotArena. xmur3 turns the seed string into 32 bits; Mulberry32 is the
// integer-only stream. The duel order generator and every bot stream are built from these two
// functions, so the same seed cannot drift between browsers.

export function xmur3(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedToNumber(text) {
  return xmur3(String(text))();
}

export function createRandom(text) {
  return mulberry32(seedToNumber(text));
}

export function botRandom(seedText, botId, botVersion, playing) {
  return mulberry32(seedToNumber(`${seedText}|${botId}@${botVersion}|${playing}`));
}
