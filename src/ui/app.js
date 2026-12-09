// Application shell: state, sidebar inputs, tabs, event wiring, storage, exports.
import { FLUIDS, findFluid } from '../data/fluids.js';
import { TANK_TYPES, findTankType, MATERIALS, SOILS, SITE_CLASSES, CURRENCIES, COUNTRIES, PLATE_WIDTHS, PLATE_LENGTHS } from '../data/standards.js';
import { computeDesign, defaultInput, normalizeInput, optimizeDesign, serializeInput, SCALAR_KEYS } from '../engine/index.js';
import { TABS, renderView, fmtMoney } from './views.js';
import { mount3D } from '../render/view3d.js';
import { mountAI } from './ai.js';
import { reportHTML, drawingsHTML, boqHTML, proposalHTML, openPrint } from './print.js';

const STATE_KEY = 'tankforge.current.v1';
const PROJ_KEY = 'tankforge.projects.v1';

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const state = {
  input: null,
  tab: 'design',
  design: null,
  opt: null,
  optSig: '',
  view3d: null,
};

function loadCurrent() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (raw) return { ...defaultInput(), ...JSON.parse(raw) };
  } catch (e) { /* ignore corrupt storage */ }
  return defaultInput();
}

function saveCurrent() {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(serializeInput(state.input))); } catch (e) { /* quota */ }
}

function loadProjects() {
  try { return JSON.parse(localStorage.getItem(PROJ_KEY)) || []; } catch (e) { return []; }
}

function saveProjects(list) {
  try { localStorage.setItem(PROJ_KEY, JSON.stringify(list)); } catch (e) { /* quota */ }
}

/* ------------------------------------------------------- desktop download */
const RELEASE_API = 'https://api.github.com/repos/kfa21/Tanks/releases/tags/v1.0.0';
const RELEASE_CACHE = 'tankforge.release.v1';

const mbTxt = (bytes) => `${(Number(bytes) / 1048576).toFixed(1)} MB`;

function applyRelease(info) {
  const a = document.getElementById('btnDownload');
  if (!a || !info || !info.name || !info.size) return;
  a.href = info.url;
  a.download = info.name;
  a.title = `Download ${info.name} for Windows (${mbTxt(info.size)})`;
  const name = document.getElementById('dlName');
  const size = document.getElementById('dlSize');
  if (name) name.textContent = info.name;
  if (size) size.textContent = mbTxt(info.size);
}

// Reads the release asset's real name and size so the button cannot drift from
// the published file; the values baked into index.html cover offline/rate-limited
// visits and the desktop build (which is served over http, not Pages).
function initDownload() {
  try {
    const cached = JSON.parse(localStorage.getItem(RELEASE_CACHE) || 'null');
    if (cached && cached.name && cached.size) applyRelease(cached);
  } catch (e) { /* ignore corrupt cache */ }
  if (location.protocol !== 'https:') return;
  fetch(RELEASE_API, { headers: { accept: 'application/vnd.github+json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((rel) => {
      const asset = rel && (rel.assets || []).find((x) => /\.exe$/i.test(x.name));
      if (!asset) return;
      const info = { name: asset.name, size: asset.size, url: asset.browser_download_url };
      applyRelease(info);
      try { localStorage.setItem(RELEASE_CACHE, JSON.stringify(info)); } catch (e) { /* quota */ }
    })
    .catch(() => { /* offline or rate limited - keep the current values */ });
}

/* --------------------------------------------------------------- sidebar UI */
function field(label, name, d, opts = {}) {
  const v = opts.value !== undefined ? opts.value : d.inp[name];
  const step = opts.step || 'any';
  const min = opts.min !== undefined ? `min="${opts.min}"` : '';
  const max = opts.max !== undefined ? `max="${opts.max}"` : '';
  const suffix = opts.suffix ? ` <em>${opts.suffix}</em>` : '';
  return `<label class="field"><span>${label}${suffix}</span>
    <input type="number" data-field="${name}" value="${v == null ? '' : v}" step="${step}" ${min} ${max}></label>`;
}

function autoField(label, name, manualName, d, opts = {}) {
  const manual = !!d.inp[manualName];
  const v = d.inp[name];
  return `<label class="field"><span>${label}</span>
    <div class="inline">
      <input type="number" data-field="${name}" value="${v}" step="${opts.step || 'any'}" ${manual ? '' : 'disabled'}>
      <label class="mini"><input type="checkbox" data-check="${manualName}" ${manual ? 'checked' : ''}> override</label>
    </div></label>`;
}

function selectField(label, name, options, d) {
  return `<label class="field"><span>${label}</span><select data-field="${name}">
    ${options.map((o) => `<option value="${esc(o.value)}" ${String(d.inp[name]) === String(o.value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
  </select></label>`;
}

function sidebarHTML(d) {
  const groups = [...new Set(FLUIDS.map((f) => f.group))];
  const fluidOpts = groups.map((g) => `<optgroup label="${esc(g)}">${FLUIDS.filter((f) => f.group === g)
    .map((f) => `<option value="${f.id}" ${d.inp.fluidId === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>`).join('');

  return `
  <div class="side-group">
    <h4>Project</h4>
    <label class="field"><span>Project name</span><input type="text" data-field="projectName" value="${esc(d.inp.projectName)}"></label>
    <label class="field"><span>Client</span><input type="text" data-field="client" value="${esc(d.inp.client)}"></label>
    <label class="field"><span>Location</span><input type="text" data-field="location" value="${esc(d.inp.location)}"></label>
    <div class="two">
      <label class="field"><span>Tank tag</span><input type="text" data-field="tankTag" value="${esc(d.inp.tankTag)}"></label>
      <label class="field"><span>Document no.</span><input type="text" data-field="docNo" value="${esc(d.inp.docNo)}"></label>
    </div>
    <div class="two">
      <label class="field"><span>Rev</span><input type="text" data-field="rev" value="${esc(d.inp.rev)}"></label>
      <label class="field"><span>Start date</span><input type="date" data-field="startDate" value="${esc(d.inp.startDate)}"></label>
    </div>
  </div>

  <div class="side-group">
    <h4>Product &amp; tank</h4>
    <label class="field"><span>Stored product</span><select data-field="fluidId">${fluidOpts}</select></label>
    <label class="field"><span>Tank configuration</span><select data-field="tankType">
      ${TANK_TYPES.map((t) => `<option value="${t.id}" ${d.inp.tankType === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
    </select></label>
    <label class="field"><span>Volume required <em>m³</em></span><input type="number" data-field="volume" value="${d.inp.volume}" min="5" step="10"></label>
    <label class="field"><span>H/D ratio <b class="ratio-val" id="ratioVal">${Number(d.inp.ratio).toFixed(2)}</b></span>
      <input type="range" data-range="ratio" min="0.25" max="0.85" step="0.01" value="${d.inp.ratio}">
    </label>
    <div class="two">
      ${autoField('Density G', 'G', 'gManual', d, { step: '0.01' })}
      ${autoField('Corrosion allow. <em>mm</em>', 'ca', 'caManual', d, { step: '0.5' })}
    </div>
    ${autoField('Freeboard <em>m</em>', 'freeboard', 'freeboardManual', d, { step: '0.05' })}
    <p class="hint">Volume and H/D set the diameter automatically. Enter a diameter or height below to override.</p>
  </div>

  <div class="side-group">
    <h4>Geometry overrides</h4>
    <div class="two">
      ${field('Diameter <em>m</em>', 'overrideD', d, { step: '0.5', min: 0 })}
      ${field('Height <em>m</em>', 'overrideH', d, { step: '0.5', min: 0 })}
    </div>
    <div class="two">
      ${field('Liquid level <em>m</em>', 'overrideLevel', d, { step: '0.1', min: 0 })}
      ${selectField('Course height <em>mm</em>', 'plateWidth', PLATE_WIDTHS.map((w) => ({ value: w, label: w })), d)}
    </div>
    <div class="two">
      ${selectField('Plate length <em>mm</em>', 'plateLength', PLATE_LENGTHS.map((w) => ({ value: w, label: w })), d)}
      ${selectField('Material', 'materialId', MATERIALS.map((m) => ({ value: m.id, label: m.name.replace('ASTM ', '') })), d)}
    </div>
    <div class="two">
      ${field('Roof slope 1:', 'roofSlope', d, { step: 1, min: 6, max: 40 })}
      ${field('Bottom slope 1:', 'bottomSlope', d, { step: 10, min: 50 })}
    </div>
    <button class="link" data-action="clear-overrides">Reset diameter / height overrides</button>
  </div>

  <div class="side-group">
    <h4>Site &amp; environment</h4>
    <div class="two">
      ${field('Wind <em>km/h</em>', 'windSpeed', d, { step: 5, min: 80, max: 300 })}
      ${selectField('Site class', 'siteClass', SITE_CLASSES.map((s) => ({ value: s.id, label: s.name })), d)}
    </div>
    <div class="two">
      ${field('Ss (0.2 s)', 'ss', d, { step: '0.01', min: 0 })}
      ${field('S1 (1.0 s)', 's1', d, { step: '0.01', min: 0 })}
    </div>
    <div class="two">
      ${field('Importance', 'importance', d, { step: '0.05' })}
      ${selectField('Soil', 'soil', SOILS.map((s) => ({ value: s.id, label: s.name })), d)}
    </div>
    <div class="two">
      ${field('Bearing <em>kPa (0=auto)</em>', 'soilBearing', d, { step: 10, min: 0 })}
      ${field('Bund wall <em>m</em>', 'bundHeight', d, { step: '0.1', min: 0.6, max: 1.8 })}
    </div>
  </div>

  <div class="side-group">
    <h4>Systems</h4>
    <div class="two">
      ${selectField('Foam type', 'foamType', [{ value: 'AFFF 3%', label: 'AFFF 3%' }, { value: 'AR-AFFF 6%', label: 'AR-AFFF 6%' }], d)}
      ${selectField('Leak scheme', 'leakSystem', [{ value: 'double-bottom', label: 'Double bottom' }, { value: 'inventory', label: 'Inventory / sump' }], d)}
    </div>
    <div class="two">
      ${field('CP current <em>mA/m²</em>', 'cpCurrentDensity', d, { step: 10, min: 10, max: 300 })}
      ${field('RT vertical <em>%</em>', 'rtPct', d, { step: 5, min: 0, max: 100 })}
    </div>
    <label class="field check"><input type="checkbox" data-check="insulate" ${d.inp.insulate ? 'checked' : ''}> Thermal insulation</label>
  </div>

  <div class="side-group">
    <h4>Commercial</h4>
    <div class="two">
      ${selectField('Country', 'country', COUNTRIES.map((c) => ({ value: c.id, label: c.name })), d)}
      ${selectField('Currency', 'currency', CURRENCIES.map((c) => ({ value: c.id, label: `${c.id} (${c.symbol.trim()})` })), d)}
      ${field('FX rate', 'fx', d, { step: '0.0001', min: 0.0001 })}
    </div>
    <div class="two">
      ${field('Rate factor', 'rateFactor', d, { step: '0.05', min: 0.2 })}
      ${field('Tax <em>%</em>', 'taxPctDisplay', d, { step: 1, min: 0, max: 50, value: Math.round(d.inp.taxPct * 100) })}
    </div>
    <p class="hint">Rates are edited directly in the BOQ. Rate factor scales the whole library (e.g. 1.15 for a high-cost region).</p>
  </div>`;
}

/* ---------------------------------------------------------------- rendering */
function renderSidebar() {
  document.getElementById('sidebarBody').innerHTML = sidebarHTML(state.design);
}

function renderTabs() {
  const bar = document.getElementById('tabs');
  bar.innerHTML = TABS.map((t) => `<button class="tab ${state.tab === t.id ? 'active' : ''}" data-tab="${t.id}">${esc(t.label)}</button>`).join('');
  syncTabsHeight();
}

// The tab bar wraps to as many rows as the window needs. Publish its height so
// the sticky proposal rate panel sits directly below it.
function syncTabsHeight() {
  const bar = document.getElementById('tabs');
  if (!bar) return;
  const set = () => document.documentElement.style.setProperty('--tabs-h', `${bar.offsetHeight}px`);
  set();
  requestAnimationFrame(set);
}
window.addEventListener('resize', syncTabsHeight);

function renderMain() {
  if (state.tab === 'optimize' && !state.opt) {
    const sig = JSON.stringify(serializeInput(state.design.inp));
    if (sig !== state.optSig) {
      state.opt = optimizeDesign(state.design.inp);
      state.optSig = sig;
    }
  }
  const view = document.getElementById('view');
  view.innerHTML = renderView(state.tab, state.design, state.opt);
  if (state.view3d) { state.view3d.dispose(); state.view3d = null; }
  if (state.tab === 'model3d') {
    const canvas = document.getElementById('canvas3d');
    if (canvas) setTimeout(() => { state.view3d = mount3D(canvas, state.design); }, 0);
  }
  if (state.tab === 'ai') {
    const root = document.getElementById('aiRoot');
    if (root) {
      setTimeout(() => mountAI(root, {
        apply: (patch, count) => {
          state.input = { ...state.input, ...patch };
          recompute();
          toast(`${count} document value${count === 1 ? '' : 's'} applied`);
        },
      }), 0);
    }
  }
  document.querySelector('.content').scrollTop = 0;
}

function recompute() {
  state.design = computeDesign(state.input);
  state.opt = null;
  state.optSig = '';
  saveCurrent();
  renderSidebar();
  renderTabs();
  renderMain();
  renderProjectSelect();
}

/* ------------------------------------------------------------------ events */
function toast(msg, kind = '') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.className = 'toast'; }, 2600);
}

// When an override is switched on, seed it with the current automatic design so the
// engineer edits a sensible number instead of zero.
function seedOverrides(name) {
  const d = state.design;
  if (!d) return;
  if (name === 'courseOverride' && state.input.courseOverride) {
    state.input.courseCount = d.geo.nCourses;
    state.input.courseWidths = d.shell.courses.map((c) => Math.round(c.height * 1000));
    state.input.courseThk = d.shell.courses.map((c) => c.t);
  }
  if (name === 'tBottomManual' && state.input.tBottomManual) state.input.tBottom = d.bottom.tBottomAuto;
  if (name === 'tAnnManual' && state.input.tAnnManual) state.input.tAnn = d.bottom.tAnnAuto;
  if (name === 'tRoofManual' && state.input.tRoofManual) state.input.tRoof = d.roof.tRoofAuto || d.roof.deckT;
}

function setField(name, el) {
  const contentEl = document.querySelector('.content');
  const scrollTop = contentEl ? contentEl.scrollTop : 0;
  const isCheck = el.type === 'checkbox';
  let v = isCheck ? el.checked : el.value;
  if (!isCheck && el.type !== 'text' && el.type !== 'date' && el.tagName !== 'SELECT') {
    v = v === '' ? 0 : Number(v);
  }
  if (!isCheck && el.dataset && el.dataset.scale) {
    v = Number(v) * Number(el.dataset.scale);
  }
  if (name === 'taxPctDisplay') {
    state.input.taxPct = Math.max(0, Number(v) / 100);
  } else if (name === 'fluidId') {
    const f = findFluid(v);
    state.input.fluidId = f.id;
    state.input.tankType = f.tankTypes[0];
    state.input.gManual = false;
    state.input.caManual = false;
    state.input.freeboardManual = false;
    if (!state.input.ratioManual) state.input.ratio = findTankType(f.tankTypes[0]).ratio;
  } else if (name === 'tankType') {
    state.input.tankType = v;
    state.input.freeboardManual = false;
    if (!state.input.ratioManual) state.input.ratio = findTankType(v).ratio;
  } else if (name === 'currency') {
    state.input.currency = v;
    const c = CURRENCIES.find((x) => x.id === v);
    if (c) state.input.fx = c.fx;
  } else if (name === 'country') {
    state.input.country = v;
    const c = COUNTRIES.find((x) => x.id === v);
    if (c) {
      const cur = CURRENCIES.find((x) => x.id === c.currency);
      if (cur) { state.input.currency = cur.id; state.input.fx = cur.fx; }
      state.input.taxPct = c.vat;
      // Keep the transport plan on the same country as the site.
      const siteCity = { BH: 'manama', KSA: 'riyadh', UAE: 'dubai', OM: 'muscat', QA: 'doha' }[c.id];
      if (siteCity) state.input.siteCity = siteCity;
    }
  } else {
    state.input[name] = v;
  }
  recompute();
  if (contentEl) contentEl.scrollTop = scrollTop;
}

function renderProjectSelect() {
  const sel = document.getElementById('projectSelect');
  if (!sel) return;
  const list = loadProjects();
  sel.innerHTML = `<option value="">Saved projects (${list.length})</option>` + list.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} · ${esc(p.tankTag || '')}</option>`).join('');
}

function download(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function boqCSV(d) {
  const rows = [['Code', 'Group', 'Description', 'Unit', 'Qty', 'Rate', 'Amount']];
  d.boq.items.forEach((i) => rows.push([i.code, i.group, i.desc, i.unit, i.qty, i.rate, i.amount]));
  rows.push([], ['Subtotal', '', '', '', '', '', d.boq.subtotal]);
  rows.push(['Engineering', '', '', '', '', '', d.boq.engineering]);
  rows.push(['Mobilisation', '', '', '', '', '', d.boq.mobilisation]);
  rows.push(['Contingency', '', '', '', '', '', d.boq.contingency]);
  rows.push(['Tax', '', '', '', '', '', d.boq.tax]);
  rows.push(['Total', '', '', '', '', '', d.boq.total]);
  return rows.map((r) => r.map((c) => {
    const s = String(c == null ? '' : c);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\r\n');
}

function init() {
  state.input = loadCurrent();
  state.design = computeDesign(state.input);
  renderSidebar();
  renderTabs();
  renderMain();
  renderProjectSelect();

  document.getElementById('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    state.tab = b.dataset.tab;
    renderTabs();
    renderMain();
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.courseCount !== undefined) {
      const n = Math.max(1, Math.min(40, Math.round(Number(t.value) || 1)));
      const prevW = state.input.courseWidths || [];
      const prevT = state.input.courseThk || [];
      state.input.courseOverride = true;
      state.input.courseCount = n;
      state.input.courseWidths = Array.from({ length: n }, (_, i) => Number(prevW[i]) || Number(state.input.plateWidth) || 2000);
      state.input.courseThk = Array.from({ length: n }, (_, i) => Number(prevT[i]) || 0);
      recompute();
      return;
    }
    if (t.dataset && t.dataset.courseWidth !== undefined) {
      const i = Number(t.dataset.courseWidth);
      const widths = [...(state.input.courseWidths || [])];
      widths[i] = Math.max(300, Math.min(4000, Number(t.value) || Number(state.input.plateWidth) || 2000));
      state.input.courseWidths = widths;
      recompute();
      return;
    }
    if (t.dataset && t.dataset.courseThk !== undefined) {
      const i = Number(t.dataset.courseThk);
      const thk = [...(state.input.courseThk || [])];
      thk[i] = Number(t.value) || 0;
      state.input.courseThk = thk;
      recompute();
      return;
    }
    if (t.dataset && t.dataset.auto) {
      const id = t.dataset.auto;
      const current = state.design.proposal.automation.adopted.slice();
      const next = t.checked ? [...new Set([...current, id])] : current.filter((x) => x !== id);
      state.input.autoSet = next.length ? next.join(',') : 'none';
      recompute();
      return;
    }
    if (t.dataset && t.dataset.field) {
      setField(t.dataset.field, t);
      return;
    }
    if (t.dataset && t.dataset.check) {
      state.input[t.dataset.check] = t.checked;
      seedOverrides(t.dataset.check);
      if (t.dataset.check === 'gManual' || t.dataset.check === 'caManual' || t.dataset.check === 'freeboardManual') {
        if (!t.checked) {
          const f = state.design.fluid;
          if (t.dataset.check === 'gManual') state.input.G = f.G;
          if (t.dataset.check === 'caManual') state.input.ca = f.ca;
          if (t.dataset.check === 'freeboardManual') state.input.freeboard = state.design.tt.freeboard;
        }
      }
      recompute();
      return;
    }
    if (t.dataset && t.dataset.rate) {
      const code = t.dataset.rate;
      const val = Number(t.value) || 0;
      const fx = state.design.boq.fx || 1;
      state.input.rates = { ...(state.input.rates || {}), [code]: val / fx };
      recompute();
    }
  });

  // Searchable city lists in the Transport plan: hide options that do not match
  // the typed text, and hide a region group when all of its cities are hidden.
  // The selected city stays visible, so the list always shows the city that
  // the route and cost above it are built from.
  function filterCities(select, query) {
    if (!select) return;
    const needle = String(query || '').trim().toLowerCase();
    [...select.options].forEach((o) => {
      const match = !needle || o.text.toLowerCase().includes(needle);
      o.hidden = !match && o.value !== select.value;
    });
    [...select.querySelectorAll('optgroup')].forEach((g) => {
      g.hidden = [...g.children].every((o) => o.hidden);
    });
  }

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.filterCity) {
      filterCities(document.querySelector(`select[data-field="${t.dataset.filterCity}"]`), t.value);
    }
    if (t.dataset && t.dataset.range === 'ratio') {
      const el = document.getElementById('ratioVal');
      if (el) el.textContent = Number(t.value).toFixed(2);
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.range === 'ratio') {
      state.input.ratio = Number(t.value);
      state.input.ratioManual = true;
      recompute();
    }
  });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.action) {
      const a = t.dataset.action;
      if (a === 'clear-overrides') {
        state.input.overrideD = 0;
        state.input.overrideH = 0;
        state.input.overrideLevel = 0;
        recompute();
        toast('Overrides cleared');
      } else if (a === 'reset-courses') {
        state.input.courseOverride = false;
        state.input.courseCount = 0;
        state.input.courseWidths = [];
        state.input.courseThk = [];
        recompute();
        toast('Manual course schedule cleared');
      } else if (a === 'auto-recommended') {
        state.input.autoSet = '';
        recompute();
        toast('Recommended automation set applied');
      } else if (a === 'apply-annular') {
        state.input.annularPlate = state.design.bottom.annularRec.recommended;
        recompute();
        toast(state.design.bottom.annular ? 'Annular ring applied' : 'Sketch plates applied — no annular ring');
      } else if (a === 'print') {
        openPrint(reportHTML(state.design));
      } else if (a === 'print-drawings') {
        openPrint(drawingsHTML(state.design));
      } else if (a === 'print-boq') {
        openPrint(boqHTML(state.design));
      } else if (a === 'print-proposal') {
        openPrint(proposalHTML(state.design));
      } else if (a === 'print-opt') {
        if (state.opt) openPrint(reportHTML(state.design));
      } else if (a === 'csv') {
        download(`${state.design.inp.docNo}-BOQ.csv`, boqCSV(state.design), 'text/csv');
        toast('BOQ CSV downloaded');
      }
      return;
    }
    if (t.dataset && t.dataset.applyRatio) {
      state.input.ratio = Number(t.dataset.applyRatio);
      state.input.plateWidth = Number(t.dataset.applyPw);
      state.input.overrideD = 0;
      state.input.overrideH = 0;
      recompute();
      state.tab = 'boq';
      renderTabs();
      renderMain();
      toast('Optimised configuration applied');
    }
  });

  document.getElementById('btnSave').addEventListener('click', () => {
    const inp = serializeInput(state.input);
    const list = loadProjects();
    const id = `${(inp.projectName || 'tank').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${inp.tankTag || 'tk'}`;
    const rec = { id, name: inp.projectName || 'Untitled', tankTag: inp.tankTag, savedAt: new Date().toISOString(), input: inp };
    const idx = list.findIndex((p) => p.id === id);
    if (idx >= 0) list[idx] = rec; else list.push(rec);
    saveProjects(list);
    renderProjectSelect();
    toast('Project saved');
  });

  document.getElementById('btnNew').addEventListener('click', () => {
    if (!confirm('Start a new tank? Unsaved changes in the current design will be lost.')) return;
    state.input = defaultInput();
    state.tab = 'design';
    recompute();
    toast('New design started');
  });

  document.getElementById('btnExport').addEventListener('click', () => {
    const payload = {
      app: 'TankForge',
      version: 1,
      exportedAt: new Date().toISOString(),
      input: serializeInput(state.input),
      summary: {
        tankType: state.design.tt.id, fluid: state.design.fluid.id,
        D: state.design.geo.D, H: state.design.geo.H, gross: state.design.geo.capacity,
        working: state.design.geo.working, steelT: state.design.quantities.totalSteel,
        totalCost: state.design.boq.total, currency: state.design.boq.currency,
      },
    };
    download(`${state.design.inp.docNo}-${state.design.inp.tankTag}.json`, JSON.stringify(payload, null, 2));
    toast('Design JSON exported');
  });

  document.getElementById('btnPrint').addEventListener('click', () => openPrint(reportHTML(state.design)));

  document.getElementById('projectSelect').addEventListener('change', (e) => {
    const id = e.target.value;
    if (!id) return;
    const p = loadProjects().find((x) => x.id === id);
    if (!p) return;
    state.input = { ...defaultInput(), ...p.input };
    state.tab = 'design';
    recompute();
    toast(`Loaded ${p.name}`);
  });

  document.getElementById('btnToggleSide').addEventListener('click', () => {
    document.body.classList.toggle('side-hidden');
  });

  initDownload();
}

document.addEventListener('DOMContentLoaded', init);
