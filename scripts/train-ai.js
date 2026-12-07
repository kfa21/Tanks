// Trains the mini document model shipped in src/ai/model.json.
// Model: multinomial logistic regression (softmax) over hashed word / prefix /
// unit / bigram features, trained by SGD on the bundled datasheet corpus.
// Accuracy in the model card comes from 5-fold cross-validation over the corpus
// (every line is tested exactly once). Weights are then fitted on all lines,
// pruned to the strongest terms per class and written as JSON.
// Run: bun scripts/train-ai.js
import { writeFileSync } from 'node:fs';
import { trainingData } from '../src/ai/corpus.js';
import { features, FEATURE_DIM, fnv1a } from '../src/ai/features.js';

const DIM = FEATURE_DIM;
const EPOCHS = 600;
const L2 = 6e-5;
const TOP_K = 150;
const FOLDS = 5;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const data = trainingData();
const labels = [...new Set(data.map((d) => d.label))].sort();
const L = labels.length;
const IX = Object.fromEntries(labels.map((l, i) => [l, i]));

// L2-normalised sublinear term counts.
function vector(text) {
  const bag = features(text);
  const out = [];
  let norm = 0;
  for (const [i, c] of bag) {
    const x = 1 + Math.log(c);
    out.push([i, x]);
    norm += x * x;
  }
  const s = Math.sqrt(norm) || 1;
  for (const p of out) p[1] /= s;
  return out;
}

function train(rows, epochs = EPOCHS) {
  const W = Array.from({ length: L }, () => new Float64Array(DIM));
  const b = new Float64Array(L);
  const xs = rows.map((r) => ({ y: IX[r.label], x: vector(r.text) }));
  const order = xs.map((_, i) => i);
  const rand = rng(7788);
  const scores = new Float64Array(L);
  for (let epoch = 0; epoch < epochs; epoch++) {
    const lr = 0.45 * (1 - epoch / epochs) + 0.03;
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const oi of order) {
      const { y, x } = xs[oi];
      let max = -Infinity;
      for (let l = 0; l < L; l++) {
        let s = b[l];
        const wl = W[l];
        for (let k = 0; k < x.length; k++) s += wl[x[k][0]] * x[k][1];
        scores[l] = s;
        if (s > max) max = s;
      }
      let sum = 0;
      for (let l = 0; l < L; l++) {
        scores[l] = Math.exp(scores[l] - max);
        sum += scores[l];
      }
      for (let l = 0; l < L; l++) {
        const g = scores[l] / sum - (l === y ? 1 : 0);
        if (g === 0) continue;
        b[l] -= lr * g;
        const wl = W[l];
        for (let k = 0; k < x.length; k++) {
          const idx = x[k][0];
          wl[idx] -= lr * (g * x[k][1] + L2 * wl[idx]);
        }
      }
    }
  }
  return { W, b };
}

// Keep only the strongest terms per class so the JSON stays small.
function prune({ W, b }) {
  return {
    rows: labels.map((label, l) => {
      const terms = [];
      for (let i = 0; i < DIM; i++) if (W[l][i] !== 0) terms.push([i, W[l][i]]);
      terms.sort((p, q) => Math.abs(q[1]) - Math.abs(p[1]));
      return {
        label,
        bias: Math.round(b[l] * 1000) / 1000,
        terms: terms.slice(0, TOP_K).map(([i, w]) => [i, Math.round(w * 1000) / 1000]),
      };
    }),
  };
}

function predict(model, text) {
  const x = vector(text);
  let best = { label: 'other', score: -Infinity };
  const scores = [];
  for (const row of model.rows) {
    let s = row.bias;
    for (const [i, w] of row.terms) {
      for (let k = 0; k < x.length; k++) if (x[k][0] === i) s += w * x[k][1];
    }
    scores.push([row.label, s]);
    if (s > best.score) best = { label: row.label, score: s };
  }
  const max = Math.max(...scores.map((s) => s[1]));
  let sum = 0;
  for (const s of scores) { s[2] = Math.exp(s[1] - max); sum += s[2]; }
  const hit = scores.find((s) => s[0] === best.label);
  return { label: best.label, confidence: sum ? hit[2] / sum : 0 };
}

const randFold = rng(20260412);
const foldOf = new Map();
for (const label of labels) {
  const rows = data.filter((d) => d.label === label).sort(() => randFold() - 0.5);
  rows.forEach((row, i) => foldOf.set(row, i % FOLDS));
}

const perLabel = Object.fromEntries(labels.map((l) => [l, { n: 0, hit: 0 }]));
const misreads = [];
let correct = 0;
for (let f = 0; f < FOLDS; f++) {
  const model = prune(train(data.filter((d) => foldOf.get(d) !== f), 320));
  for (const row of data.filter((d) => foldOf.get(d) === f)) {
    const p = predict(model, row.text);
    perLabel[row.label].n++;
    if (p.label === row.label) { correct++; perLabel[row.label].hit++; }
    else if (misreads.length < 30) misreads.push(`${row.label} -> ${p.label}  «${row.text}» (${(p.confidence * 100).toFixed(0)}%)`);
  }
}

const accuracy = correct / Math.max(data.length, 1);
const macro = labels.reduce((a, l) => a + perLabel[l].hit / Math.max(perLabel[l].n, 1), 0) / labels.length;
const final = prune(train(data));

const out = {
  version: 1,
  kind: 'hashed-logistic',
  purpose: 'Classify datasheet / specification lines into TankForge design-data fields',
  labels,
  dim: DIM,
  termsPerClass: TOP_K,
  trainedAt: '2026-12-07',
  corpusHash: fnv1a(data.map((d) => d.text + d.label).join('|')),
  trainingDocs: data.length,
  folds: FOLDS,
  metrics: {
    accuracy: Math.round(accuracy * 1000) / 10,
    macroRecall: Math.round(macro * 1000) / 10,
    method: `${FOLDS}-fold cross-validation`,
    perLabel: Object.fromEntries(labels.map((l) => [l, perLabel[l].hit + '/' + perLabel[l].n])),
  },
  rows: final.rows,
};

const json = JSON.stringify(out);
writeFileSync(new URL('../src/ai/model.json', import.meta.url), json);
// The app bundles this copy so it works offline; model.json is the copy the
// runtime also tries to refresh from the repository / GitHub.
writeFileSync(
  new URL('../src/ai/weights.js', import.meta.url),
  `// generated by scripts/train-ai.js - do not edit by hand.\nexport default ${json};\n`,
);

console.log(`corpus ${data.length} lines, ${labels.length} labels, ${FOLDS}-fold CV`);
console.log(`held-out accuracy ${(accuracy * 100).toFixed(1)}%  macro recall ${(macro * 100).toFixed(1)}%`);
console.log('per label:', labels.map((l) => `${l} ${perLabel[l].hit}/${perLabel[l].n}`).join(', '));
if (misreads.length) console.log('misreads:\n' + misreads.join('\n'));
console.log('model bytes:', json.length);
