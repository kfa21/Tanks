// Feature extraction for the mini document model.
// Text is reduced to a hashed bag of word, prefix, unit and bigram features so the
// trained weights stay small enough to ship in the repository as JSON.

export const FEATURE_DIM = 2048;

export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const UNITS = new Set([
  'mm', 'cm', 'm', 'm3', 'm³', 'm2', 'l', 'lt', 'litre', 'litres', 'liter', 'liters',
  'kl', 'kpa', 'bar', 'mbar', 'pa', 'deg', 'c', 'f', 'km/h', 'kph', 'm/s', 'mph', 'kg', 't',
]);

const TOKEN_RE = /[a-z][a-z0-9+.#/'-]*|\d+(?:[.,]\d+)?/g;

// Returns a Map of feature index -> count.
export function features(line) {
  const s = String(line || '')
    .toLowerCase()
    .replace(/[°º]/g, ' deg ')
    .replace(/³/g, '3')
    .replace(/[×*]/g, ' x ');
  const raw = s.match(TOKEN_RE) || [];
  const tokens = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (/^\d/.test(t)) {
      const next = raw[i + 1] || '';
      tokens.push(UNITS.has(next) ? `q:${next}` : 'q');
      tokens.push(`ql:${t.length > 4 ? 'long' : 'short'}`);
    } else {
      tokens.push(`w:${t}`);
      if (t.length >= 6) tokens.push(`p:${t.slice(0, 5)}`);
      if (t.length >= 10) tokens.push(`p:${t.slice(0, 8)}`);
    }
  }
  const base = tokens.length;
  for (let i = 0; i + 1 < base; i++) tokens.push(`b:${tokens[i]}|${tokens[i + 1]}`);
  if (s.includes(':')) tokens.push('s:colon');
  if (s.includes('=')) tokens.push('s:equals');
  if (/\bno\.?\b/.test(s)) tokens.push('s:no');
  if (s.length < 24) tokens.push('s:short');

  const bag = new Map();
  for (const t of tokens) {
    const idx = fnv1a(t) % FEATURE_DIM;
    bag.set(idx, (bag.get(idx) || 0) + 1);
  }
  return bag;
}

export function featureList(line) {
  return [...features(line).keys()];
}
