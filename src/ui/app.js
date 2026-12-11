// Application shell: state, sidebar inputs, tabs, event wiring, storage, exports.
import { FLUIDS, findFluid } from '../data/fluids.js';
import { TANK_TYPES, findTankType, MATERIALS, SOILS, SITE_CLASSES, CURRENCIES, COUNTRIES, PLATE_WIDTHS, PLATE_LENGTHS, CLIENT_SCOPE } from '../data/standards.js';
import { computeDesign, defaultInput, normalizeInput, optimizeDesign, serializeInput, SCALAR_KEYS } from '../engine/index.js';
import { TABS, renderView, fmtMoney } from './views.js';
import { mount3D } from '../render/view3d.js';
import { mountAI } from './ai.js';
import { reportHTML, drawingsHTML, boqHTML, proposalHTML, farmHTML as farmReportHTML, openPrint } from './print.js';
// Farm state and storage are pure, so scripts/farm-test.js checks the same
// code the page runs.
import { createTank, addTank as farmAddTank, duplicateTank as farmDuplicateTank, editTank, saveFarm, loadFarm, newTankId } from '../state/farm.js';

const PROJ_KEY = 'tankforge.projects.v1';

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A farm holds many tanks. Each tank has its own input object and its own
// design; state.input and state.design always point at the active tank, so the
// sidebar and the tab pages keep working as before.
const state = {
  tanks: [],
  activeId: '',
  input: null,
  tab: 'farm',
  design: null,
  designs: new Map(),
  opt: null,
  optSig: '',
  view3d: null,
};

function activeTank() {
  return state.tanks.find((t) => t.id === state.activeId) || state.tanks[0];
}

function saveCurrent() {
  saveFarm(localStorage, state.tanks, state.activeId);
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
    <p class="hint">${d.materialAdvice ? `Recommended: <strong>${esc(d.materialAdvice.recommendedName.replace('ASTM ', ''))}</strong> — ${esc(d.materialAdvice.shortWhy)}` : 'Plate grade follows the product and the shell thickness.'}</p>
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
    <label class="field check"><input type="checkbox" data-check="mix" ${d.inp.mix ? 'checked' : ''}> Mixing (side-entry + jet mixer)</label>
  </div>

  <div class="side-group">
    <h4>Client supplies</h4>
    <p class="hint">Tick a service the client supplies. Its BOQ lines leave the price.</p>
    ${CLIENT_SCOPE.map((s) => `<label class="field check"><input type="checkbox" data-scope="${s.id}" ${d.inp.clientScope[s.id] ? 'checked' : ''}> ${esc(s.short)}</label>`).join('')}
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

/* --------------------------------------------------------------- tank farm */
function nextTag() {
  const nums = state.tanks.map((t) => {
    const m = /([A-Za-z]+-?)(\d+)$/.exec(String(t.input.tankTag || ''));
    return m ? Number(m[2]) : 0;
  });
  const next = Math.max(0, ...nums) + 1;
  return `TK-${String(next).padStart(3, '0')}`;
}

const fnum = (tid, d, label, name, o = {}) => `<label class="field"><span>${label}${o.suffix ? ` <em>${o.suffix}</em>` : ''}</span>
  <input type="number" data-tf="${tid}::${name}" value="${o.value !== undefined ? o.value : d.inp[name] == null ? '' : d.inp[name]}" step="${o.step || 'any'}" ${o.min !== undefined ? `min="${o.min}"` : ''} ${o.max !== undefined ? `max="${o.max}"` : ''}></label>`;

const fsel = (tid, d, label, name, options) => `<label class="field"><span>${label}</span><select data-tf="${tid}::${name}">
  ${options.map((o) => `<option value="${esc(o.value)}" ${String(d.inp[name]) === String(o.value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
</select></label>`;

const fchk = (tid, d, label, name) => `<label class="field check"><input type="checkbox" data-tfc="${tid}::${name}" ${d.inp[name] ? 'checked' : ''}> ${label}</label>`;

// One editable card per tank: the design inputs that matter most, the priced
// result beside them, and the cost of that tank on its own.
function farmCard(t, d) {
  const groups = [...new Set(FLUIDS.map((f) => f.group))];
  const fluidOpts = groups.map((g) => `<optgroup label="${esc(g)}">${FLUIDS.filter((f) => f.group === g)
    .map((f) => `<option value="${f.id}" ${d.inp.fluidId === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>`).join('');
  const sealPrimary = d.seals && d.seals.required ? [
    { value: 'auto', label: `Automatic — ${d.seals.recommendation.primaryName}` },
    ...d.seals.options.primary.map((o) => ({ value: o.id, label: o.name })),
  ] : [];
  const sealSecondary = d.seals && d.seals.required ? [
    { value: 'auto', label: `Automatic — ${d.seals.recommendation.secondaryName}` },
    ...d.seals.options.secondary.map((o) => ({ value: o.id, label: o.name })),
  ] : [];
  return `<section class="card farm-card" data-farm-card="${t.id}">
    <div class="card-head">
      <h3>${esc(d.inp.tankTag)} · ${esc(d.fluid.name)}</h3>
      <div class="farm-actions">
        <button class="btn ghost" data-action="use-tank" data-tank="${t.id}">Open</button>
        <button class="btn ghost" data-action="dup-tank" data-tank="${t.id}">Duplicate</button>
        <button class="btn ghost" data-action="print-tank" data-tank="${t.id}">Print</button>
        <button class="btn ghost" data-action="del-tank" data-tank="${t.id}">Remove</button>
      </div>
    </div>
    <div class="card-body">
      <p class="farm-sum">${esc(d.tt.name)} · <b>${d.geo.D.toFixed(2)} × ${d.geo.H.toFixed(2)} m</b> · gross ${Math.round(d.geo.capacity).toLocaleString('en-IN')} m³ · working ${Math.round(d.geo.working).toLocaleString('en-IN')} m³ · steel ${d.quantities.totalSteel.toFixed(1)} t · <b>${fmtMoney(d.boq.total, d.boq)}</b> · ${fmtMoney(d.boq.costPerM3, d.boq)}/m³</p>
      <div class="farm-group"><h5>Identity</h5><div class="farm-grid">
        <label class="field"><span>Tank tag</span><input type="text" data-tf="${t.id}::tankTag" value="${esc(d.inp.tankTag)}"></label>
        <label class="field"><span>Document no.</span><input type="text" data-tf="${t.id}::docNo" value="${esc(d.inp.docNo)}"></label>
        ${fnum(t.id, d, 'Rev', 'rev')}
      </div></div>
      <div class="farm-group"><h5>Product &amp; tank</h5><div class="farm-grid">
        <label class="field"><span>Stored product</span><select data-tf="${t.id}::fluidId">${fluidOpts}</select></label>
        ${fsel(t.id, d, 'Tank configuration', 'tankType', TANK_TYPES.map((x) => ({ value: x.id, label: x.name })))}
        ${fnum(t.id, d, 'Volume required', 'volume', { suffix: 'm³', min: 5, step: 10 })}
        ${fnum(t.id, d, 'H / D ratio', 'ratio', { min: 0.2, max: 1.2, step: 0.01 })}
        ${fnum(t.id, d, 'Diameter override', 'overrideD', { suffix: 'm', min: 0, step: 0.5 })}
        ${fnum(t.id, d, 'Height override', 'overrideH', { suffix: 'm', min: 0, step: 0.5 })}
        ${fnum(t.id, d, 'Liquid level override', 'overrideLevel', { suffix: 'm', min: 0, step: 0.1 })}
        ${fsel(t.id, d, 'Course height', 'plateWidth', PLATE_WIDTHS.map((w) => ({ value: w, label: `${w} mm` })))}
        ${fsel(t.id, d, 'Plate length', 'plateLength', PLATE_LENGTHS.map((w) => ({ value: w, label: `${w} mm` })))}
        ${fsel(t.id, d, 'Material', 'materialId', MATERIALS.map((m) => ({ value: m.id, label: m.name.replace('ASTM ', '') })))}
        ${fnum(t.id, d, 'Roof slope 1:', 'roofSlope', { min: 6, max: 40, step: 1 })}
        ${fnum(t.id, d, 'Bottom slope 1:', 'bottomSlope', { min: 50, step: 10 })}
      </div></div>
      <div class="farm-group"><h5>Site &amp; environment</h5><div class="farm-grid">
        ${fnum(t.id, d, 'Wind', 'windSpeed', { suffix: 'km/h', min: 80, max: 300, step: 5 })}
        ${fsel(t.id, d, 'Site class', 'siteClass', SITE_CLASSES.map((x) => ({ value: x.id, label: x.name })))}
        ${fnum(t.id, d, 'Ss (0.2 s)', 'ss', { min: 0, step: 0.01 })}
        ${fnum(t.id, d, 'S1 (1.0 s)', 's1', { min: 0, step: 0.01 })}
        ${fnum(t.id, d, 'Importance', 'importance', { step: 0.05 })}
        ${fsel(t.id, d, 'Soil', 'soil', SOILS.map((x) => ({ value: x.id, label: x.name })))}
        ${fnum(t.id, d, 'Bearing (0 = auto)', 'soilBearing', { suffix: 'kPa', min: 0, step: 10 })}
        ${fnum(t.id, d, 'Bund wall', 'bundHeight', { suffix: 'm', min: 0.6, max: 1.8, step: 0.1 })}
      </div></div>
      <div class="farm-group"><h5>Systems, roof &amp; testing</h5><div class="farm-grid">
        ${fsel(t.id, d, 'Foam type', 'foamType', [{ value: 'AFFF 3%', label: 'AFFF 3%' }, { value: 'AR-AFFF 6%', label: 'AR-AFFF 6%' }])}
        ${fsel(t.id, d, 'Leak scheme', 'leakSystem', [{ value: 'double-bottom', label: 'Double bottom' }, { value: 'inventory', label: 'Inventory / sump' }])}
        ${fnum(t.id, d, 'CP current', 'cpCurrentDensity', { suffix: 'mA/m²', min: 10, max: 300, step: 10 })}
        ${fnum(t.id, d, 'RT vertical', 'rtPct', { suffix: '%', min: 0, max: 100, step: 5 })}
        ${sealPrimary.length ? fsel(t.id, d, 'Primary rim seal', 'sealPrimary', sealPrimary) : ''}
        ${sealSecondary.length ? fsel(t.id, d, 'Secondary rim seal', 'sealSecondary', sealSecondary) : ''}
        ${fchk(t.id, d, 'Thermal insulation', 'insulate')}
        ${fchk(t.id, d, 'Mixing (side-entry + jet mixer)', 'mix')}
        ${fchk(t.id, d, 'Annular plate ring', 'annularPlate')}
      </div></div>
      <div class="farm-group"><h5>Client supplies</h5><div class="farm-grid farm-checks">
        ${CLIENT_SCOPE.map((s) => `<label class="field check"><input type="checkbox" data-tfs="${t.id}::${s.id}" ${d.inp.clientScope[s.id] ? 'checked' : ''}> ${esc(s.short)}</label>`).join('')}
      </div></div>
      <div class="farm-group"><h5>Commercial</h5><div class="farm-grid">
        ${fsel(t.id, d, 'Country', 'country', COUNTRIES.map((c) => ({ value: c.id, label: c.name })))}
        ${fsel(t.id, d, 'Currency', 'currency', CURRENCIES.map((c) => ({ value: c.id, label: `${c.id} (${c.symbol.trim()})` })))}
        ${fnum(t.id, d, 'FX rate', 'fx', { min: 0.0001, step: 0.0001 })}
        ${fnum(t.id, d, 'Rate factor', 'rateFactor', { min: 0.2, step: 0.05 })}
        ${fnum(t.id, d, 'Tax', 'taxPctDisplay', { suffix: '%', min: 0, max: 50, step: 1, value: Math.round(d.inp.taxPct * 100) })}
      </div></div>
    </div>
  </section>`;
}

function farmHTML() {
  const rows = state.tanks.map((t) => ({ t, d: state.designs.get(t.id) })).filter((x) => x.d);
  if (!rows.length) return `<div class="view-head"><div><h2>Tank farm</h2><p>No tank yet.</p></div><div class="view-actions"><button class="btn accent" data-action="add-tank">Add tank</button></div></div>`;
  const total = rows.reduce((a, { d }) => ({
    gross: a.gross + d.geo.capacity,
    working: a.working + d.geo.working,
    steel: a.steel + d.quantities.totalSteel,
    cost: a.cost + d.boq.total,
  }), { gross: 0, working: 0, steel: 0, cost: 0 });
  const boq = rows[0].d.boq;
  const M = (v) => fmtMoney(v, boq);
  const table = `<div class="tbl-wrap farm-table"><table>
    <thead><tr><th>Tank</th><th>Product</th><th>Configuration</th><th>D × H m</th><th>Gross m³</th><th>Working m³</th><th>Steel t</th><th>Package</th><th>Cost / m³</th><th>Share</th></tr></thead>
    <tbody>${rows.map(({ t, d }) => `<tr class="${t.id === state.activeId ? 'active' : ''}">
      <td><b>${esc(d.inp.tankTag)}</b></td>
      <td>${esc(d.fluid.name)}</td>
      <td>${esc(d.tt.short)}</td>
      <td>${d.geo.D.toFixed(2)} × ${d.geo.H.toFixed(2)}</td>
      <td>${Math.round(d.geo.capacity).toLocaleString('en-IN')}</td>
      <td>${Math.round(d.geo.working).toLocaleString('en-IN')}</td>
      <td>${d.quantities.totalSteel.toFixed(1)}</td>
      <td>${M(d.boq.total)}</td>
      <td>${M(d.boq.costPerM3)}</td>
      <td>${Math.round((d.boq.total / Math.max(total.cost, 1)) * 100)}%</td>
    </tr>`).join('')}
    <tr class="tot"><td><b>Total</b></td><td></td><td></td><td></td><td><b>${Math.round(total.gross).toLocaleString('en-IN')}</b></td><td><b>${Math.round(total.working).toLocaleString('en-IN')}</b></td><td><b>${total.steel.toFixed(1)}</b></td><td><b>${M(total.cost)}</b></td><td>${M(total.cost / Math.max(total.working, 1))}</td><td>100%</td></tr>
    </tbody></table></div>`;
  const kpi = (label, value, note = '') => `<div class="kpi"><div class="kpi-label">${esc(label)}</div><div class="kpi-value">${value}</div>${note ? `<div class="kpi-note">${note}</div>` : ''}</div>`;
  return `
  <div class="view-head"><div><h2>Tank farm</h2><p>${rows.length} tank${rows.length === 1 ? '' : 's'} in this farm · each tank is designed on its own inputs</p></div>
    <div class="view-actions">
      <button class="btn accent" data-action="add-tank">Add tank</button>
      <button class="btn" data-action="print-farm">Print farm summary</button>
    </div></div>
  <div class="kpis">
    ${kpi('Tanks', rows.length, 'separate design each')}
    ${kpi('Gross capacity', `${Math.round(total.gross).toLocaleString('en-IN')} m³`, `${Math.round(total.working).toLocaleString('en-IN')} m³ working`)}
    ${kpi('Total steel', `${total.steel.toFixed(1)} t`, 'all tanks')}
    ${kpi('Package total', M(total.cost), `${M(total.cost / Math.max(total.working, 1))}/m³`)}
    ${kpi('Average tank', M(total.cost / rows.length), 'package each')}
  </div>
  ${(() => {
    const pid = rows[0].t.id;
    const d0 = rows[0].d;
    return `<section class="card"><div class="card-head"><h3>Project</h3><span class="card-sub">one value for every tank</span></div>
    <div class="card-body"><div class="farm-grid">
      <label class="field"><span>Project name</span><input type="text" data-tf="${pid}::projectName" value="${esc(d0.inp.projectName)}"></label>
      <label class="field"><span>Client</span><input type="text" data-tf="${pid}::client" value="${esc(d0.inp.client)}"></label>
      <label class="field"><span>Location</span><input type="text" data-tf="${pid}::location" value="${esc(d0.inp.location)}"></label>
      ${fsel(pid, d0, 'Country', 'country', COUNTRIES.map((c) => ({ value: c.id, label: c.name })))}
      ${fsel(pid, d0, 'Currency', 'currency', CURRENCIES.map((c) => ({ value: c.id, label: `${c.id} (${c.symbol.trim()})` })))}
      ${fnum(pid, d0, 'FX rate', 'fx', { min: 0.0001, step: 0.0001 })}
      ${fnum(pid, d0, 'Tax', 'taxPctDisplay', { suffix: '%', min: 0, max: 50, step: 1, value: Math.round(d0.inp.taxPct * 100) })}
      ${fnum(pid, d0, 'Rate factor', 'rateFactor', { min: 0.2, step: 0.05 })}
      <label class="field"><span>Start date</span><input type="date" data-tf="${pid}::startDate" value="${esc(d0.inp.startDate)}"></label>
    </div></div></section>`;
  })()}
  ${table}
  <p class="hint">Edit any value in a tank card. The active tank is also in the sidebar and in the design tabs. Project name, client, location, country, currency and tax apply to every tank.</p>
  ${rows.map(({ t, d }) => farmCard(t, d)).join('')}`;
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
  const view = document.getElementById('view');
  if (state.tab === 'farm') {
    view.innerHTML = farmHTML();
    if (state.view3d) { state.view3d.dispose(); state.view3d = null; }
    document.querySelector('.content').scrollTop = 0;
    syncTabsHeight();
    return;
  }
  if (state.tab === 'optimize' && !state.opt) {
    const sig = JSON.stringify(serializeInput(state.design.inp));
    if (sig !== state.optSig) {
      state.opt = optimizeDesign(state.design.inp);
      state.optSig = sig;
    }
  }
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
  state.input = activeTank().input;
  state.designs = new Map();
  for (const t of state.tanks) {
    try { state.designs.set(t.id, computeDesign(t.input)); }
    catch (e) { console.error('Tank design failed:', t.input.tankTag, e); }
  }
  if (!state.designs.has(state.activeId) && state.tanks.length) state.activeId = state.tanks[0].id;
  state.design = state.designs.get(state.activeId) || computeDesign(defaultInput());
  state.opt = null;
  state.optSig = '';
  saveCurrent();
  renderSidebar();
  renderTabs();
  renderMain();
  renderProjectSelect();
  renderTankSelect();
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
  if (!editTank(state.tanks, state.activeId, name, v)) return;
  recompute();
  if (contentEl) contentEl.scrollTop = scrollTop;
}

// A change in a farm card edits that tank, not the active one.
function applyTankField(attr, el) {
  const [id, name] = String(attr).split('::');
  const contentEl = document.querySelector('.content');
  const scrollTop = contentEl ? contentEl.scrollTop : 0;
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.type !== 'text' && el.type !== 'date' && el.tagName !== 'SELECT') v = v === '' ? 0 : Number(v);
  if (!editTank(state.tanks, id, name, v)) return;
  recompute();
  if (contentEl) contentEl.scrollTop = scrollTop;
}

function addTank() {
  const t = farmAddTank(state.tanks, state.activeId, {
    tankTag: nextTag(),
    docNo: `TF-DES-${String(state.tanks.length + 1).padStart(3, '0')}`,
  });
  state.activeId = t.id;
  state.input = t.input;
  recompute();
  toast(`Tank ${t.input.tankTag} added`);
}

function duplicateTank(id) {
  const src = state.tanks.find((t) => t.id === id);
  if (!src) return;
  const copy = farmDuplicateTank(state.tanks, id, { tankTag: nextTag(), docNo: `${src.input.docNo}-A` });
  if (!copy) return;
  state.activeId = copy.id;
  state.input = copy.input;
  recompute();
  toast(`Tank ${copy.input.tankTag} copied from ${src.input.tankTag}`);
}

function deleteTank(id) {
  if (state.tanks.length <= 1) { toast('Keep at least one tank'); return; }
  const t = state.tanks.find((x) => x.id === id);
  if (!t) return;
  if (!confirm(`Remove tank ${t.input.tankTag}? The design inputs for this tank are lost.`)) return;
  state.tanks = state.tanks.filter((x) => x.id !== id);
  if (state.activeId === id) state.activeId = state.tanks[0].id;
  state.input = activeTank().input;
  recompute();
  toast(`Tank ${t.input.tankTag} removed`);
}

function renderProjectSelect() {
  const sel = document.getElementById('projectSelect');
  if (!sel) return;
  const list = loadProjects();
  sel.innerHTML = `<option value="">Saved projects (${list.length})</option>` + list.map((p) => {
    const n = Array.isArray(p.tanks) ? p.tanks.length : 1;
    return `<option value="${esc(p.id)}">${esc(p.name)} · ${n} tank${n === 1 ? '' : 's'}</option>`;
  }).join('');
}

function renderTankSelect() {
  const sel = document.getElementById('tankSelect');
  if (!sel) return;
  sel.innerHTML = state.tanks.map((t) => {
    const d = state.designs.get(t.id);
    const label = `${t.input.tankTag || 'Tank'} · ${d ? d.fluid.name : ''}`;
    return `<option value="${esc(t.id)}" ${t.id === state.activeId ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('');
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
  const farm = loadFarm(localStorage);
  state.tanks = farm.tanks;
  state.activeId = farm.activeId;
  state.input = activeTank().input;
  state.tab = 'farm';
  recompute();

  document.getElementById('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    state.tab = b.dataset.tab;
    renderTabs();
    renderMain();
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.tf) { applyTankField(t.dataset.tf, t); return; }
    if (t.dataset && t.dataset.tfc) {
      const [id, name] = t.dataset.tfc.split('::');
      const tank = state.tanks.find((x) => x.id === id);
      if (tank) { tank.input[name] = t.checked; recompute(); }
      return;
    }
    if (t.dataset && t.dataset.tfs) {
      const [id, name] = t.dataset.tfs.split('::');
      const tank = state.tanks.find((x) => x.id === id);
      if (tank) {
        tank.input.clientScope = { ...(tank.input.clientScope || {}), [name]: t.checked };
        recompute();
        toast(t.checked ? 'Service moved to client scope' : 'Service back in the package');
      }
      return;
    }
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
    if (t.dataset && t.dataset.scope) {
      const id = t.dataset.scope;
      state.input.clientScope = { ...(state.input.clientScope || {}), [id]: t.checked };
      recompute();
      toast(t.checked ? 'Service moved to client scope' : 'Service back in the package');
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
      } else if (a === 'apply-seals') {
        state.input.sealPrimary = 'auto';
        state.input.sealSecondary = 'auto';
        recompute();
        toast('Recommended rim seals applied');
      } else if (a === 'add-tank') {
        addTank();
      } else if (a === 'dup-tank') {
        duplicateTank(t.dataset.tank);
      } else if (a === 'del-tank') {
        deleteTank(t.dataset.tank);
      } else if (a === 'use-tank') {
        const tank = state.tanks.find((x) => x.id === t.dataset.tank);
        if (tank) {
          state.activeId = tank.id;
          state.input = tank.input;
          state.tab = 'design';
          recompute();
          toast(`Editing ${tank.input.tankTag}`);
        }
      } else if (a === 'print-tank') {
        const d = state.designs.get(t.dataset.tank);
        if (d) openPrint(reportHTML(d));
      } else if (a === 'print-farm') {
        openPrint(farmReportHTML(state.tanks.map((x) => state.designs.get(x.id))));
        toast('Farm summary opened for printing');
      } else if (a === 'apply-material') {
        const rec = state.design.materialAdvice;
        state.input.materialId = rec.recommended;
        recompute();
        toast(`Material set to ${rec.recommendedName.replace('ASTM ', '')}`);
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
    const id = `${(inp.projectName || 'tank').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-farm`;
    const rec = {
      id, name: inp.projectName || 'Untitled', savedAt: new Date().toISOString(),
      tanks: state.tanks.map((t) => ({ id: t.id, input: serializeInput(t.input) })),
      activeId: state.activeId,
    };
    const idx = list.findIndex((p) => p.id === id);
    if (idx >= 0) list[idx] = rec; else list.push(rec);
    saveProjects(list);
    renderProjectSelect();
    toast(`Project saved (${state.tanks.length} tank${state.tanks.length === 1 ? '' : 's'})`);
  });

  document.getElementById('btnNew').addEventListener('click', () => {
    if (!confirm('Start a new tank farm? All tanks in this workspace are replaced.')) return;
    const t = createTank({ ...defaultInput(), tankTag: 'TK-001', docNo: 'TF-DES-001' });
    state.tanks = [t];
    state.activeId = t.id;
    state.input = t.input;
    state.tab = 'farm';
    recompute();
    toast('New tank farm started');
  });

  document.getElementById('btnExport').addEventListener('click', () => {
    const summary = state.tanks.map((t) => {
      const d = state.designs.get(t.id);
      return d ? {
        tankTag: d.inp.tankTag, tankType: d.tt.id, fluid: d.fluid.id,
        D: d.geo.D, H: d.geo.H, gross: d.geo.capacity, working: d.geo.working,
        steelT: d.quantities.totalSteel, totalCost: d.boq.total, currency: d.boq.currency,
      } : { tankTag: t.input.tankTag };
    });
    const payload = {
      app: 'TankForge',
      version: 2,
      exportedAt: new Date().toISOString(),
      activeId: state.activeId,
      tanks: state.tanks.map((t) => ({ id: t.id, input: serializeInput(t.input) })),
      summary,
      farm: {
        tanks: state.tanks.length,
        totalCost: summary.reduce((a, s) => a + (s.totalCost || 0), 0),
        currency: state.design.boq.currency,
      },
    };
    download(`${state.design.inp.docNo}-tank-farm.json`, JSON.stringify(payload, null, 2));
    toast('Tank farm JSON exported');
  });

  document.getElementById('btnPrint').addEventListener('click', () => openPrint(reportHTML(state.design)));

  document.getElementById('projectSelect').addEventListener('change', (e) => {
    const id = e.target.value;
    if (!id) return;
    const p = loadProjects().find((x) => x.id === id);
    if (!p) return;
    const saved = Array.isArray(p.tanks) && p.tanks.length ? p.tanks : (p.input ? [{ id: newTankId(), input: p.input }] : []);
    const tanks = saved.map((t) => ({ id: t.id || newTankId(), input: serializeInput(normalizeInput(t.input)) }));
    if (!tanks.length) return;
    state.tanks = tanks;
    state.activeId = tanks.some((t) => t.id === p.activeId) ? p.activeId : tanks[0].id;
    state.input = activeTank().input;
    state.tab = 'farm';
    recompute();
    toast(`Loaded ${p.name} (${tanks.length} tank${tanks.length === 1 ? '' : 's'})`);
  });

  document.getElementById('tankSelect').addEventListener('change', (e) => {
    const t = state.tanks.find((x) => x.id === e.target.value);
    if (!t) return;
    state.activeId = t.id;
    state.input = t.input;
    if (state.tab === 'farm') { recompute(); return; }
    state.tab = 'design';
    recompute();
    toast(`Editing ${t.input.tankTag}`);
  });

  document.getElementById('btnToggleSide').addEventListener('click', () => {
    document.body.classList.toggle('side-hidden');
  });

  initDownload();
}

document.addEventListener('DOMContentLoaded', init);
