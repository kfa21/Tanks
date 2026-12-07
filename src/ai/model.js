// Runtime for the mini document model.
// Weights ship with the app (src/ai/weights.js) and can also be refreshed from
// the repository copy (src/ai/model.json) or from GitHub, so the model can be
// retrained and published without rebuilding the app.
import EMBEDDED from './weights.js';
import { features } from './features.js';

export const MODEL_URLS = [
  './src/ai/model.json',
  'https://raw.githubusercontent.com/kfa21/Tanks/main/src/ai/model.json',
];

// Keyword fallback used only when no weights can be loaded at all.
const RULES = [
  ['diameter', /diameter|\bdia\b|\bØ\b|\bi\.?d\.?\b/],
  ['height', /height|\bht\b/],
  ['volume', /capacity|volume/],
  ['fluid', /product|service|fluid|contents|stored/],
  ['roof', /roof|deck|floating/],
  ['material', /material|astm|a516|a283|a36|304l|316l/],
  ['corrosion', /corrosion|allowance/],
  ['pressure', /pressure/],
  ['temp', /temperature/],
  ['tag', /tag|tank no|equipment/],
  ['docno', /document|drawing|\bdoc\b|spec/],
  ['wind', /wind/],
  ['insulation', /insulat|cladding/],
  ['standard', /api 6|api 620|en 14015/],
  ['project', /project/],
  ['client', /client|owner|employer/],
  ['location', /location|site|terminal|refinery|plant/],
];

export function ruleLabel(line) {
  for (const [label, re] of RULES) if (re.test(line)) return { label, confidence: 0.3 };
  return { label: 'other', confidence: 0.2 };
}

function valid(m) {
  return m && Array.isArray(m.labels) && Array.isArray(m.rows) && m.rows.length === m.labels.length;
}

export function predict(model, line) {
  const bag = features(line);
  const terms = [];
  let norm = 0;
  for (const [i, c] of bag) {
    const v = 1 + Math.log(c);
    terms.push([i, v]);
    norm += v * v;
  }
  const scale = Math.sqrt(norm) || 1;
  for (const p of terms) p[1] /= scale;
  let best = { label: 'other', score: -Infinity };
  const scores = [];
  for (const row of model.rows) {
    let s = row.bias || 0;
    for (const [i, w] of row.terms) {
      for (let k = 0; k < terms.length; k++) {
        if (terms[k][0] === i) { s += w * terms[k][1]; break; }
      }
    }
    scores.push([row.label, s]);
    if (s > best.score) best = { label: row.label, score: s };
  }
  const max = Math.max(...scores.map((s) => s[1]));
  let sum = 0;
  const probs = scores.map(([l, s]) => {
    const v = Math.exp(s - max);
    sum += v;
    return [l, v];
  });
  const hit = probs.find((p) => p[0] === best.label);
  return { label: best.label, confidence: sum ? (hit ? hit[1] / sum : 0) : 0 };
}

export function modelSize(model) {
  try { return JSON.stringify(model).length; } catch (e) { return 0; }
}

let cached = null;

export async function loadModel() {
  if (cached) return cached;
  let model = EMBEDDED;
  let source = 'bundled weights';
  for (const url of MODEL_URLS) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) continue;
      const json = await res.json();
      if (!valid(json)) continue;
      model = json;
      source = url.startsWith('http') ? 'GitHub (kfa21/Tanks)' : 'repo weights file';
      break;
    } catch (e) {
      // offline or blocked; keep the bundled copy
    }
  }
  cached = { model, source, bytes: modelSize(model) };
  return cached;
}
