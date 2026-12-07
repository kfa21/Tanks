// AI reader tab: PDF intake, extraction review, apply-to-design, document Q&A.
// The model runs in the page; nothing is uploaded to an external service.
import { pdfToText } from '../ai/pdf.js';
import { loadModel } from '../ai/model.js';
import { analyseDocument, applyToInput, askDocument } from '../ai/extract.js';

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const session = {
  fileName: '',
  text: '',
  note: '',
  pdf: null,
  result: null,
  model: null,
  info: null,
  selected: new Set(),
  applied: new Set(),
  busy: false,
  error: '',
  status: '',
  answer: null,
};

export function aiSession() {
  return session;
}

const kb = (n) => `${(Number(n) / 1024).toFixed(0)} kB`;

function shell() {
  return `
  <section class="card">
    <div class="card-head"><h3>1 · Document</h3><span class="card-sub">PDF datasheet, specification or pasted text</span></div>
    <div class="card-body">
      <div id="aiDrop" class="drop">
        <strong>Drop a PDF here</strong>
        <span>or <button class="link" data-ai="browse" type="button">choose a file</button> · PDF or TXT</span>
        <input id="aiFile" type="file" accept=".pdf,.txt,application/pdf,text/plain" hidden>
      </div>
      <textarea id="aiText" class="ai-text" rows="4" placeholder="…or paste the datasheet text here (useful for scanned PDFs)"></textarea>
      <div class="ai-actions">
        <button class="btn accent" data-ai="read" type="button">Read document</button>
        <button class="btn ghost" data-ai="clear" type="button">Clear</button>
        <span id="aiStatus" class="ai-status"></span>
      </div>
      <p class="hint">The PDF text layer is read in this page. Nothing is uploaded; scanned image-only PDFs need the text pasted in.</p>
    </div>
  </section>

  <div class="ai-grid">
    <section class="card">
      <div class="card-head"><h3>2 · Extracted design data</h3><span class="card-sub" id="aiCount">no document read</span></div>
      <div class="card-body" id="aiResults">
        <p class="ai-empty">Read a document to see the design values it contains.</p>
      </div>
    </section>
    <section class="card">
      <div class="card-head"><h3>Local model</h3><span class="card-sub">runs offline</span></div>
      <div class="card-body" id="aiModel"><p class="ai-empty">Loading weights…</p></div>
    </section>
  </div>

  <section class="card">
    <div class="card-head"><h3>Document text</h3><span class="card-sub" id="aiDocMeta">—</span></div>
    <div class="card-body">
      <pre id="aiPreview" class="ai-pre">No document loaded.</pre>
      <div class="ai-ask">
        <input id="aiAsk" type="text" placeholder="Ask this document, e.g. “design pressure” or “corrosion allowance”">
        <button class="btn ghost" data-ai="ask" type="button">Ask</button>
      </div>
      <div id="aiAnswer" class="ai-answer"></div>
    </div>
  </section>`;
}

function renderModel() {
  const el = document.getElementById('aiModel');
  if (!el) return;
  if (!session.model) {
    el.innerHTML = '<p class="ai-empty">Weights could not be loaded. Keyword rules are used instead.</p>';
    return;
  }
  const m = session.model;
  const info = session.info || {};
  const metrics = m.metrics || {};
  const terms = (m.rows || []).reduce((a, r) => a + (r.terms ? r.terms.length : 0), 0);
  el.innerHTML = `
    <dl class="dl ai-dl">
      <div><dt>Model</dt><dd>TankForge DocNet — hashed logistic regression</dd></div>
      <div><dt>Classes</dt><dd>${(m.labels || []).length} document fields</dd></div>
      <div><dt>Parameters</dt><dd>${terms.toLocaleString('en-IN')} weights · ${kb(info.bytes || 0)}</dd></div>
      <div><dt>Held-out accuracy</dt><dd>${metrics.accuracy != null ? metrics.accuracy + '%' : '—'} <span class="muted">(${esc(metrics.method || '')})</span></dd></div>
      <div><dt>Trained on</dt><dd>${(m.trainingDocs || 0).toLocaleString('en-IN')} datasheet lines</dd></div>
      <div><dt>Weights file</dt><dd>${esc(info.source || 'bundled')}</dd></div>
    </dl>
    <p class="hint">The classifier labels each line (diameter, product, corrosion allowance…) and a deterministic parser pulls the value and unit. No Gemini, OpenAI or other external model is called; the weights are stored in the repository at <code>src/ai/model.json</code>.</p>`;
}

function confidence(score) {
  const pct = Math.round(score * 100);
  return `<span class="conf" title="confidence"><i style="width:${pct}%"></i></span><b class="conf-num">${pct}%</b>`;
}

function renderResults() {
  const box = document.getElementById('aiResults');
  const count = document.getElementById('aiCount');
  if (!box) return;
  const r = session.result;
  if (!r) {
    box.innerHTML = '<p class="ai-empty">Read a document to see the design values it contains.</p>';
    if (count) count.textContent = 'no document read';
    return;
  }
  if (!r.fields.length) {
    box.innerHTML = `<p class="ai-empty">No design values recognised. ${esc(session.note || 'The text may not contain a datasheet-style table.')}</p>`;
    if (count) count.textContent = `${r.stats.lines} lines read`;
    return;
  }
  const rows = r.fields.map((f) => {
    const applyable = !!f.field.target;
    const checked = applyable && session.selected.has(f.id);
    const applied = session.applied.has(f.id);
    return `<tr class="${applied ? 'ai-applied' : ''}">
      <td class="ai-check">${applyable ? `<input type="checkbox" data-ai-field="${f.id}" ${checked ? 'checked' : ''}>` : '<span class="muted">·</span>'}</td>
      <td>${esc(f.field.label)}</td>
      <td class="ai-val">${esc(f.display)}${applied ? ' <span class="badge ok">applied</span>' : applyable ? '' : ' <span class="badge">reference</span>'}</td>
      <td>${confidence(f.score)}</td>
      <td class="ai-src" title="${esc(f.line)}">${esc(f.line)}</td>
    </tr>`;
  }).join('');
  const applyable = r.fields.filter((f) => f.field.target).length;
  const chosen = r.fields.filter((f) => f.field.target && session.selected.has(f.id)).length;
  box.innerHTML = `
    <div class="tbl-wrap"><table class="compact ai-table">
      <thead><tr><th></th><th>Field</th><th>Value</th><th>Confidence</th><th>Read from</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div class="ai-actions">
      <button class="btn accent" data-ai="apply" ${chosen ? '' : 'disabled'}>Apply ${chosen} value${chosen === 1 ? '' : 's'} to design</button>
      <button class="btn ghost" data-ai="select-all">Select all</button>
      <span class="hint">${applyable} of ${r.fields.length} recognised values can be applied; the rest is reference information.</span>
    </div>`;
  if (count) count.textContent = `${r.fields.length} fields · ${r.stats.lines} lines`;
}

function renderDoc() {
  const pre = document.getElementById('aiPreview');
  const meta = document.getElementById('aiDocMeta');
  if (!pre) return;
  if (!session.text) {
    pre.textContent = 'No document loaded.';
    if (meta) meta.textContent = '—';
    return;
  }
  const text = session.text.length > 12000 ? session.text.slice(0, 12000) + '\n…' : session.text;
  pre.textContent = text;
  if (meta) {
    const pdf = session.pdf ? `${session.pdf.streams} stream${session.pdf.streams === 1 ? '' : 's'} · ${session.pdf.compressed} compressed · ` : '';
    meta.textContent = `${session.fileName || 'pasted text'} · ${pdf}${session.result ? session.result.stats.lines : 0} lines`;
  }
}

function setStatus(msg, kind = '') {
  session.status = msg;
  const el = document.getElementById('aiStatus');
  if (el) {
    el.textContent = msg;
    el.className = `ai-status ${kind}`;
  }
}

function analyse() {
  if (!session.text.trim()) {
    setStatus('No text to read', 'warn');
    return;
  }
  session.result = analyseDocument(session.text, session.model);
  session.selected = new Set(
    session.result.fields.filter((f) => f.field.target && f.score >= 0.4).map((f) => f.id),
  );
  session.applied = new Set();
  session.answer = null;
  renderResults();
  renderDoc();
  const answer = document.getElementById('aiAnswer');
  if (answer) answer.innerHTML = '';
  setStatus(
    `Read ${session.result.stats.lines} lines · ${session.result.fields.length} fields`,
    session.result.fields.length ? 'ok' : 'warn',
  );
}

async function handleFile(file) {
  if (!file) return;
  setStatus('Reading…');
  session.fileName = file.name;
  session.note = '';
  session.answer = null;
  const answer = document.getElementById('aiAnswer');
  if (answer) answer.innerHTML = '';
  try {
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      const out = await pdfToText(await file.arrayBuffer());
      session.text = out.text;
      session.note = out.note || '';
      session.pdf = { streams: out.streams, compressed: out.compressed, pages: out.pages };
      if (!out.text) {
        setStatus(out.note || 'No text found in this PDF', 'warn');
        session.result = null;
        renderResults();
        renderDoc();
        return;
      }
    } else {
      session.text = await file.text();
      session.pdf = null;
    }
    const area = document.getElementById('aiText');
    if (area) area.value = '';
    analyse();
  } catch (e) {
    setStatus(`Could not read the file: ${e.message}`, 'warn');
  }
}

function selectedIds() {
  return new Set([...session.selected]);
}

function mountControls(root, ctx) {
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ai]');
    if (!btn) return;
    const action = btn.dataset.ai;
    if (action === 'browse') {
      const input = document.getElementById('aiFile');
      if (input) input.click();
    } else if (action === 'read') {
      const area = document.getElementById('aiText');
      session.text = (area && area.value) || '';
      session.fileName = session.text ? 'pasted text' : '';
      session.pdf = null;
      session.note = '';
      analyse();
    } else if (action === 'clear') {
      session.text = '';
      session.fileName = '';
      session.result = null;
      session.pdf = null;
      session.note = '';
      session.selected = new Set();
      session.applied = new Set();
      session.answer = null;
      const area = document.getElementById('aiText');
      if (area) area.value = '';
      const ans = document.getElementById('aiAnswer');
      if (ans) ans.innerHTML = '';
      setStatus('');
      renderResults();
      renderDoc();
    } else if (action === 'select-all') {
      if (!session.result) return;
      const all = session.result.fields.filter((f) => f.field.target);
      const everyChosen = all.every((f) => session.selected.has(f.id));
      session.selected = everyChosen ? new Set() : new Set(all.map((f) => f.id));
      renderResults();
    } else if (action === 'apply') {
      if (!session.result) return;
      const ids = selectedIds();
      if (!ids.size) return;
      const { patch, applied } = applyToInput(session.result.fields, ids);
      session.applied = new Set(applied.map((f) => f.id));
      session.selected = new Set(ids);
      ctx.apply(patch, applied.length);
      setStatus(`${applied.length} values applied to the design`, 'ok');
      renderResults();
    } else if (action === 'ask') {
      const input = document.getElementById('aiAsk');
      const q = (input && input.value) || '';
      if (!q.trim() || !session.text) return;
      session.answer = askDocument(session.text, q);
      const ans = document.getElementById('aiAnswer');
      if (ans) {
        const rest = session.answer.hits.slice(1);
        const hits = rest.map((h) => `<li>${esc(h.line)}</li>`).join('');
        ans.innerHTML = `<p>${esc(session.answer.answer)}</p>${hits ? `<p class="hint">Other places in the document:</p><ul class="notes">${hits}</ul>` : ''}`;
      }
    }
  });

  root.addEventListener('change', (e) => {
    const box = e.target.closest('[data-ai-field]');
    if (box) {
      if (box.checked) session.selected.add(box.dataset.aiField);
      else session.selected.delete(box.dataset.aiField);
      renderResults();
      return;
    }
    const file = e.target.closest('#aiFile');
    if (file && file.files && file.files[0]) handleFile(file.files[0]);
  });

  const drop = root.querySelector('#aiDrop');
  if (drop) {
    drop.addEventListener('dragover', (e) => {
      e.preventDefault();
      drop.classList.add('over');
    });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFile(file);
    });
  }
}

export function mountAI(root, ctx) {
  root.innerHTML = shell();
  mountControls(root, ctx);
  renderModel();
  renderResults();
  renderDoc();
  if (session.status) setStatus(session.status, session.result && session.result.fields.length ? 'ok' : '');
  if (session.answer) {
    const ans = document.getElementById('aiAnswer');
    if (ans) {
      const rest = session.answer.hits.slice(1);
      const hits = rest.map((h) => `<li>${esc(h.line)}</li>`).join('');
      ans.innerHTML = `<p>${esc(session.answer.answer)}</p>${hits ? `<p class="hint">Other places in the document:</p><ul class="notes">${hits}</ul>` : ''}`;
    }
  }
  if (!session.model) {
    loadModel().then(({ model, source, bytes }) => {
      session.model = model;
      session.info = { source, bytes };
      renderModel();
      if (session.text && !session.result) analyse();
    }).catch(() => {
      session.info = { source: 'unavailable' };
      renderModel();
    });
  }
}
