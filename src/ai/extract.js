// Document -> design data pipeline.
// Every field parser scans every line; the mini classifier says how strongly a
// line looks like that field, and the parser's own pattern strength sets how much
// the value can be trusted. That way a misclassified line cannot invent a value,
// and a well-formed value cannot be lost to a weak classification.
import { FLUIDS, findFluid } from '../data/fluids.js';
import { TANK_TYPES, MATERIALS, findTankType } from '../data/standards.js';
import { predict, ruleLabel } from './model.js';

/* ------------------------------------------------------------------ helpers */

const STRIP_ACCENTS = (s) => String(s || '')
  .replace(/[\u2018\u2019]/g, "'")
  .replace(/[\u201c\u201d]/g, '"')
  .replace(/[\u2013\u2014]/g, '-')
  .replace(/\u00a0/g, ' ')
  .replace(/³/g, '3')
  .replace(/²/g, '2');

// Drawing exports and some word processors put every glyph on its own text
// position: "5 0 0 0 0 I/DIAM". Join single-character runs, keeping a space where
// the character class changes.
function despace(line) {
  const parts = line.split(' ').filter(Boolean);
  if (parts.length < 6) return line;
  const singles = parts.filter((p) => p.length === 1).length;
  if (singles / parts.length < 0.7) return line;
  let out = '';
  let prev = '';
  for (const p of parts) {
    const cls = /\d/.test(p) ? 'd' : /[a-z]/i.test(p) ? 'a' : 'x';
    if (!out) out = p;
    else if (prev === cls && p.length === 1) out += p;
    else out += ' ' + p;
    prev = cls;
  }
  return out;
}

const balancedParens = (s) => (s.match(/\(/g) || []).length === (s.match(/\)/g) || []).length;
const bareLabelLine = (line) => /^[A-Za-z][A-Za-z0-9 ./()#&'*-]{2,26}:?$/.test(line)
  && !/\d/.test(line) && balancedParens(line);

export function prepareLines(text) {
  const raw = STRIP_ACCENTS(text).split(/\r?\n/);
  const out = [];
  for (let line of raw) {
    line = despace(line.replace(/\t/g, ' ').replace(/\s{2,}/g, ' ').trim());
    line = line.replace(/\s{2,}/g, ' ').trim();
    if (!line) continue;
    if (line.length > 240) {
      // long prose lines: split on sentence boundaries so one value does not hide another
      line.split(/(?<=[.;])\s+/).forEach((part) => {
        const p = part.trim();
        if (p) out.push(p);
      });
      continue;
    }
    out.push(line);
  }
  // Two-column datasheets put the label and the value on separate lines.
  const merged = [];
  for (let i = 0; i < out.length; i++) {
    const line = out[i];
    const next = out[i + 1] || '';
    const bareLabel = bareLabelLine(line);
    if (bareLabel && !bareLabelLine(next) && next && next.length <= 70 && !/[:=]/.test(next)) {
      merged.push(`${line.replace(/:$/, '')}: ${next}`);
      i++;
    } else merged.push(line);
  }
  return merged.filter((l) => l.length > 1);
}

function toNum(value) {
  let t = String(value).trim().replace(/\s+/g, '');
  if (!t) return null;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(',', '.');
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

const afterColon = (line) => {
  const m = line.match(/[:=]\s*(.+)$/);
  if (m) return m[1].trim();
  return '';
};

const tidyText = (v) => String(v)
  .replace(/^[\s:=-]+/, '')
  .replace(/\s{2,}/g, ' ')
  .replace(/\s*(?:-|–)?\s*(?:rev\.?|revision)\s*[A-Z0-9]+$/i, '')
  .replace(/[.;,]$/, '')
  .trim();

// Blank form fields and column headings are labels, not values.
const isHeading = (v) => /[*?]\s*$/.test(String(v));

const inRange = (v, lo, hi) => v !== null && v >= lo && v <= hi;

function lengthM(line, pattern) {
  const m = line.match(pattern);
  if (!m) return null;
  const n = toNum(m[1]);
  if (!inRange(n, 0.5, 200000)) return null;
  const unit = (m[2] || '').toLowerCase();
  let v = n;
  if (unit === 'mm') v = n / 1000;
  else if (unit === 'cm') v = n / 100;
  else if (unit === 'm') v = n;
  else if (unit === 'ft' || unit === 'feet' || unit === 'foot' || unit === "'") v = n * 0.3048;
  else v = n > 120 ? n / 1000 : n;
  return v;
}

/* ------------------------------------------------------------------- parsers */

const PROJECT_RE = /\b(project|contract|scheme|works|bid package)\b/i;
const CLIENT_RE = /\b(client|owner|employer|operator|purchaser|end user|issued for)\b/i;
const LOCATION_RE = /\b(location|site|plant|facility|terminal|depot|tank farm|refinery)\b/i;

const DOC_TITLE = /\b(information|sheet|datasheet|data sheet|form|specification|index|notes?|legend)\b/i;

function textField(re, line, opts = {}) {
  if (!re.test(line)) return null;
  let v = afterColon(line);
  if (!v) {
    // Without a separator only accept the value when the label starts the line,
    // so prose that merely mentions a site or an owner is not mistaken for one.
    const lead = line.match(/^\s*[A-Za-z][A-Za-z0-9 ./()#&'*-]{0,40}/);
    if (!lead || !re.test(lead[0])) return null;
    v = line.replace(re, ' ').replace(/^\s*(name|title|address|no\.?|number)\s*[:=-]?/i, ' ');
    if (DOC_TITLE.test(v)) return null;
  }
  v = tidyText(v);
  if (v.length < 2 || v.length > 80) return null;
  if (/^\d[\d .,%()-]*$/.test(v)) return null;
  if (/^(representative|engineer|manager|inspector|supervisor|company|others?|n\/a)$/i.test(v)) return null;
  if (!/[a-z]{2}/i.test(v)) return null;
  if (isHeading(v)) return null;
  if (!afterColon(line) && /^[A-Z0-9 .()/&#-]{4,}$/.test(v)) return null;
  return { value: v, display: v, strength: opts.strength || 0.82 };
}

const TAG_RE = /(?:tank\s*(?:tag|no\.?|number|identification)|tag|equipment(?:\s*(?:tag|no\.?|number))?|vessel(?:\s*tag)?|item\s*tag)(?:\s*(?:no|number|nr)\.?)?\s*[:=#-]?\s*((?=[A-Za-z0-9/_.#-]*\d)[A-Za-z0-9][A-Za-z0-9/_.#-]{1,18})\b/i;

function parseTag(line) {
  if (!/\b(tag|tank no|tank number|equipment|vessel|identification)\b/i.test(line)) return null;
  const m = line.match(TAG_RE);
  if (!m) return null;
  const v = m[1].replace(/[.,]$/, '');
  if (!/\d/.test(v) || /^(no|number|tag|tank|the)$/i.test(v)) return null;
  return { value: v, display: v, strength: 0.9 };
}

function parseDocNo(line) {
  if (!/\b(doc(?:ument)?|drawing|spec(?:ification)?|calc(?:ulation)?|report)\b/i.test(line)) return null;
  const m = line.match(/(?:document|doc|drawing|spec(?:ification)?|calc(?:ulation)?|report)\.?\s*(?:no\.?|number|ref(?:erence)?)?\.?\s*[:=]?\s*([A-Za-z0-9][A-Za-z0-9/_.-]{3,30})/i);
  if (!m) return null;
  const v = m[1].replace(/[.,]$/, '');
  if (!/\d/.test(v)) return null;
  return { value: v, display: v, strength: 0.82 };
}

function parseRev(line) {
  if (!/\brev(?:ision)?\b/i.test(line) || /\brev\s*date\b/i.test(line)) return null;
  const m = line.match(/\brev(?:ision)?\.?\s*(?:no\.?)?\s*[:=]?\s*([A-Z0-9]{1,3})\b/i);
  if (!m) return null;
  const v = m[1].toUpperCase();
  if (/^(NO|OF|DATE|HIST|A)$/.test(v) && v !== 'A') return null;
  return { value: v, display: v, strength: 0.7 };
}

function fluidAliases() {
  if (fluidAliases._cache) return fluidAliases._cache;
  const list = [];
  for (const f of FLUIDS) {
    const names = new Set([f.name, f.id, ...f.name.split(/[\/%,]/)]);
    for (const n of names) {
      const a = n.toLowerCase().replace(/[^a-z0-9+ ]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (a.length >= 3) list.push({ id: f.id, name: f.name, alias: a });
    }
  }
  list.push(
    { id: 'diesel', name: 'Diesel / HSD', alias: 'hsd' },
    { id: 'diesel', name: 'Diesel / HSD', alias: 'ago' },
    { id: 'gasoline', name: 'Gasoline / Motor Spirit', alias: 'mogas' },
    { id: 'gasoline', name: 'Gasoline / Motor Spirit', alias: 'motor spirit' },
    { id: 'jet', name: 'Jet A-1 / ATF', alias: 'atf' },
    { id: 'fueloil', name: 'Furnace / Fuel Oil', alias: 'fo' },
    { id: 'h2so4', name: 'Sulphuric Acid 98%', alias: 'sulphuric acid' },
    { id: 'h2so4', name: 'Sulphuric Acid 98%', alias: 'sulfuric acid' },
    { id: 'naoh', name: 'Caustic Soda 50%', alias: 'caustic' },
    { id: 'naoh', name: 'Caustic Soda 50%', alias: 'sodium hydroxide' },
    { id: 'meg', name: 'MEG / Glycol', alias: 'glycol' },
    { id: 'water', name: 'Water / Fire Water', alias: 'firewater' },
    { id: 'water', name: 'Water / Fire Water', alias: 'sea water' },
    { id: 'water', name: 'Water / Fire Water', alias: 'potable water' },
    { id: 'effluent', name: 'Effluent / Waste Water', alias: 'waste water' },
    { id: 'biodiesel', name: 'Biodiesel (FAME)', alias: 'biodiesel' },
    { id: 'biodiesel', name: 'Biodiesel (FAME)', alias: 'fame' },
    { id: 'gasoline', name: 'Gasoline / Motor Spirit', alias: 'petrol' },
    { id: 'gasoline', name: 'Gasoline / Motor Spirit', alias: 'gasoline' },
    { id: 'gasoline', name: 'Gasoline / Motor Spirit', alias: 'ms' },
    { id: 'diesel', name: 'Diesel / HSD', alias: 'gas oil' },
    { id: 'diesel', name: 'Diesel / HSD', alias: 'gasoil' },
    { id: 'fueloil', name: 'Furnace / Fuel Oil', alias: 'fuel oil' },
    { id: 'fueloil', name: 'Furnace / Fuel Oil', alias: 'hfo' },
    { id: 'fueloil', name: 'Furnace / Fuel Oil', alias: 'lfo' },
    { id: 'fueloil', name: 'Furnace / Fuel Oil', alias: 'lsfo' },
    { id: 'fueloil', name: 'Furnace / Fuel Oil', alias: 'vlsfo' },
    { id: 'jet', name: 'Jet A-1 / ATF', alias: 'jet a1' },
    { id: 'jet', name: 'Jet A-1 / ATF', alias: 'avtur' },
    { id: 'crude', name: 'Crude Oil', alias: 'crude' },
    { id: 'condensate', name: 'Gas Condensate', alias: 'condensate' },
    { id: 'water', name: 'Water / Fire Water', alias: 'raw water' },
    { id: 'water', name: 'Water / Fire Water', alias: 'dm water' },
    { id: 'water', name: 'Water / Fire Water', alias: 'cooling water' },
    { id: 'effluent', name: 'Effluent / Waste Water', alias: 'produced water' },
  );
  fluidAliases._cache = list;
  return list;
}

function parseFluid(line) {
  if (!/[a-z]/i.test(line)) return null;
  // A product name is a short cell or a labelled line, not every sentence that
  // happens to mention water or glycol.
  if (line.length > 60 && !/\b(product|service|contents|stored|storing|liquid|medium|fluid|commodity)\b/i.test(line)) return null;
  const t = ' ' + line.toLowerCase().replace(/[^a-z0-9+ ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  let best = null;
  for (const c of fluidAliases()) {
    if (!t.includes(' ' + c.alias + ' ')) continue;
    if (!best || c.alias.length > best.alias.length) best = c;
  }
  if (!best) return null;
  const byName = FLUIDS.find((f) => f.id === best.id);
  return {
    value: best.id,
    display: byName ? byName.name : best.name,
    detail: 'density and corrosion allowance follow the product database',
    strength: best.alias.length >= 6 ? 0.92 : 0.78,
  };
}

function tankTypeFrom(text) {
  const s = text.toLowerCase();
  if (/internal\s*(floating|float)|\bifr\b/.test(s)) return /alu|alumin/.test(s) ? 'ifr-alu' : 'ifr-steel';
  if (/double\s*deck/.test(s) && /(float|roof|pontoon)/.test(s)) return 'efr-dd';
  if (/external\s*(floating|float)|open\s*top|pontoon/.test(s)) return 'efr';
  if (/dome|spherical/.test(s)) return 'fixed-dome';
  if (/flat\s*roof/.test(s)) return 'fixed-flat';
  if (/cone|fixed\s*roof|closed\s*roof/.test(s)) return 'fixed-cone';
  return null;
}

function parseTankType(line) {
  if (!/\b(roof|tank\s*(?:type|configuration)|type\s*of\s*(?:tank|construction)|floating\s*(?:roof|deck)|fixed\s*roof|configuration)\b/i.test(line)) return null;
  if (isHeading(line.replace(/[:=].*$/, '').trim())) return null;
  // Hatches, drains, ladders and seals belong to a roof, not to its type.
  if (/\b(hatch|inspection|no\. of|number of|ladders?|stairs?|drains?|seals?|vents?|gauge|walkway|girder|required|table|schedule|nozzles?|manholes?)\b/i.test(line)) return null;
  const id = tankTypeFrom(line);
  if (!id) return null;
  const tt = TANK_TYPES.find((t) => t.id === id);
  return { value: id, display: tt ? tt.name : id, strength: 0.86 };
}

function parseRoofSlope(line) {
  if (!/\broof\b.*\bslope\b|\bslope\b.*\broof\b/i.test(line)) return null;
  const ratio = line.match(/\b1\s*[:/]\s*(\d{1,2}(?:\.\d+)?)\b/);
  if (ratio) {
    const n = Math.round(Number(ratio[1]));
    if (n >= 6 && n <= 40) return { value: n, display: `1:${n}`, strength: 0.85 };
  }
  const deg = line.match(/([\d.]+)\s*(?:deg|°)/i);
  if (deg) {
    const d = Number(deg[1]);
    if (d > 0 && d < 15) {
      const n = Math.round(1 / Math.tan((d * Math.PI) / 180));
      if (n >= 6 && n <= 40) return { value: n, display: `1:${n} (${d}°)`, strength: 0.8 };
    }
  }
  return null;
}

const VOLUME_UNIT = '(m3|cubic\\s*met(?:er|re)s?|m\\^3|cu\\.?\\s*m|lit(?:er|re)s?|l|kl|bbls?|barrels?|us\\s*gal(?:lons?)?|gal(?:lons?)?|m³)';
const volumeUnit = (raw) => (raw || '').toLowerCase().replace(/\s+/g, '');

function volumeFrom(n, unit) {
  let v = n;
  if (/^(lit|liter|litre|liters|litres|l)$/.test(unit)) v = n / 1000;
  else if (unit === 'kl') v = n;
  else if (/^bbl/.test(unit) || /^barrel/.test(unit)) v = n * 0.1589873;
  else if (/gal/.test(unit)) v = n * 0.003785412;
  else if (!unit && n > 100000) v = n / 1000;
  if (!inRange(v, 5, 200000)) return null;
  return { value: Math.round(v * 10) / 10, display: `${Math.round(v).toLocaleString('en-IN')} m³`, strength: 0.88 };
}

function parseVolume(line) {
  const keyword = /\b(capacity|volume|contents|storage|gross fill|safe fill|\bsfl\b|tank size|net working)\b/i.test(line);
  const strong = /\b(capacity|volume|gross fill|gross volume|nominal capacity)\b/i.test(line);
  if (keyword) {
    const m = line.match(new RegExp(`(?:capacity|volume|contents|storage|gross fill|safe fill|sfl|tank size|net working)[^0-9]{0,24}([\\d][\\d .,]*)\\s*${VOLUME_UNIT}?`, 'i'));
    if (m) {
      const n = toNum(m[1]);
      const out = inRange(n, 1, 1e9) ? volumeFrom(n, volumeUnit(m[2])) : null;
      if (out) return { ...out, strength: strong ? 0.88 : 0.8 };
    }
  }
  // Table cells often put the number and its volume unit on a line of their own.
  const cell = line.length <= 40 ? line : afterColon(line);
  if (cell && cell.length <= 40) {
    const m = cell.match(new RegExp(`^([\\d][\\d .,]*)\\s*${VOLUME_UNIT}\\b`, 'i'));
    if (m && /^((lit|liter|litre|liters|litres|l|kl|m3|m³|bbl|barrel|gal|usgal|cu)|cubic|cu\\.?m)/i.test(m[2])) {
      const out = volumeFrom(toNum(m[1]), volumeUnit(m[2]));
      if (out) return { ...out, strength: 0.7 };
    }
  }
  return null;
}

const DIA_RE = /(?:diameter|dia\.?|inside\s*dia(?:meter)?|\bi\.?d\.?|i\/\s*diam|Ø|\bD\b)[^0-9]{0,8}([\d][\d .,]*)\s*(mm|cm|m|ft|feet|foot|')?/i;

function parseDiameter(line) {
  const reversed = line.match(/^([\d][\d .,]*)\s*(mm|cm|m|ft|feet)?\s*i\/\s*diam\b/i);
  const v = reversed ? lengthM(reversed[0], /^([\d][\d .,]*)\s*(mm|cm|m|ft|feet)?/i) : lengthM(line, DIA_RE);
  if (!DIA_RE.test(line) && !reversed) return null;
  if (!inRange(v, 2, 120)) return null;
  return { value: Math.round(v * 1000) / 1000, display: `${v.toFixed(v < 10 ? 2 : 1)} m`, strength: 0.9 };
}

const HEIGHT_RE = /(?:height|shell length|cylindrical(?: height)?|to top curb|\bH\b)[^0-9]{0,8}([\d][\d .,]*)\s*(mm|cm|m|ft|feet|foot|')?/i;

function parseHeight(line) {
  const reversed = line.match(/^([\d][\d .,]*)\s*(mm|cm|m|ft|feet)?\s*(?:to top curb|high|tall)\b/i);
  if (!/\b(height|shell length|cylindrical|courses? height|to top curb)\b/i.test(line) && !/\bH\s*=/i.test(line) && !reversed) return null;
  const v = reversed ? lengthM(reversed[0], /^([\d][\d .,]*)\s*(mm|cm|m|ft|feet)?/i) : lengthM(line, HEIGHT_RE);
  if (!inRange(v, 1.5, 50)) return null;
  return { value: Math.round(v * 1000) / 1000, display: `${v.toFixed(v < 10 ? 2 : 1)} m`, strength: 0.88 };
}

const MATERIAL_ALIASES = [
  ['A240-316L', [/\b316\s*l\b/i, /a240\s*(?:type\s*)?316/i]],
  ['A240-304L', [/\b304\s*l\b/i, /a240\s*(?:type\s*)?304/i]],
  ['A516-70', [/a\s*516\s*(?:gr(?:ade)?\s*)?70/i]],
  ['A516-65', [/a\s*516\s*(?:gr(?:ade)?\s*)?65/i]],
  ['A516-60', [/a\s*516\s*(?:gr(?:ade)?\s*)?60/i]],
  ['A573-58', [/a\s*573\s*(?:gr(?:ade)?\s*)?58/i]],
  ['A283-C', [/a\s*283\s*(?:gr(?:ade)?\s*)?c\b/i, /a283-?c\b/i, /a\s*283\s*gr(?:ade)?\s*c/i]],
  ['A36', [/\ba\s*36\b/i, /astm\s*a36/i]],
];

function parseMaterial(line) {
  if (!/\b(material|plate|moc|shell|bottom|roof|steel|astm)\b/i.test(line)) return null;
  if (isHeading(line)) return null;
  for (const [id, patterns] of MATERIAL_ALIASES) {
    if (patterns.some((re) => re.test(line))) {
      const m = MATERIALS.find((x) => x.id === id);
      return { value: id, display: m ? m.name : id, strength: 0.9 };
    }
  }
  if (/carbon\s*steel/i.test(line)) {
    return { value: 'A283-C', display: 'ASTM A283 Gr C (carbon steel)', strength: 0.6 };
  }
  return null;
}

function parseCorrosion(line) {
  const named = /\bcorrosion\b/i.test(line);
  const short = /\bC\.?A\.?\s*[:=]\s*[\d.]/i.test(line) || /\bC\.A\.\s*[\d.]/i.test(line);
  if (!named && !short) return null;
  const m = line.match(/(?:corrosion\s*allowance|allowance\s*for\s*corrosion|C\.?A\.?)\s*[:=]?[^0-9]{0,10}([\d.,]+)\s*(mm|in(?:ch(?:es)?)?|")?/i);
  if (!m) return null;
  let v = toNum(m[1]);
  if (v === null) return null;
  if ((m[2] || '').toLowerCase().startsWith('in') || m[2] === '"') v *= 25.4;
  if (!inRange(v, 0, 12)) return null;
  return { value: Math.round(v * 100) / 100, display: `${Math.round(v * 100) / 100} mm`, strength: 0.88 };
}

function parseWind(line) {
  if (!/\bwind\b/i.test(line)) return null;
  const m = line.match(/\bwind[^0-9]{0,24}([\d.,]+)\s*(km\/h|kph|kmph|m\/s|mph)?/i);
  if (!m) return null;
  let v = toNum(m[1]);
  if (!v) return null;
  const unit = (m[2] || '').toLowerCase();
  if (unit === 'm/s') v *= 3.6;
  else if (unit === 'mph') v *= 1.60934;
  if (!inRange(v, 40, 400)) return null;
  // Without a unit the speed cannot be converted safely (US sheets are mph).
  return {
    value: Math.round(v),
    display: `${Math.round(v)} km/h${unit ? '' : ' (unit not stated)'}`,
    strength: unit ? 0.86 : 0.35,
  };
}

function parseInsulation(line) {
  if (!/\binsulat\w*|\bcladding\b|\brockwool\b|\bmineral wool\b|\bpuf\b/i.test(line)) return null;
  if (isHeading(line)) return null;
  if (/\binsulat\w*\s*[:=]\s*(no|none|not required|n\/a)\b/i.test(line)) {
    return { value: false, display: 'Not insulated', strength: 0.8 };
  }
  const negative = /\b(no|not|without|un)\s*(thermal\s*)?insulat/i.test(line) || /\buninsulated\b/i.test(line);
  return {
    value: !negative,
    display: negative ? 'Not insulated' : 'Insulated',
    strength: 0.78,
  };
}

function parseStandard(line) {
  const m = line.match(/\b(API\s*(?:STD\s*)?650(?:\s*(?:App(?:endix)?\.?\s*[A-Z]|Addendum\s*\d|\d+(?:th|st|nd|rd)?\s*Ed(?:ition)?))?|API\s*620|BS\s*EN\s*14015|EN\s*14015|ASME\s*(?:Section\s*)?VIII)\b/i);
  if (!m) return null;
  return { value: m[1].replace(/\s+/g, ' ').toUpperCase(), display: m[1].replace(/\s+/g, ' ').toUpperCase(), strength: 0.82 };
}

function parsePressure(line) {
  if (!/\bpressure\b/i.test(line)) return null;
  const m = line.match(/\bpressure[^0-9a-z]{0,18}([\d.,]+)\s*(kpa|mbar|bar|pa|mm\s*wc|mmwc|mm\s*h2o)?/i);
  if (!m) {
    if (/atmospheric/i.test(line)) return { value: 0, display: 'Atmospheric', strength: 0.7 };
    return null;
  }
  let v = toNum(m[1]);
  if (v === null) return null;
  const unit = (m[2] || '').toLowerCase().replace(/\s+/g, '');
  if (unit === 'bar') v *= 100;
  else if (unit === 'mbar') v /= 10;
  else if (unit === 'pa') v /= 1000;
  else if (unit === 'mmwc' || unit === 'mmh2o') v *= 0.0098;
  if (!inRange(v, 0, 300)) return null;
  return { value: Math.round(v * 100) / 100, display: `${Math.round(v * 100) / 100} kPa`, strength: 0.82 };
}

function parseTemp(line) {
  if (!/\btemp(?:erature)?\b|\bMDMT\b/i.test(line)) return null;
  if (/#\s*$/.test(line) || /\bgauge\b/i.test(line)) return null;
  const m = line.match(/(?:temperature|temp\.?|MDMT)[^0-9-]{0,18}(-?[\d.,]+)\s*(?:°|deg\.?)?\s*(C|F)?/i);
  if (!m) return null;
  let v = toNum(m[1]);
  if (v === null) return null;
  // "0 / 120" is a min/max metal temperature range; design for the maximum.
  const range = line.match(/(-?[\d.,]+)\s*\/\s*(-?[\d.,]+)/);
  if (range) {
    const a = toNum(range[1]);
    const b = toNum(range[2]);
    if (a !== null && b !== null) v = Math.max(a, b);
  }
  if ((m[2] || '').toUpperCase() === 'F') v = (v - 32) * (5 / 9);
  if (!inRange(v, -60, 400)) return null;
  const strength = /\b(operating|oper\.|max\.?\s*oper)/i.test(line) ? 0.6 : 0.8;
  return { value: Math.round(v * 10) / 10, display: `${Math.round(v * 10) / 10} °C`, strength };
}

function parseFoundation(line) {
  const m = line.match(/\b(foundation(?:\s+pad)?|ring\s*wall|ringwall|ring\s*beam|raft|pile|substructure)\b/i);
  if (!m || m.index > 30) return null;
  const v = tidyText(afterColon(line) || line);
  if (v.length < 4 || v.length > 80 || isHeading(v)) return null;
  if (!/[a-z]/.test(v) || /\bremarks?\b/i.test(line)) return null;
  return { value: v, display: v, strength: 0.7 };
}

function parseSeismic(line) {
  const m = line.match(/\b(seismic|spectral|ss\s*=|s1\s*=|site class)\b/i);
  if (!m || m.index > 30) return null;
  const v = tidyText(afterColon(line) || line);
  if (v.length < 3 || v.length > 70 || isHeading(v)) return null;
  if (!/[a-z]/.test(v)) return null;
  return { value: v, display: v, strength: 0.68 };
}

/* ------------------------------------------------------------------- fields */

export const FIELDS = [
  { id: 'project', label: 'Project', target: 'projectName', kind: 'text', parse: (l) => textField(PROJECT_RE, l), modelLabel: 'project' },
  { id: 'client', label: 'Client / owner', target: 'client', kind: 'text', parse: (l) => textField(CLIENT_RE, l), modelLabel: 'client' },
  { id: 'location', label: 'Location', target: 'location', kind: 'text', parse: (l) => textField(LOCATION_RE, l), modelLabel: 'location' },
  { id: 'tag', label: 'Tank tag', target: 'tankTag', kind: 'text', parse: parseTag, modelLabel: 'tag' },
  { id: 'docno', label: 'Document no.', target: 'docNo', kind: 'text', parse: parseDocNo, modelLabel: 'docno' },
  { id: 'rev', label: 'Revision', target: 'rev', kind: 'text', parse: parseRev, modelLabel: 'rev' },
  { id: 'fluid', label: 'Stored product', target: 'fluidId', kind: 'product', parse: parseFluid, modelLabel: 'fluid' },
  { id: 'roof', label: 'Tank configuration', target: 'tankType', kind: 'type', parse: parseTankType, modelLabel: 'roof' },
  { id: 'roofSlope', label: 'Roof slope', target: 'roofSlope', kind: 'ratio', parse: parseRoofSlope, modelLabel: 'roof' },
  { id: 'volume', label: 'Capacity', target: 'volume', kind: 'number', parse: parseVolume, modelLabel: 'volume' },
  { id: 'diameter', label: 'Diameter', target: 'overrideD', kind: 'number', parse: parseDiameter, modelLabel: 'diameter' },
  { id: 'height', label: 'Height', target: 'overrideH', kind: 'number', parse: parseHeight, modelLabel: 'height' },
  { id: 'material', label: 'Material', target: 'materialId', kind: 'text', parse: parseMaterial, modelLabel: 'material' },
  { id: 'corrosion', label: 'Corrosion allowance', target: 'ca', kind: 'number', parse: parseCorrosion, modelLabel: 'corrosion' },
  { id: 'wind', label: 'Wind speed', target: 'windSpeed', kind: 'number', parse: parseWind, modelLabel: 'wind' },
  { id: 'insulation', label: 'Insulation', target: 'insulate', kind: 'boolean', parse: parseInsulation, modelLabel: 'insulation' },
  { id: 'standard', label: 'Design code', target: null, kind: 'info', parse: parseStandard, modelLabel: 'standard' },
  { id: 'pressure', label: 'Design pressure', target: null, kind: 'info', parse: parsePressure, modelLabel: 'pressure' },
  { id: 'temp', label: 'Design temperature', target: null, kind: 'info', parse: parseTemp, modelLabel: 'temp' },
  { id: 'foundation', label: 'Foundation', target: null, kind: 'info', parse: parseFoundation, modelLabel: 'foundation' },
  { id: 'seismic', label: 'Seismic', target: null, kind: 'info', parse: parseSeismic, modelLabel: 'seismic' },
];

/* ------------------------------------------------------------------ analysis */

export function analyseDocument(text, model) {
  const lines = prepareLines(text);
  const best = new Map();
  let classified = 0;

  lines.forEach((line, idx) => {
    if (line.length < 3) return;
    const pred = model ? predict(model, line) : ruleLabel(line);
    if (pred.confidence >= 0.4) classified++;
    for (const def of FIELDS) {
      const cand = def.parse(line);
      if (!cand) continue;
      const support = pred.label === def.modelLabel
        ? Math.max(pred.confidence, 0.2)
        : (def.related || []).includes(pred.label)
          ? pred.confidence * 0.6
          : 0.08;
      const score = Math.max(0, Math.min(1, (cand.strength || 0.7) * (0.42 + 0.58 * support)));
      const prev = best.get(def.id);
      if (!prev || score > prev.score) {
        best.set(def.id, { ...cand, id: def.id, field: def, score, modelLabel: pred.label, line, at: idx });
      }
    }
  });

  const fields = FIELDS.map((def) => best.get(def.id)).filter(Boolean);
  return {
    text,
    lines,
    fields,
    stats: {
      lines: lines.length,
      classified,
      matched: fields.length,
      applyable: fields.filter((f) => f.field.target).length,
    },
  };
}

/* ------------------------------------------------------------------- apply */

export function applyToInput(fields, ids) {
  const patch = {};
  const applied = [];
  const selected = fields.filter((f) => ids.has(f.id) && f.field.target);

  for (const f of selected) {
    const target = f.field.target;
    if (target === 'fluidId') {
      const fl = findFluid(f.value);
      patch.fluidId = fl.id;
      patch.gManual = false;
      if (!ids.has('roof')) {
        patch.tankType = fl.tankTypes[0];
        patch.ratioManual = false;
        patch.ratio = findTankType(fl.tankTypes[0]).ratio;
      }
      if (!ids.has('corrosion')) patch.caManual = false;
    } else if (target === 'tankType') {
      patch.tankType = findTankType(f.value).id;
      patch.ratioManual = false;
      patch.ratio = findTankType(f.value).ratio;
      patch.freeboardManual = false;
    } else if (target === 'overrideD' || target === 'overrideH') {
      patch[target] = f.value;
    } else if (target === 'ca') {
      patch.ca = f.value;
      patch.caManual = true;
    } else if (target === 'insulate') {
      patch.insulate = !!f.value;
    } else {
      patch[target] = f.value;
    }
    applied.push(f);
  }

  // Volume alone should not leave a stale diameter override in place.
  if (patch.volume !== undefined && patch.overrideD === undefined && patch.overrideH === undefined) {
    patch.overrideD = 0;
    patch.overrideH = 0;
  }

  return { patch, applied };
}

/* ------------------------------------------------------------- document Q&A */

const STOP = new Set('the a an of and or to in on for with is are be as at by from this that it its tank tanks per'.split(' '));

const words = (s) => String(s).toLowerCase()
  .replace(/[^a-z0-9 ]+/g, ' ')
  .split(/\s+/)
  .filter((w) => w.length > 1 && !STOP.has(w));

export function askDocument(text, query) {
  const lines = prepareLines(text).filter((l) => l.length > 8);
  const q = words(query);
  if (!q.length) return { answer: 'Type a question about the document.', hits: [] };
  const df = new Map();
  const bags = lines.map((l) => {
    const bag = new Map();
    for (const w of words(l)) bag.set(w, (bag.get(w) || 0) + 1);
    for (const w of bag.keys()) df.set(w, (df.get(w) || 0) + 1);
    return bag;
  });
  const N = lines.length || 1;
  const idf = (w) => Math.log(1 + N / (1 + (df.get(w) || 0)));
  const scored = lines.map((line, i) => {
    let s = 0;
    const bag = bags[i];
    for (const w of q) if (bag.has(w)) s += idf(w) * (1 + Math.log(bag.get(w)));
    const norm = Math.sqrt([...bag.values()].reduce((a, v) => a + (1 + Math.log(v)) ** 2, 0)) || 1;
    return { line, score: s / norm };
  }).sort((a, b) => b.score - a.score);

  const hits = scored.filter((s) => s.score > 0.05).slice(0, 3);
  if (!hits.length) {
    const guess = analyseDocument(text, null).fields[0];
    return {
      answer: 'Nothing in the document matches those words. Try a shorter phrase such as “design pressure” or “corrosion allowance”.',
      hits: [],
      guess,
    };
  }
  return {
    answer: `Best match: ${hits[0].line}`,
    hits,
  };
}
