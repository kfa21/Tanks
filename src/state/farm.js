// Farm state: many tanks in one project. Pure input and storage work only, so
// scripts/farm-test.js can run it without a browser.
import { defaultInput, normalizeInput, serializeInput } from '../engine/index.js';
import { findFluid } from '../data/fluids.js';
import { CURRENCIES, COUNTRIES, findTankType } from '../data/standards.js';

export const FARM_KEY = 'tankforge.farm.v2';
export const STATE_KEY = 'tankforge.current.v1';

// Project-wide values: one edit changes every tank, so a farm has one site,
// one currency and one tax rate.
export const SHARED_KEYS = ['projectName', 'client', 'location', 'country', 'currency', 'fx', 'taxPct', 'rateFactor', 'startDate'];

let tankSeq = 0;
export function newTankId() {
  return `tk-${Date.now().toString(36)}-${(tankSeq += 1).toString(36)}`;
}

export function createTank(input, id = newTankId()) {
  return { id, input: serializeInput(normalizeInput(input || {})) };
}

export function activeOf(tanks, activeId) {
  return tanks.find((t) => t.id === activeId) || tanks[0];
}

export function sharedValues(input) {
  const out = {};
  for (const k of SHARED_KEYS) out[k] = input[k];
  return out;
}

// A new tank starts on the same project, client, site, currency and tax as the
// farm, so every tank shows the same shared values.
export function addTank(tanks, activeId, tags = {}) {
  const src = activeOf(tanks, activeId);
  // The site city comes with the country, so a new tank starts on the same
  // city as the tank it grows from. Without this the transport plan of the new
  // tank would start from the default city, not from the farm site.
  const base = {
    ...defaultInput(),
    ...(src ? sharedValues(src.input) : {}),
    ...(src ? { siteCity: src.input.siteCity } : {}),
    ...tags,
  };
  const tank = createTank(base);
  tanks.push(tank);
  return tank;
}

export function duplicateTank(tanks, id, tags = {}) {
  const src = tanks.find((t) => t.id === id);
  if (!src) return null;
  const tank = createTank({ ...serializeInput(src.input), ...tags });
  tanks.push(tank);
  return tank;
}

// One field edit on one tank. Shared fields go to every tank; the other fields
// stay on the tank that was edited.
export function editTank(tanks, id, name, value) {
  const tank = tanks.find((t) => t.id === id);
  if (!tank) return false;
  applyValue(tank.input, name, value);
  const shared = name === 'taxPctDisplay' ? 'taxPct' : name;
  if (SHARED_KEYS.includes(shared)) {
    for (const t of tanks) t.input[shared] = tank.input[shared];
    if (shared === 'country') {
      for (const t of tanks) {
        t.input.currency = tank.input.currency;
        t.input.fx = tank.input.fx;
        t.input.taxPct = tank.input.taxPct;
        t.input.siteCity = tank.input.siteCity;
      }
    }
  }
  return true;
}

function applyValue(inp, name, v) {
  if (name === 'taxPctDisplay') {
    inp.taxPct = Math.max(0, Math.min(0.5, Number(v) / 100));
  } else if (name === 'fluidId') {
    const f = findFluid(v);
    inp.fluidId = f.id;
    inp.tankType = f.tankTypes[0];
    inp.gManual = false;
    inp.caManual = false;
    inp.freeboardManual = false;
    if (!inp.ratioManual) inp.ratio = findTankType(f.tankTypes[0]).ratio;
  } else if (name === 'tankType') {
    inp.tankType = v;
    inp.freeboardManual = false;
    if (!inp.ratioManual) inp.ratio = findTankType(v).ratio;
  } else if (name === 'currency') {
    inp.currency = v;
    const c = CURRENCIES.find((x) => x.id === v);
    if (c) inp.fx = c.fx;
  } else if (name === 'country') {
    inp.country = v;
    const c = COUNTRIES.find((x) => x.id === v);
    if (c) {
      const cur = CURRENCIES.find((x) => x.id === c.currency);
      if (cur) { inp.currency = cur.id; inp.fx = cur.fx; }
      inp.taxPct = c.vat;
      // Keep the transport plan on the same country as the site.
      const siteCity = { BH: 'manama', KSA: 'riyadh', UAE: 'dubai', OM: 'muscat', QA: 'doha' }[c.id];
      if (siteCity) inp.siteCity = siteCity;
    }
  } else {
    inp[name] = v;
  }
}

export function saveFarm(storage, tanks, activeId) {
  try {
    storage.setItem(FARM_KEY, JSON.stringify({
      version: 2,
      activeId,
      tanks: tanks.map((t) => ({ id: t.id, input: serializeInput(t.input) })),
    }));
    return true;
  } catch (e) { return false; }
}

export function loadFarm(storage) {
  try {
    const raw = storage.getItem(FARM_KEY);
    if (raw) {
      const f = JSON.parse(raw) || {};
      const tanks = (f.tanks || []).filter((t) => t && t.input)
        .map((t) => ({ id: t.id || newTankId(), input: serializeInput(normalizeInput(t.input)) }));
      if (tanks.length) return { tanks, activeId: tanks.some((t) => t.id === f.activeId) ? f.activeId : tanks[0].id };
    }
  } catch (e) { /* ignore corrupt farm */ }
  // A design saved before the farm page existed becomes the first tank.
  try {
    const raw = storage.getItem(STATE_KEY);
    if (raw) {
      const one = createTank({ ...defaultInput(), ...JSON.parse(raw) });
      return { tanks: [one], activeId: one.id };
    }
  } catch (e) { /* ignore corrupt single tank */ }
  const one = createTank(defaultInput());
  return { tanks: [one], activeId: one.id };
}
