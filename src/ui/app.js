// Application shell: state, sidebar inputs, tabs, event wiring, storage, exports.
import { FLUIDS, findFluid } from '../data/fluids.js';
import { TANK_TYPES, findTankType, MATERIALS, SOILS, SITE_CLASSES, CURRENCIES, COUNTRIES, PLATE_WIDTHS, PLATE_LENGTHS, CLIENT_SCOPE, CODE_EDITIONS } from '../data/standards.js';
import { GIRDER_SECTIONS } from '../data/girders.js';
import { computeDesign, defaultInput, normalizeInput, optimizeDesign, serializeInput, SCALAR_KEYS } from '../engine/index.js';
import { TABS, TAB_GROUPS, renderView, fmtMoney } from './views.js';
import { PAINT_CLIENTS } from '../data/paintSpecs.js';
import { mount3D } from '../render/view3d.js';
import { mountAI } from './ai.js';
import { reportHTML, drawingsHTML, boqHTML, proposalHTML, hydrotestHTML, nozzleScheduleHTML, farmHTML as farmReportHTML, openPrint } from './print.js';
// Farm state and storage are pure, so scripts/farm-test.js checks the same
// code the page runs.
import { createTank, addTank as farmAddTank, duplicateTank as farmDuplicateTank, editTank, newTankId, farmFile, parseFarmFile } from '../state/farm.js';
// All saved-project storage and the optional cloud sync live behind this one
// module. The page never reads a project key or calls the network itself.
import { store } from '../state/store.js';
// The admin tab is plain HTML; the database decides who may use it.
import { adminHTML, readAccountForm } from './admin.js';
import { excelExport } from '../engine/excel.js';
import { dxfExport } from '../engine/dxf.js';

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
  projects: [],
  isAdmin: false,
  adminAccounts: [],
  adminMembers: [],
  adminEdit: null,
  totp: null,
  totpSetup: null,
  // Tank farm cards: only the tanks in this set show their input fields.
  farmOpen: new Set(),
};

function activeTank() {
  return state.tanks.find((t) => t.id === state.activeId) || state.tanks[0];
}

function saveCurrent() {
  store.saveWorking(state.tanks, state.activeId);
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
    <h4>Design basis</h4>
    <label class="field"><span>Code edition</span><select data-field="codeEdition">
      ${CODE_EDITIONS.map((e) => `<option value="${esc(e.label)}" ${d.inp.codeEdition === e.label ? 'selected' : ''}>${esc(e.label)}</option>`).join('')}
    </select></label>
    <label class="field"><span>Shell method</span><select data-field="shellMethod">
      <option value="auto" ${d.inp.shellMethod === 'auto' ? 'selected' : ''}>Auto — best value for this tank</option>
      <option value="one-foot" ${d.inp.shellMethod === 'one-foot' ? 'selected' : ''}>One-foot method — 5.6.3.2</option>
      <option value="vdp" ${d.inp.shellMethod === 'vdp' ? 'selected' : ''}>Variable design point — 5.6.4</option>
    </select></label>
    ${selectField('Nozzle neck wall', 'neckSchedule', [
      { value: 'code', label: 'Code minimum — Sch 80 to NPS 8, plate above' },
      { value: 'sch40', label: 'Schedule 40 — below 5.7.6.4' },
    ], d)}
    <div class="two">
      <label class="field"><span>Top girder</span><select data-field="girderTop">
        <option value="auto" ${d.inp.girderTop === 'auto' ? 'selected' : ''}>Auto (lightest that passes)</option>
        ${GIRDER_SECTIONS.map((s) => `<option value="${s.id}" ${d.inp.girderTop === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
      </select></label>
      <label class="field"><span>Int. girder</span><select data-field="girderInt">
        <option value="auto" ${d.inp.girderInt === 'auto' ? 'selected' : ''}>Auto</option>
        ${GIRDER_SECTIONS.map((s) => `<option value="${s.id}" ${d.inp.girderInt === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
      </select></label>
    </div>
    <p class="hint">${d.shell.auto ? `${esc(d.shell.auto.why)} ` : `${esc(d.shell.methodLabel)} method in use. `}The edition sets the clause numbers in the report. The shell method and the girder choice are stored with the project.</p>
  </div>

  <div class="side-group">
    <h4>Product &amp; tank</h4>
    <label class="field"><span>Stored product</span><select data-field="fluidId">${fluidOpts}</select></label>
    <label class="field"><span>Tank configuration</span><select data-field="tankType">
      ${TANK_TYPES.map((t) => `<option value="${t.id}" ${d.inp.tankType === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
    </select></label>
    <label class="field"><span>Volume required <em>m³</em></span><input type="number" data-field="volume" value="${d.inp.volume}" min="5" step="10"></label>
    <label class="field"><span>H/D ratio <em>0 = auto</em></span>
      <input type="number" data-field="ratio" value="${d.inp.ratio}" min="0" max="1.2" step="0.05">
    </label>
    <div class="two">
      ${autoField('Density G', 'G', 'gManual', d, { step: '0.01' })}
      ${autoField('Corrosion allow. <em>mm</em>', 'ca', 'caManual', d, { step: '0.5' })}
    </div>
    ${autoField('Freeboard <em>m</em>', 'freeboard', 'freeboardManual', d, { step: '0.05' })}
    ${field('Design metal temp <em>°C, 0 = auto</em>', 'metalTemp', d, { step: 5, min: 0, max: 300 })}
    <p class="hint">${d.inp.designMetalTemp} °C (${esc(d.inp.metalTempBasis)}). Stainless shells read S<sub>d</sub> from Annex S Table S.2a at this temperature; 0 takes the product temperature, not below 40 °C.</p>
    <p class="hint">${d.geo.ratioAuto ? `Automatic: H/D ${d.geo.ratioActual} gives the lowest steel, weld and course cost for this volume.` : 'Manual H/D.'} Type a diameter or height under Geometry overrides to fix one of them.</p>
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
    <div class="two">
      ${field('Internal pressure <em>kPa</em>', 'designPressure', d, { step: '0.5', min: 0, max: 18 })}
      <span class="hint">Annex F, fixed roof only; 0 = atmospheric</span>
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
    ${selectField('Paint spec', 'paintSpec', [{ value: 'auto', label: 'Auto (client name, then country)' }, ...PAINT_CLIENTS.map((c) => ({ value: c.id, label: `${c.short}${c.verified ? '' : ' (indicative)'}` }))], d)}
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
  </div>

  <div class="side-group">
    <h4>Site resources</h4>
    ${field('Shift hours <em>h / day</em>', 'hoursPerDay', d, { step: 1, min: 4, max: 24 })}
    <p class="hint">Manpower and plant in Manpower &amp; equipment use this shift length. Site rates follow the city and country. Each row can be overridden.</p>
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
  const open = state.farmOpen.has(t.id);
  return `<section class="card farm-card ${open ? 'open' : 'closed'}" data-farm-card="${t.id}">
    <div class="card-head">
      <h3>${esc(d.inp.tankTag)} · ${esc(d.fluid.name)}</h3>
      <div class="farm-actions">
        <button class="btn ghost" data-action="toggle-card" data-tank="${t.id}" aria-expanded="${open}">${open ? 'Collapse' : 'Expand'}</button>
        <button class="btn ghost" data-action="use-tank" data-tank="${t.id}">Open</button>
        <button class="btn ghost" data-action="dup-tank" data-tank="${t.id}">Duplicate</button>
        <button class="btn ghost" data-action="print-tank" data-tank="${t.id}">Print</button>
        <button class="btn ghost" data-action="del-tank" data-tank="${t.id}">Remove</button>
      </div>
    </div>
    <div class="farm-headline"><p class="farm-sum">${esc(d.tt.name)} · <b>${d.geo.D.toFixed(2)} × ${d.geo.H.toFixed(2)} m</b> · gross ${Math.round(d.geo.capacity).toLocaleString('en-IN')} m³ · working ${Math.round(d.geo.working).toLocaleString('en-IN')} m³ · steel ${d.quantities.totalSteel.toFixed(1)} t · <b>${fmtMoney(d.boq.total, d.boq)}</b> · ${fmtMoney(d.boq.costPerM3, d.boq)}/m³</p></div>
    <div class="card-body" ${open ? '' : 'hidden'}>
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
    <tbody>${rows.map(({ t, d }) => `<tr class="${t.id === state.activeId ? 'active' : ''}" data-action="select-tank" data-tank="${t.id}" title="Click to select this tank">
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

// The banner shows the code edition and rate-set date stored with the active
// project, so old work shows the basis it was made on.
function renderBasis(d) {
  const code = document.getElementById('basisCode');
  const rate = document.getElementById('basisRate');
  if (code) code.textContent = d.inp.codeEdition || 'API 650';
  if (rate) rate.textContent = d.inp.rateDate || '—';
}

// The bar has two rows: the categories, then the pages of the open category.
// The Admin page sits with the overview pages, so it is not in the way.
function activeGroupId() {
  const g = TAB_GROUPS.find((x) => x.tabs.includes(state.tab));
  return g ? g.id : TAB_GROUPS[0].id;
}

function renderTabs() {
  const bar = document.getElementById('tabs');
  const gid = activeGroupId();
  const group = TAB_GROUPS.find((g) => g.id === gid) || TAB_GROUPS[0];
  const pages = group.tabs.filter((id) => TABS.some((t) => t.id === id));
  const adminPage = state.isAdmin && gid === TAB_GROUPS[0].id;
  bar.innerHTML = `
    <div class="tab-groups">${TAB_GROUPS.map((g) => `<button class="tab-group ${g.id === gid ? 'active' : ''}" data-group="${g.id}">${esc(g.label)}</button>`).join('')}</div>
    <div class="tab-pages">${pages.map((id) => {
      const t = TABS.find((x) => x.id === id);
      return `<button class="tab ${state.tab === id ? 'active' : ''}" data-tab="${id}">${esc(t.label)}</button>`;
    }).join('')}${adminPage ? `<button class="tab ${state.tab === 'admin' ? 'active' : ''}" data-tab="admin">Admin</button>` : ''}</div>`;
  syncTabsHeight();
}

// A plain sentence for a licence that blocks cloud save and the AI reader.
function licenceText() {
  const l = store.getLicence();
  if (!l || !l.reason) return '';
  return `${l.reason} Cloud save and the AI reader are off. You can still view, edit on this machine and print.`;
}

// Plan and status, small and quiet, in the sidebar footer.
function renderAccountLine() {
  const el = document.getElementById('accountLine');
  const btn = document.getElementById('btnAccount');
  const user = store.currentUser();
  if (btn) btn.hidden = !user;
  if (!el) return;
  const l = store.getLicence();
  if (!user || !l || !l.account) { el.hidden = true; el.textContent = ''; return; }
  const a = l.account;
  const status = String(a.status).replace('_', ' ');
  el.textContent = l.canSave
    ? `Plan: ${a.plan} · ${status}${l.role === 'admin' ? ' · admin' : ''}`
    : licenceText();
  el.className = `account-line${l.canSave ? '' : ' warn'}`;
  el.hidden = false;
}

function renderAdmin(view) {
  view.innerHTML = adminHTML({
    accounts: state.adminAccounts, members: state.adminMembers, edit: state.adminEdit,
  });
  document.querySelector('.content').scrollTop = 0;
  syncTabsHeight();
}

async function refreshAdmin() {
  try {
    const d = await store.adminData();
    state.adminAccounts = d.accounts || [];
    state.adminMembers = d.members || [];
  } catch (err) {
    toast(err.message || 'Could not load the accounts', 'warn');
  }
  if (state.tab === 'admin') renderMain();
}

async function initLicence() {
  const l = await store.loadLicence();
  state.isAdmin = !!(l && l.role === 'admin');
  renderAccountLine();
  renderTabs();
  if (state.tab === 'admin' && !state.isAdmin) { state.tab = 'farm'; renderMain(); }
  else if (state.tab === 'admin') await refreshAdmin();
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
  if (state.tab === 'admin' && state.isAdmin) { renderAdmin(view); return; }
  if (state.tab === 'ai' && !store.canSync()) {
    view.innerHTML = `<div class="view-head"><div><h2>AI reader</h2><p>Read-only</p></div></div>
      <section class="card"><div class="card-body"><p>${esc(licenceText())}</p></div></section>`;
    if (state.view3d) { state.view3d.dispose(); state.view3d = null; }
    document.querySelector('.content').scrollTop = 0;
    syncTabsHeight();
    return;
  }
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
  const rel = state.design.shell && state.design.shell.release;
  const holdBanner = rel && rel.held
    ? `<section class="card" style="border:2px solid #b91c1c;background:#fef2f2;margin-bottom:14px"><div class="card-body">
        <h3 style="margin:0 0 4px;color:#b91c1c">${esc(rel.title)}</h3>
        <p style="margin:0">${rel.reasons.map(esc).join(' ')}</p>
        <p class="muted small" style="margin:6px 0 0">The package is shown for study only. Correct the shell schedule, or approve a plate above the ${rel.cap} mm stock cap, before any output is used for fabrication.</p>
      </div></section>`
    : '';
  view.innerHTML = holdBanner + renderView(state.tab, state.design, state.opt);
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

// An edit rebuilds the sidebar, the view and the tab bar, so the browser loses
// the focused field and the scroll position. These helpers find the same field
// again after the rebuild. A Tab key press also records where focus should go
// next (a field in the rebuilt parts, or a header/footer control if the last
// field was left), so the page does not jump back to the top.
const KEY_ATTRS = new Set([
  'data-field', 'data-check', 'data-scope', 'data-tf', 'data-tfc', 'data-tfs', 'data-auto',
  'data-res', 'data-rate', 'data-course-count', 'data-course-width', 'data-course-thk', 'data-filter-city',
  'data-tab', 'data-group',
]);
const KEY_ROOTS = ['#sidebarBody', '#view', '#tabs'];
let tabTarget = null;
let tabTargetTimer = 0;

// A field in a part that recompute rebuilds is found again by its key.
function editKey(el) {
  if (!el || !el.closest) return null;
  const root = KEY_ROOTS.find((r) => el.closest(r));
  if (!root) return null;
  for (const name of el.getAttributeNames()) {
    if (KEY_ATTRS.has(name)) return { root, attr: name, value: el.getAttribute(name) };
  }
  return null;
}

// A target is a key for a rebuilt field, or a plain element (header, footer)
// that the rebuild does not replace.
function focusTarget(t) {
  if (!t) return;
  let el = t.el;
  if (!el) {
    const root = document.querySelector(t.root);
    const esc = window.CSS && CSS.escape ? CSS.escape : (s) => String(s).replace(/"/g, '\\"');
    el = root && root.querySelector(`[${t.attr}="${esc(t.value)}"]`);
  }
  if (el && el.isConnected && !el.disabled) el.focus({ preventScroll: true });
}

function recompute() {
  const side = document.querySelector('.sidebar');
  const content = document.querySelector('.content');
  const sideScroll = side ? side.scrollTop : 0;
  const contentScroll = content ? content.scrollTop : 0;
  const target = tabTarget || editKey(document.activeElement);
  tabTarget = null;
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
  renderBasis(state.design);
  if (side) side.scrollTop = sideScroll;
  if (content) content.scrollTop = contentScroll;
  focusTarget(target);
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
  const isCheck = el.type === 'checkbox';
  let v = isCheck ? el.checked : el.value;
  if (!isCheck && el.type !== 'text' && el.type !== 'date' && el.tagName !== 'SELECT') {
    v = v === '' ? 0 : Number(v);
  }
  if (!isCheck && el.dataset && el.dataset.scale) {
    v = Number(v) * Number(el.dataset.scale);
  }
  if (!editTank(state.tanks, state.activeId, name, v)) return;
  if (name === 'ratio') state.input.ratioManual = Number(v) > 0;
  recompute();
}

// A change in a farm card edits that tank, not the active one.
function applyTankField(attr, el) {
  const [id, name] = String(attr).split('::');
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.type !== 'text' && el.type !== 'date' && el.tagName !== 'SELECT') v = v === '' ? 0 : Number(v);
  if (!editTank(state.tanks, id, name, v)) return;
  recompute();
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
  const list = state.projects;
  sel.innerHTML = `<option value="">Saved projects (${list.length})</option>` + list.map((p) => {
    const n = Number(p.tanks) || 0;
    const tag = p.source === 'cloud' ? ' · cloud' : '';
    return `<option value="${esc(p.id)}">${esc(p.name)} · ${n} tank${n === 1 ? '' : 's'}${tag}</option>`;
  }).join('');
}

async function refreshProjects() {
  try { state.projects = await store.list(); } catch (e) { state.projects = store.localProjects(); }
  renderProjectSelect();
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

function downloadBytes(filename, bytes, mime) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function boqCSV(d) {
  const rows = [['Code', 'Group', 'Description', 'Unit', 'Qty', 'Rate', 'Amount']];
  d.boq.items.forEach((i) => rows.push([i.code, i.group, i.desc, i.unit, i.qty, i.supplyRate ?? i.rate, i.supplyAmount ?? i.amount]));
  rows.push([], ['Price basis', '', '', '', '', '', '']);
  rows.push(['BOQ lines at all-in rates (reference)', '', '', '', '', '', d.boq.subtotal]);
  rows.push(['Less labour, plant, consumables & NDT', '', '', '', '', '', -d.boq.worksSubtotal]);
  rows.push(['Materials & vendor supply', '', '', '', '', '', d.boq.supplySubtotal]);
  (d.boq.priceBasis || []).filter((x) => x.id !== 'supply').forEach((x) => rows.push([x.label, '', '', '', '', '', x.amount]));
  rows.push(['Direct cost', '', '', '', '', '', d.boq.direct]);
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

/* ------------------------------------------------------------ accounts UI */
const MERGED_KEY = 'tankforge.merged.v1';

function syncText(s) {
  const user = store.currentUser();
  if (!user) return s === 'offline' ? 'Offline — saved on this machine' : 'Not signed in';
  if (s === 'saving') return 'Saving…';
  if (s === 'saved') return 'Saved';
  if (s === 'offline') return 'Offline — saved on this machine';
  return `Signed in as ${user.email}`;
}

function renderSync(s) {
  const el = document.getElementById('syncState');
  const btn = document.getElementById('btnSignIn');
  if (btn) btn.textContent = store.currentUser() ? 'Sign out' : 'Sign in';
  if (!el) return;
  el.textContent = syncText(s);
  el.className = `sync-state${store.currentUser() ? ' on' : ''}${s === 'offline' ? ' off' : ''}`;
}

function showSignIn(open) {
  const p = document.getElementById('signInPanel');
  if (!p) return;
  p.hidden = !open;
  if (open) {
    const user = store.currentUser();
    const email = document.getElementById('signInEmail');
    if (email && user) email.value = user.email;
  }
}

function showMfa(open) {
  const p = document.getElementById('mfaPanel');
  if (!p) return;
  p.hidden = !open;
  if (open) {
    const code = document.getElementById('mfaCode');
    if (code) { code.value = ''; setTimeout(() => code.focus(), 40); }
  }
}

function showAccount(open) {
  const p = document.getElementById('accountPanel');
  if (!p) return;
  p.hidden = !open;
  if (open) renderAccountPanel();
}

// Account panel: the plan in one line, then the authenticator setting.
async function renderAccountPanel() {
  const info = document.getElementById('accountInfo');
  if (info) info.textContent = 'Loading…';
  let l = store.getLicence();
  if (!l) l = await store.loadLicence();
  if (info) {
    info.textContent = l && l.account
      ? `${l.account.name} · plan ${l.account.plan} · ${String(l.account.status).replace('_', ' ')}${l.reason ? ` — ${l.reason}` : ''}`
      : 'No account row was found for this user.';
  }
  state.totp = null;
  state.totpSetup = null;
  try {
    const list = await store.listTotp();
    state.totp = list[0] || null;
  } catch (e) { state.totp = null; }
  const off = document.getElementById('totpOff');
  const on = document.getElementById('totpOn');
  const setup = document.getElementById('totpSetup');
  if (off) off.hidden = !!state.totp;
  if (on) on.hidden = !state.totp;
  if (setup) setup.hidden = true;
}

function showTotpSetup(started) {
  state.totpSetup = started;
  const setup = document.getElementById('totpSetup');
  const qr = document.getElementById('totpQr');
  const secret = document.getElementById('totpSecret');
  if (secret) secret.textContent = started.secret || '';
  if (qr) {
    const code = String(started.qr || '');
    if (/^data:image/i.test(code)) qr.innerHTML = `<img alt="Authenticator QR code" src="${esc(code)}">`;
    else qr.innerHTML = code || '<span class="hint">Use the secret below.</span>';
  }
  if (setup) setup.hidden = false;
  const off = document.getElementById('totpOff');
  const on = document.getElementById('totpOn');
  if (off) off.hidden = true;
  if (on) on.hidden = true;
}

async function submitMfa() {
  const el = document.getElementById('mfaCode');
  const btn = document.getElementById('btnDoMfa');
  if (btn) btn.disabled = true;
  try {
    await store.verifyMfa(el ? el.value : '');
    showMfa(false);
    renderSync();
    await refreshProjects();
    await initLicence();
    askMerge();
    toast('Signed in');
  } catch (err) {
    toast(err.message || 'That code is not right.', 'warn');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function showMerge(open) {
  const p = document.getElementById('mergePanel');
  if (!p) return;
  p.hidden = !open;
  if (!open) return;
  const n = store.localCount();
  const t = document.getElementById('mergeText');
  if (t) t.textContent = `This machine has ${n} local project${n === 1 ? '' : 's'}. Keep both copies, or replace the cloud copy with this machine's version?`;
}

// Ask once per machine, and only when this machine already has local projects.
function askMerge() {
  if (!store.currentUser() || !store.canSync() || !store.localCount()) return;
  let asked = false;
  try { asked = localStorage.getItem(MERGED_KEY) === '1'; } catch (e) { /* ignore */ }
  if (!asked) showMerge(true);
}

async function chooseMerge(mode) {
  showMerge(false);
  try { localStorage.setItem(MERGED_KEY, '1'); } catch (e) { /* ignore */ }
  const n = await store.mergeLocal(mode);
  if (!n) { toast('Could not upload the local projects — check the connection', 'warn'); return; }
  toast(`${n} local project${n === 1 ? '' : 's'} uploaded`);
  await refreshProjects();
}

async function signOutNow() {
  await store.signOut();
  state.isAdmin = false;
  state.adminEdit = null;
  state.totp = null;
  state.totpSetup = null;
  if (state.tab === 'admin') state.tab = 'farm';
  showAccount(false);
  showMfa(false);
  renderSync();
  renderAccountLine();
  renderTabs();
  renderMain();
  await refreshProjects();
  toast('Signed out — projects stay on this machine');
}

function initAccounts() {
  renderSync();
  store.onStatus((p) => renderSync(p.state));
  refreshProjects();

  const btn = document.getElementById('btnSignIn');
  if (btn) btn.addEventListener('click', () => {
    if (store.currentUser()) { signOutNow(); return; }
    if (!store.enabled) { toast('Cloud sync is not set up — see SETUP.md', 'warn'); return; }
    showSignIn(true);
  });

  const close = document.querySelector('[data-close="signInPanel"]');
  if (close) close.addEventListener('click', () => showSignIn(false));

  // One path for both buttons: sign in, or make the account first. Errors come
  // back from the store in plain words, for example "Wrong email or password.".
  async function submitAuth(mode) {
    const email = (document.getElementById('signInEmail') || {}).value || '';
    const password = (document.getElementById('signInPassword') || {}).value || '';
    const signInBtn = document.getElementById('btnDoSignIn');
    const signUpBtn = document.getElementById('btnDoSignUp');
    if (!email.trim()) { toast('Enter your email', 'warn'); return; }
    if (!password) { toast('Enter your password', 'warn'); return; }
    if (signInBtn) signInBtn.disabled = true;
    if (signUpBtn) signUpBtn.disabled = true;
    try {
      const user = mode === 'signup'
        ? await store.signUp(email, password)
        : await store.signIn(email, password);
      const pass = document.getElementById('signInPassword');
      if (pass) pass.value = '';
      // A user with an authenticator app must type the code before the app is
      // usable. The password step alone is not a session here.
      if (user && user.mfa) {
        showSignIn(false);
        showMfa(true);
        return;
      }
      showSignIn(false);
      renderSync();
      await refreshProjects();
      await initLicence();
      askMerge();
      toast(mode === 'signup' ? 'Account created — signed in' : 'Signed in');
    } catch (err) {
      toast(err.message || 'Could not sign in. Try again.', 'warn');
    } finally {
      if (signInBtn) signInBtn.disabled = false;
      if (signUpBtn) signUpBtn.disabled = false;
    }
  }

  const signInBtn = document.getElementById('btnDoSignIn');
  if (signInBtn) signInBtn.addEventListener('click', () => submitAuth('signin'));
  const signUpBtn = document.getElementById('btnDoSignUp');
  if (signUpBtn) signUpBtn.addEventListener('click', () => submitAuth('signup'));
  const pw = document.getElementById('signInPassword');
  if (pw) pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitAuth('signin'); });

  const both = document.getElementById('btnMergeBoth');
  if (both) both.addEventListener('click', () => chooseMerge('both'));
  const replace = document.getElementById('btnMergeReplace');
  if (replace) replace.addEventListener('click', () => chooseMerge('replace-cloud'));

  /* -------- authenticator code at sign-in -------- */
  const mfaBtn = document.getElementById('btnDoMfa');
  if (mfaBtn) mfaBtn.addEventListener('click', submitMfa);
  const mfaCode = document.getElementById('mfaCode');
  if (mfaCode) mfaCode.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitMfa(); });
  const mfaCancel = document.getElementById('btnCancelMfa');
  if (mfaCancel) mfaCancel.addEventListener('click', async () => {
    showMfa(false);
    await store.signOut();
    renderSync();
    toast('Sign-in cancelled');
  });

  /* -------- account panel and 2FA -------- */
  const accountBtn = document.getElementById('btnAccount');
  if (accountBtn) accountBtn.addEventListener('click', () => showAccount(true));
  const accountClose = document.querySelector('[data-close="accountPanel"]');
  if (accountClose) accountClose.addEventListener('click', () => showAccount(false));

  const totpStart = document.getElementById('btnTotpStart');
  if (totpStart) totpStart.addEventListener('click', async () => {
    totpStart.disabled = true;
    try {
      const started = await store.startTotp();
      showTotpSetup(started);
    } catch (err) {
      toast(err.message || 'Could not start 2FA. Try again.', 'warn');
    } finally { totpStart.disabled = false; }
  });

  const totpConfirm = document.getElementById('btnTotpConfirm');
  if (totpConfirm) totpConfirm.addEventListener('click', async () => {
    if (!state.totpSetup) return;
    const code = (document.getElementById('totpCode') || {}).value || '';
    totpConfirm.disabled = true;
    try {
      await store.confirmTotp(state.totpSetup.id, code);
      toast('2FA is on — add the same secret to a second device');
      await renderAccountPanel();
      renderAccountLine();
    } catch (err) {
      toast(err.message || 'That code is not right.', 'warn');
    } finally { totpConfirm.disabled = false; }
  });

  const totpCancel = document.getElementById('btnTotpCancel');
  if (totpCancel) totpCancel.addEventListener('click', () => renderAccountPanel());

  const totpOff = document.getElementById('btnTotpOff');
  if (totpOff) totpOff.addEventListener('click', async () => {
    if (!state.totp) return;
    if (!confirm('Turn off 2FA? The password alone will sign in again.')) return;
    totpOff.disabled = true;
    try {
      await store.removeTotp(state.totp.id);
      toast('2FA is off');
      await renderAccountPanel();
    } catch (err) {
      toast(err.message || 'Could not turn off 2FA.', 'warn');
    } finally { totpOff.disabled = false; }
  });

  /* -------- admin tab -------- */
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-adm]');
    if (!t) return;
    const action = t.dataset.adm;
    if (action === 'new') {
      state.adminEdit = { id: '', plan: 'trial', status: 'active', seats: 1 };
      renderMain();
      return;
    }
    if (action === 'cancel') { state.adminEdit = null; renderMain(); return; }
    if (action === 'reload') { await refreshAdmin(); return; }
    if (action === 'edit') {
      const account = state.adminAccounts.find((x) => x.id === t.dataset.id);
      if (account) { state.adminEdit = { ...account }; renderMain(); }
      return;
    }
    if (action === 'save-account') {
      const row = readAccountForm(document);
      const id = t.dataset.id;
      t.disabled = true;
      try {
        if (id) await store.updateAccount(id, row);
        else await store.createAccount(row);
        state.adminEdit = null;
        toast('Account saved');
        await refreshAdmin();
        await initLicence();
      } catch (err) {
        toast(err.message || 'Could not save the account', 'warn');
        t.disabled = false;
      }
      return;
    }
    if (action === 'save-member') {
      const userId = t.dataset.user;
      const roleEl = document.querySelector(`[data-mrole="${userId}"]`);
      const acctEl = document.querySelector(`[data-macct="${userId}"]`);
      t.disabled = true;
      try {
        await store.updateMember(userId, {
          role: roleEl ? roleEl.value : 'client',
          account_id: acctEl ? acctEl.value : undefined,
        });
        toast('Member saved');
        await refreshAdmin();
      } catch (err) {
        toast(err.message || 'Could not save the member', 'warn');
        t.disabled = false;
      }
    }
  });
}

// PWA app-shell cache. It only caches static files; saves and cloud sync keep
// using localStorage and Supabase exactly as before.
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
  const go = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => { /* offline caching is optional */ });
  };
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}

function init() {
  // On a phone the input sidebar starts closed, so the summary is the first
  // thing on screen. The header menu button opens it.
  const phoneQuery = window.matchMedia('(max-width: 600px)');
  if (phoneQuery.matches) document.body.classList.add('side-hidden');
  phoneQuery.addEventListener('change', (ev) => {
    if (!ev.matches) document.body.classList.remove('side-hidden');
  });
  // Start from the main save, or from the backup when the main save is missing
  // or unreadable.
  const { farm, restored } = store.loadWorking();
  state.tanks = farm.tanks;
  state.activeId = farm.activeId;
  state.input = activeTank().input;
  state.tab = 'farm';
  state.farmOpen = new Set([state.activeId]);
  recompute();
  if (restored) toast('Farm restored from its backup copy');

  document.getElementById('tabs').addEventListener('click', (e) => {
    // A category button opens the first page of that category.
    const g = e.target.closest('[data-group]');
    if (g) {
      const group = TAB_GROUPS.find((x) => x.id === g.dataset.group);
      const first = group && group.tabs[0];
      if (first) {
        state.tab = first;
        renderTabs();
        renderMain();
      }
      return;
    }
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    state.tab = b.dataset.tab;
    renderTabs();
    if (state.tab === 'admin') {
      renderMain();
      refreshAdmin();
      return;
    }
    renderMain();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (!t || !t.closest || !(t.closest('#sidebarBody') || t.closest('#view'))) return;
    // The whole page, so Tab off the last field moves on to the footer or the
    // tab bar, not back into the panel.
    const items = [...document.querySelectorAll('input, select, textarea, button, a[href]')]
      .filter((el) => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length > 0);
    const i = items.indexOf(t);
    if (i < 0) return;
    const next = items[i + (e.shiftKey ? -1 : 1)];
    tabTarget = next ? (editKey(next) || { el: next }) : null;
    clearTimeout(tabTargetTimer);
    if (tabTarget) tabTargetTimer = setTimeout(() => { tabTarget = null; }, 500);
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
      thk[i] = Math.round((Number(t.value) || 0) * 100) / 100;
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
    // A resource cell: store the typed value with the tank and rebuild the
    // totals. The rate is kept in the rate-library currency, like the BOQ.
    if (t.dataset && t.dataset.res) {
      const [id, key] = String(t.dataset.res).split(':');
      let v = Number(t.value);
      if (!Number.isFinite(v) || v < 0) v = 0;
      if (key === 'rate') v = v / (state.design.boq.fx || 1);
      const ovr = { ...(state.input.resOvr || {}) };
      ovr[id] = { ...(ovr[id] || {}), [key]: v };
      state.input.resOvr = ovr;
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

  // Searchable city lists in the Transport plan: show a list of matching
  // cities under the search box, so typing gives a visible result. Pick a
  // match to set the city; the select below stays for browsing by region.
  function filterCities(input) {
    const name = input.dataset.filterCity;
    const select = document.querySelector(`select[data-field="${name}"]`);
    const list = document.querySelector(`[data-city-matches="${name}"]`);
    if (!select || !list) return;
    const query = input.value.trim();
    const needle = query.toLowerCase();
    if (!needle) { list.hidden = true; list.innerHTML = ''; return; }
    const matches = [...select.options].filter((o) => o.text.toLowerCase().includes(needle));
    const shown = matches.slice(0, 12);
    list.innerHTML = shown.length
      ? shown.map((o) => `<button type="button" class="city-match" data-city-pick="${esc(o.value)}" data-city-for="${esc(name)}">${esc(o.text)}</button>`).join('')
        + (matches.length > shown.length ? `<div class="city-more">${matches.length - shown.length} more matches — keep typing</div>` : '')
      : `<div class="city-more">No city or country matches “${esc(query)}”</div>`;
    list.hidden = false;
  }

  // Enter picks the first match; ArrowDown moves into the list.
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (!t.dataset || !t.dataset.filterCity) return;
    const list = document.querySelector(`[data-city-matches="${t.dataset.filterCity}"]`);
    const first = list && !list.hidden ? list.querySelector('[data-city-pick]') : null;
    if (e.key === 'Escape' && list) { list.hidden = true; return; }
    if (!first) return;
    if (e.key === 'Enter') { e.preventDefault(); first.click(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); first.focus(); }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.filterCity) {
      filterCities(t);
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
    const pick = e.target && e.target.closest && e.target.closest('[data-city-pick]');
    if (pick) {
      const select = document.querySelector(`select[data-field="${pick.dataset.cityFor}"]`);
      if (select) {
        select.value = pick.dataset.cityPick;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    const t = (e.target && e.target.closest && e.target.closest('[data-action]')) || e.target;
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
      } else if (a === 'clear-thickness-overrides') {
        state.input.courseOverride = false;
        state.input.courseCount = 0;
        state.input.courseWidths = [];
        state.input.courseThk = [];
        state.input.tBottomManual = false; state.input.tBottom = 0;
        state.input.tAnnManual = false; state.input.tAnn = 0;
        state.input.tRoofManual = false; state.input.tRoof = 0;
        recompute();
        toast('Plate thickness overrides cleared');
      } else if (a === 'auto-recommended') {
        state.input.autoSet = '';
        recompute();
        toast('Recommended automation set applied');
      } else if (a === 'apply-seals') {
        state.input.sealPrimary = 'auto';
        state.input.sealSecondary = 'auto';
        recompute();
        toast('Recommended rim seals applied');
      } else if (a === 'toggle-card') {
        const id = t.dataset.tank;
        if (state.farmOpen.has(id)) state.farmOpen.delete(id);
        else state.farmOpen.add(id);
        renderMain();
      } else if (a === 'clear-res') {
        state.input.resOvr = {};
        recompute();
        toast('Resource overrides cleared');
      } else if (a === 'csv-temp') {
        const rows = [['Code', 'Discipline', 'Item', 'Unit', 'Qty', 'Rate', 'Amount']];
        for (const x of state.design.resources.temporary) rows.push([x.id, x.discipline, x.desc, x.unit, x.qty, x.rate, x.amount]);
        download(`${state.design.inp.docNo}-temporary-materials.csv`, rows.map((row) => row.map((c) => {
          const s = String(c == null ? '' : c);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        }).join(',')).join('\r\n'), 'text/csv');
        toast('Temporary materials CSV downloaded');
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
      } else if (a === 'select-tank') {
        const tank = state.tanks.find((x) => x.id === t.dataset.tank);
        if (tank) {
          state.activeId = tank.id;
          state.input = tank.input;
          recompute();
          toast(`Selected ${tank.input.tankTag}`);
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
      } else if (a === 'print-hydrotest') {
        openPrint(hydrotestHTML(state.design));
      } else if (a === 'print-nozzle') {
        openPrint(nozzleScheduleHTML(state.design));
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

  document.getElementById('btnSave').addEventListener('click', async () => {
    const name = state.input.projectName || 'Untitled';
    try {
      await store.save({ id: store.currentProjectId(), name, doc: farmFile(state.tanks, state.activeId) });
    } catch (err) {
      toast(err.message || 'Could not save the project', 'warn');
      return;
    }
    await refreshProjects();
    if (store.currentUser() && !store.canSync()) {
      toast(`Saved on this machine only. ${licenceText()}`, 'warn');
      return;
    }
    toast(`Project saved (${state.tanks.length} tank${state.tanks.length === 1 ? '' : 's'})`);
  });

  document.getElementById('btnNew').addEventListener('click', () => {
    if (!confirm('Start a new tank farm? All tanks in this workspace are replaced.')) return;
    store.backupWorking(state.tanks, state.activeId);
    const t = createTank({ ...defaultInput(), tankTag: 'TK-001', docNo: 'TF-DES-001' });
    state.tanks = [t];
    state.activeId = t.id;
    state.input = t.input;
    state.tab = 'farm';
    store.setCurrentProjectId(null);
    recompute();
    toast('New tank farm started');
  });

  // One file holds the whole farm. Import reads the same file, so Export is
  // also the backup that survives a cleared browser or moves the farm to
  // another machine.
  document.getElementById('btnExport').addEventListener('click', () => {
    download(`${state.design.inp.docNo}-tank-farm.json`, JSON.stringify(farmFile(state.tanks, state.activeId), null, 2));
    toast('Tank farm JSON exported');
  });

  document.getElementById('btnImport').addEventListener('click', () => {
    const input = document.getElementById('fileImport');
    if (input) input.click();
  });

  document.getElementById('fileImport').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let text = '';
    try { text = await file.text(); }
    catch (err) { toast('Could not read the file', 'warn'); return; }
    let farm;
    try { farm = parseFarmFile(text); }
    catch (err) { toast(err.message || 'This file is not a tank farm', 'warn'); return; }
    if (!confirm(`Import ${farm.tanks.length} tank${farm.tanks.length === 1 ? '' : 's'}? This replaces the tanks in this workspace.`)) return;
    store.backupWorking(state.tanks, state.activeId);
    state.tanks = farm.tanks;
    state.activeId = farm.activeId;
    state.input = activeTank().input;
    state.tab = 'farm';
    store.setCurrentProjectId(null);
    recompute();
    // The imported farm becomes a saved project, so it appears in the list and
    // reaches the cloud when signed in.
    try {
      await store.save({ id: null, name: state.input.projectName || 'Imported farm', doc: farmFile(state.tanks, state.activeId) });
      await refreshProjects();
    } catch (err) { /* the working copy is already saved */ }
    toast(`Imported ${farm.tanks.length} tank${farm.tanks.length === 1 ? '' : 's'}`);
  });

  document.getElementById('btnPrint').addEventListener('click', () => openPrint(reportHTML(state.design)));
  document.getElementById('btnHydro').addEventListener('click', () => openPrint(hydrotestHTML(state.design)));
  const btnDxf = document.getElementById('btnDxf');
  if (btnDxf) {
    btnDxf.addEventListener('click', () => {
      try {
        const out = dxfExport(state.design);
        download(out.filename, out.text, 'application/dxf');
        toast(`DXF downloaded: ${out.filename}`);
      } catch (e) {
        toast(`DXF export failed: ${e.message || e}`, 'warn');
      }
    });
  }
  const btnExcel = document.getElementById('btnExcel');
  if (btnExcel) {
    btnExcel.addEventListener('click', () => {
      try {
        const designs = state.tanks.map((t) => state.designs.get(t.id)).filter(Boolean);
        const out = excelExport(designs);
        downloadBytes(out.filename, out.data, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        toast(designs.length > 1 ? `Excel workbook downloaded: ${out.filename} (${designs.length} tanks, one sheet per tank)` : `Excel workbook downloaded: ${out.filename}`);
      } catch (e) {
        toast(`Excel export failed: ${e.message || e}`, 'warn');
      }
    });
  }

  document.getElementById('projectSelect').addEventListener('change', async (e) => {
    const id = e.target.value;
    if (!id) return;
    const p = await store.load(id);
    if (!p || !p.doc) { toast('This project could not be opened', 'warn'); return; }
    const tanks = p.doc.tanks.map((t) => ({ id: t.id || newTankId(), input: serializeInput(normalizeInput(t.input)) }));
    if (!tanks.length) return;
    store.backupWorking(state.tanks, state.activeId);
    state.tanks = tanks;
    state.activeId = tanks.some((t) => t.id === p.doc.activeId) ? p.doc.activeId : tanks[0].id;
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

  initAccounts();
  initDownload();
  // Plan, status and the admin tab appear after the first licence read.
  initLicence();
  registerServiceWorker();
}

document.addEventListener('DOMContentLoaded', init);
