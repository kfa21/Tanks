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

function decodeBytes(bytes) {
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
  return s;
}

function hexToBytes(hex) {
  let s = '';
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  for (let i = 0; i + 1 < clean.length; i += 2) s += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
  return s;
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
        i += oct.length;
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

function contentText(str) {
  const tokens = tokenizeContent(str);
  const lines = [];
  let cur = '';
  let inText = false;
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
    else if (op === 'Tf') { if (typeof operands[last] === 'number') fontSize = operands[last]; }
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
    else if (op === 'Tj') { if (inText && typeof operands[last] === 'string') cur += decodeBytes(operands[last]); }
    else if (op === "'") {
      newline();
      if (typeof operands[last] === 'string') cur += decodeBytes(operands[last]);
    } else if (op === '"') {
      if (typeof operands[last] === 'string') cur += decodeBytes(operands[last]);
    } else if (op === 'TJ') {
      const arr = operands[last];
      if (inText && Array.isArray(arr)) {
        for (const item of arr) {
          if (typeof item === 'string') cur += decodeBytes(item);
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
      const lines = contentText(text);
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
