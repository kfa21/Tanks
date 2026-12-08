// Dependency-free PDF text extraction.
// Reads the text layer of a PDF: finds stream objects, inflates FlateDecode
// streams with DecompressionStream and walks the content-stream text operators
// (BT/ET, Tf, Td, TD, Tm, T*, Tj, TJ, ', "). Scanned (image-only) PDFs have no
// text layer - the UI then asks for pasted text instead of pretending to read it.

const latin1 = (bytes) => {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CH, bytes.length)));
  }
  return s;
};

const WIN_ANSI = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡',
  0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘',
  0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜',
  0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ',
  0xa0: ' ', 0xad: '-',
};

// A few producers write subset-font codes without any ToUnicode map; their
// codes are the real character codes shifted by a constant (commonly 29).
// Only use the shift when it turns an unlikely string into a word-like one.
function textScore(s) {
  if (!s.length) return 0;
  let good = 0;
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if ((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 32 || c === 46 || c === 44 || c === 45 || c === 47 || c === 58) good++;
  }
  return good / s.length;
}

function shiftText(bytes, offset) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    const n = bytes.charCodeAt(i) + offset;
    if (n >= 32 && n <= 126) s += String.fromCharCode(n);
    else if (bytes.charCodeAt(i) === 9 || bytes.charCodeAt(i) === 10) s += ' ';
  }
  return s;
}

function decodeBytes(bytes, cmap) {
  if (cmap) {
    let s = '';
    const step = cmap.twoByte ? 2 : 1;
    for (let i = 0; i < bytes.length; i += step) {
      let code = bytes.charCodeAt(i);
      if (step === 2) {
        if (i + 1 >= bytes.length) break;
        code = (code << 8) | bytes.charCodeAt(i + 1);
      }
      const ch = cmap.map.get(code);
      if (ch !== undefined) s += ch;
      else if (code === 32) s += ' ';
      else if (code > 32 && code < 127) s += String.fromCharCode(code);
    }
    return s;
  }
  if (bytes.length >= 2 && bytes.length % 2 === 0) {
    let zeros = 0;
    for (let i = 0; i < bytes.length; i += 2) if (bytes.charCodeAt(i) === 0) zeros++;
    if (zeros > bytes.length / 4) {
      let s = '';
      for (let i = 0; i < bytes.length; i += 2) s += String.fromCharCode(bytes.charCodeAt(i + 1));
      return s;
    }
  }
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes.charCodeAt(i);
    s += WIN_ANSI[c] || (c < 32 && c !== 9 && c !== 10 ? '' : String.fromCharCode(c));
  }
  const rawScore = textScore(s);
  if (rawScore < 0.85) {
    const shifted = shiftText(bytes, 29);
    if (textScore(shifted) > rawScore + 0.1) return shifted;
  }
  return s;
}

function hexToBytes(hex) {
  let s = '';
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  for (let i = 0; i + 1 < clean.length; i += 2) s += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
  return s;
}

// ToUnicode CMap destinations are UTF-16BE hex strings.
function cmapString(hex) {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (clean.length === 2) return String.fromCharCode(parseInt(clean, 16));
  let s = '';
  for (let i = 0; i + 3 < clean.length; i += 4) s += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
  return s;
}

function parseCMap(src) {
  const map = new Map();
  let twoByte = false;
  const space = src.match(/begincodespacerange([\s\S]*?)endcodespacerange/);
  if (space && /<[0-9a-fA-F]{4,}>/.test(space[1])) twoByte = true;

  let m;
  const bfchar = /beginbfchar([\s\S]*?)endbfchar/g;
  while ((m = bfchar.exec(src))) {
    const pairs = m[1].match(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g) || [];
    for (const p of pairs) {
      const mm = p.match(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/);
      if (!mm) continue;
      if (mm[1].length >= 4) twoByte = true;
      map.set(parseInt(mm[1], 16), cmapString(mm[2]));
    }
  }

  const bfrange = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrange.exec(src))) {
    const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([\s\S]*?)\])/g;
    let r;
    while ((r = re.exec(m[1]))) {
      const lo = parseInt(r[1], 16);
      const hi = parseInt(r[2], 16);
      if (r[1].length >= 4) twoByte = true;
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo || hi - lo > 65535) continue;
      if (r[3]) {
        const base = cmapString(r[3]);
        const last = base.charCodeAt(base.length - 1);
        const head = base.slice(0, -1);
        for (let c = lo; c <= hi; c++) map.set(c, head + String.fromCharCode(last + (c - lo)));
      } else {
        const items = r[4].match(/<([0-9a-fA-F]+)>/g) || [];
        items.forEach((h, k) => map.set(lo + k, cmapString(h.slice(1, -1))));
      }
    }
  }
  return map.size ? { map, twoByte } : null;
}

// Lightweight object index: enough to find font dictionaries and their
// ToUnicode streams without implementing the full cross-reference table.
function indexObjects(raw) {
  const objects = new Map();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(raw))) {
    const bodyStart = re.lastIndex;
    const endobj = raw.indexOf('endobj', bodyStart);
    if (endobj < 0) break;
    const streamAt = raw.indexOf('stream', bodyStart);
    const hasStream = streamAt >= 0 && streamAt < endobj;
    const dictEnd = hasStream ? streamAt : endobj;
    objects.set(Number(m[1]), {
      dict: raw.slice(bodyStart, Math.min(dictEnd, bodyStart + 20000)),
      streamAt: hasStream ? streamAt : -1,
    });
    re.lastIndex = endobj + 6;
  }
  return objects;
}

async function readObjectText(raw, bytes, obj) {
  if (obj.streamAt < 0) return '';
  let start = obj.streamAt + 6;
  if (raw[start] === '\r') start++;
  if (raw[start] === '\n') start++;
  const end = raw.indexOf('endstream', start);
  if (end < 0) return '';
  let stop = end;
  if (raw[stop - 1] === '\n') stop--;
  if (raw[stop - 1] === '\r') stop--;
  const data = bytes.subarray(start, Math.max(start, stop));
  if (/\/FlateDecode/.test(obj.dict)) {
    const un = data.length > 2 ? await inflate(data) : null;
    return un ? latin1(un) : '';
  }
  if (/\/(DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode)/.test(obj.dict)) return '';
  return latin1(data);
}

// Resource name (/F1) -> glyph map, built from every page's /Font resource
// dictionary. Names are usually consistent across the pages of one document.
async function buildFontMaps(raw, bytes) {
  const objects = indexObjects(raw);
  const fontFor = new Map();
  for (const [num, obj] of objects) {
    if (!/\/Type\s*\/Font\b/.test(obj.dict)) continue;
    const ref = obj.dict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
    if (!ref) continue;
    const target = objects.get(Number(ref[1]));
    if (!target) continue;
    const src = await readObjectText(raw, bytes, target);
    const cmap = src ? parseCMap(src) : null;
    if (cmap) fontFor.set(num, cmap);
  }

  const byName = new Map();
  const addEntries = (dict) => {
    const entries = String(dict).match(/\/([A-Za-z0-9]+)\s+(\d+)\s+\d+\s+R/g) || [];
    for (const entry of entries) {
      const e = entry.match(/\/([A-Za-z0-9]+)\s+(\d+)\s+\d+\s+R/);
      const cmap = fontFor.get(Number(e[2]));
      if (cmap && !byName.has(e[1])) byName.set(e[1], cmap);
    }
  };
  const fontDictText = (text, objects) => {
    const ref = text.match(/\/Font\s+(\d+)\s+0\s+R/);
    if (ref) return (objects.get(Number(ref[1])) || {}).dict || '';
    const inline = text.match(/\/Font\s*<<([\s\S]{0,6000}?)>>/);
    return inline ? inline[1] : '';
  };

  // Page resource dictionaries are the reliable place to learn which name a
  // content stream uses for each font. Resources may be inline or indirect.
  for (const obj of objects.values()) {
    if (!/\/Type\s*\/Page\b/.test(obj.dict)) continue;
    let res = obj.dict;
    const ref = res.match(/\/Resources\s+(\d+)\s+0\s+R/);
    if (ref) res = (objects.get(Number(ref[1])) || {}).dict || '';
    addEntries(fontDictText(res, objects));
  }
  // Forms and annotation appearances can carry their own font dictionaries.
  const re = /\/Font\s*<<([\s\S]{0,6000}?)>>/g;
  let m;
  while ((m = re.exec(raw))) addEntries(m[1]);
  return byName;
}

function readLiteral(str, start) {
  let i = start + 1;
  let depth = 1;
  let out = '';
  while (i < str.length) {
    const c = str[i];
    if (c === '\\') {
      const e = str[i + 1];
      if (e === 'n') out += '\n';
      else if (e === 'r') out += '\r';
      else if (e === 't') out += '\t';
      else if (e === 'b') out += '\b';
      else if (e === 'f') out += '\f';
      else if (e === '(') out += '(';
      else if (e === ')') out += ')';
      else if (e === '\\') out += '\\';
      else if (e >= '0' && e <= '7') {
        const oct = str.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)[0];
        out += String.fromCharCode(parseInt(oct, 8));
        i += 1 + oct.length;
        continue;
      } else if (e === '\r') {
        i += 2;
        if (str[i] === '\n') i++;
        continue;
      } else if (e === '\n') {
        i += 2;
        continue;
      } else out += e || '';
      i += 2;
      continue;
    }
    if (c === '(') depth++;
    if (c === ')') {
      depth--;
      if (depth === 0) return { text: out, next: i + 1 };
    }
    out += c;
    i++;
  }
  return { text: out, next: str.length };
}

const OPS = new Set([
  'BT', 'ET', 'Tf', 'Td', 'TD', 'Tm', 'T*', 'Tj', 'TJ', "'", '"', 'Do', 'q', 'Q', 'cm',
  'gs', 'rg', 'RG', 'w', 're', 'f', 'S', 'B', 'W', 'n', 'g', 'k', 'K', 'cs', 'sc', 'scn',
]);

function tokenizeContent(str) {
  const tokens = [];
  let i = 0;
  const n = str.length;
  while (i < n) {
    const c = str[i];
    if (c === '%' ) {
      while (i < n && str[i] !== '\n' && str[i] !== '\r') i++;
      continue;
    }
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0') { i++; continue; }
    if (c === '(') {
      const r = readLiteral(str, i);
      tokens.push({ t: 'str', v: r.text });
      i = r.next;
      continue;
    }
    if (c === '<') {
      if (str[i + 1] === '<') {
        let depth = 0;
        while (i < n) {
          if (str[i] === '<' && str[i + 1] === '<') { depth++; i += 2; continue; }
          if (str[i] === '>' && str[i + 1] === '>') { depth--; i += 2; if (depth <= 0) break; continue; }
          i++;
        }
        continue;
      }
      const end = str.indexOf('>', i + 1);
      if (end < 0) break;
      tokens.push({ t: 'str', v: hexToBytes(str.slice(i + 1, end)) });
      i = end + 1;
      continue;
    }
    if (c === '[') {
      i++;
      const arr = [];
      while (i < n) {
        const d = str[i];
        if (d === ']') { i++; break; }
        if (d === ' ' || d === '\n' || d === '\r' || d === '\t') { i++; continue; }
        if (d === '(') {
          const r = readLiteral(str, i);
          arr.push(r.text);
          i = r.next;
          continue;
        }
        if (d === '<') {
          const end = str.indexOf('>', i + 1);
          if (end < 0) break;
          arr.push(hexToBytes(str.slice(i + 1, end)));
          i = end + 1;
          continue;
        }
        if (d === '-' || d === '+' || d === '.' || (d >= '0' && d <= '9')) {
          const m = str.slice(i).match(/^[-+]?\d*\.?\d+/);
          if (m) { arr.push(Number(m[0])); i += m[0].length; continue; }
        }
        i++;
      }
      tokens.push({ t: 'arr', v: arr });
      continue;
    }
    if (c === '/') {
      const m = str.slice(i + 1).match(/^[^\s/[\]<>()%{}]+/);
      tokens.push({ t: 'name', v: m ? m[0] : '' });
      i += (m ? m[0].length : 0) + 1;
      continue;
    }
    if (c === '-' || c === '+' || c === '.' || (c >= '0' && c <= '9')) {
      const m = str.slice(i).match(/^[-+]?\d*\.?\d+/);
      if (m) { tokens.push({ t: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
      i++;
      continue;
    }
    const m = str.slice(i).match(/^[A-Za-z*'"]+/);
    if (m) {
      const op = m[0];
      if (OPS.has(op)) tokens.push({ t: 'op', v: op });
      i += op.length;
      continue;
    }
    i++;
  }
  return tokens;
}

function contentText(str, fontMaps) {
  const tokens = tokenizeContent(str);
  const lines = [];
  let cur = '';
  let inText = false;
  let cmap = null;
  let fontSize = 12;
  let y = null;
  let x = 0;
  const flush = () => {
    const s = cur.replace(/[ \t]+/g, ' ').trim();
    if (s) lines.push(s);
    cur = '';
  };
  const newline = () => { if (cur) flush(); };

  const operands = [];
  for (const tk of tokens) {
    if (tk.t !== 'op') {
      operands.push(tk.v);
      continue;
    }
    const op = tk.v;
    const last = operands.length - 1;
    if (op === 'BT') { inText = true; x = 0; y = null; }
    else if (op === 'ET') { if (inText) flush(); inText = false; }
    else if (op === 'Tf') {
      if (typeof operands[last] === 'number') fontSize = operands[last];
      const name = operands[last - 1];
      cmap = fontMaps && typeof name === 'string' ? fontMaps.get(name) || null : null;
    }
    else if (op === 'Td' || op === 'TD') {
      const ty = Number(operands[last]) || 0;
      const tx = Number(operands[last - 1]) || 0;
      if (Math.abs(ty) > 0.5) newline();
      else if (tx > fontSize * 0.15 && cur && !cur.endsWith(' ')) cur += ' ';
      x += tx;
    } else if (op === 'Tm') {
      const ty = Number(operands[last]);
      const tx = Number(operands[last - 2]);
      if (y !== null && Number.isFinite(ty) && Math.abs(ty - y) > fontSize * 0.35) newline();
      if (Number.isFinite(ty)) y = ty;
      if (Number.isFinite(tx)) x = tx;
    } else if (op === 'T*') newline();
    else if (op === 'Tj') { if (inText && typeof operands[last] === 'string') cur += decodeBytes(operands[last], cmap); }
    else if (op === "'") {
      newline();
      if (typeof operands[last] === 'string') cur += decodeBytes(operands[last], cmap);
    } else if (op === '"') {
      if (typeof operands[last] === 'string') cur += decodeBytes(operands[last], cmap);
    } else if (op === 'TJ') {
      const arr = operands[last];
      if (inText && Array.isArray(arr)) {
        for (const item of arr) {
          if (typeof item === 'string') cur += decodeBytes(item, cmap);
          else if (typeof item === 'number' && item < -120 && cur && !cur.endsWith(' ')) cur += ' ';
        }
      }
    }
    operands.length = 0;
  }
  if (cur) flush();
  return lines;
}

async function inflate(data) {
  for (const fmt of ['deflate', 'deflate-raw']) {
    try {
      const stream = new Response(data).body.pipeThrough(new DecompressionStream(fmt));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch (e) {
      // try the next filter variant
    }
  }
  return null;
}

const isProbablyText = (str) => {
  if (str.length < 8) return false;
  let good = 0;
  for (let i = 0; i < Math.min(str.length, 4000); i++) {
    const c = str.charCodeAt(i);
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127)) good++;
  }
  return good / Math.min(str.length, 4000) > 0.85;
};

export async function pdfToText(buffer) {
  const bytes = new Uint8Array(buffer);
  if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) {
    return { text: '', pages: 0, streams: 0, compressed: 0, note: 'This file is not a PDF.' };
  }
  const raw = latin1(bytes);
  const fontMaps = await buildFontMaps(raw, bytes);
  const chunks = [];
  let streams = 0;
  let compressed = 0;
  let e = 0;
  while (e < raw.length) {
    e = raw.indexOf('endstream', e);
    if (e < 0) break;
    const s = raw.lastIndexOf('stream', e);
    if (s < 0) { e += 9; continue; }
    const dict = raw.slice(Math.max(0, s - 600), s);
    let start = s + 6;
    if (raw[start] === '\r') start++;
    if (raw[start] === '\n') start++;
    // The EOL before `endstream` is not part of the data; strict inflaters reject it.
    let stop = e;
    if (raw[stop - 1] === '\n') stop--;
    if (raw[stop - 1] === '\r') stop--;
    const data = bytes.subarray(start, Math.max(start, stop));
    const withEol = bytes.subarray(start, e);
    e += 9;
    if (/\/Subtype\s*\/Image/.test(dict) || /\/Type\s*\/XRef/.test(dict)) continue;
    streams++;
    let text = '';
    if (/\/FlateDecode/.test(dict)) {
      compressed++;
      let un = data.length > 2 ? await inflate(data) : null;
      if (!un && withEol.length !== data.length) un = await inflate(withEol);
      if (un) text = latin1(un);
    } else if (!/\/(DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode)/.test(dict)) {
      text = latin1(data);
    }
    if (text && isProbablyText(text)) {
      const lines = contentText(text, fontMaps);
      if (lines.length) chunks.push(lines);
    }
  }
  const text = chunks.map((c) => c.join('\n')).join('\n');
  return {
    text: text.replace(/\u0000/g, '').replace(/\n{3,}/g, '\n\n').trim(),
    pages: chunks.length,
    streams,
    compressed,
    note: text.trim() ? '' : 'No text layer found. This PDF is probably a scan; paste the datasheet text instead.',
  };
}
