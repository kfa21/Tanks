// Checks for the tank farm state: add, copy, save and reload, edit isolation.
// Usage: bun scripts/farm-test.js
import { defaultInput } from '../src/engine/index.js';
import { CODE_EDITION, RATE_SET_DATE } from '../src/data/standards.js';
import {
  createTank, addTank, duplicateTank, editTank, saveFarm, loadFarm,
  sharedValues, SHARED_KEYS, FARM_KEY, STATE_KEY,
  farmFile, parseFarmFile, saveBackup, loadBackup, loadFarmWithBackup, BACKUP_KEY,
} from '../src/state/farm.js';

let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { passed++; console.log(`  OK   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const fakeStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    keys: () => [...m.keys()],
  };
};

// A farm with two different tanks under one project.
const project = {
  projectName: 'Khalifa Refinery Farm', client: 'BAAPCO', location: 'Hidd',
  country: 'BH', currency: 'USD', fx: 0.0118, taxPct: 0.15, rateFactor: 1.1, startDate: '2026-02-01',
  codeEdition: CODE_EDITION, rateDate: RATE_SET_DATE,
};

console.log('\n=== Add tank inherits the shared project values');
{
  const tanks = [createTank({ ...project, tankTag: 'TK-001', docNo: 'TF-DES-001', fluidId: 'crude', volume: 30000 })];
  const first = tanks[0];
  const t2 = addTank(tanks, first.id, { tankTag: 'TK-002', docNo: 'TF-DES-002' });
  check('two tanks in the farm', tanks.length === 2);
  check('new tank is not the first tank', t2.id !== first.id);
  for (const k of SHARED_KEYS) {
    check(`${k} copied`, t2.input[k] === first.input[k], `${String(t2.input[k])} vs ${String(first.input[k])}`);
  }
  check('new tank keeps its own tag', t2.input.tankTag === 'TK-002');
  check('new tank does not copy the product or size', t2.input.fluidId === defaultInput().fluidId && t2.input.volume === defaultInput().volume);
  check('third tank also inherits', (() => {
    const t3 = addTank(tanks, first.id, { tankTag: 'TK-003', docNo: 'TF-DES-003' });
    return SHARED_KEYS.every((k) => t3.input[k] === first.input[k]);
  })());
  // The site city comes with the country, so the transport plan of a new tank
  // must start from the farm site and not from the default city.
  editTank(tanks, first.id, 'country', 'UAE');
  const t4 = addTank(tanks, first.id, { tankTag: 'TK-004', docNo: 'TF-DES-004' });
  check('new tank takes the site city of the farm', t4.input.siteCity === 'dubai', t4.input.siteCity);
  check('new tank takes the country of the farm', t4.input.country === 'UAE');
}

console.log('\n=== Shared values of the farm are copied from the active tank');
{
  const tanks = [
    createTank({ ...project, tankTag: 'TK-001' }),
    createTank({ ...project, projectName: 'Elsewhere', currency: 'BHD', fx: 1, tankTag: 'TK-002' }),
  ];
  const t3 = addTank(tanks, tanks[1].id, { tankTag: 'TK-003' });
  check('inherits from the active tank, not tank 1', t3.input.projectName === 'Elsewhere' && t3.input.currency === 'BHD');
  check('rate factor and tax come along', t3.input.rateFactor === 1.1 && t3.input.taxPct === 0.15);
}

console.log('\n=== Copy tank works');
{
  const tanks = [createTank({ ...project, tankTag: 'TK-001', fluidId: 'crude', tankType: 'efr', volume: 30000, sealPrimary: 'foam-log' })];
  const src = tanks[0];
  const copy = duplicateTank(tanks, src.id, { tankTag: 'TK-002', docNo: 'TF-DES-001-A' });
  check('copy added', tanks.length === 2 && copy && copy.id !== src.id);
  check('tag and doc number set', copy.input.tankTag === 'TK-002' && copy.input.docNo === 'TF-DES-001-A');
  check('design inputs copied', copy.input.fluidId === 'crude' && copy.input.tankType === 'efr' && copy.input.volume === 30000);
  check('seal choice copied', copy.input.sealPrimary === 'foam-log');
  check('shared values copied', SHARED_KEYS.every((k) => copy.input[k] === src.input[k]));
  // A copy must not share objects with its source.
  copy.input.rates = { ...copy.input.rates, steel: 999 };
  copy.input.clientScope = { ...copy.input.clientScope, civil: true };
  check('rates are not shared with the source', src.input.rates.steel !== 999);
  check('client scope is not shared with the source', src.input.clientScope.civil !== true);
  check('missing tank returns null', duplicateTank(tanks, 'no-such-tank', {}) === null);
}

console.log('\n=== Save and reload keeps every tank');
{
  const storage = fakeStorage();
  const tanks = [
    createTank({ ...project, tankTag: 'TK-001', volume: 5000 }),
    createTank({ ...project, tankTag: 'TK-002', fluidId: 'water', tankType: 'fixed-dome', volume: 800 }),
    createTank({ ...project, tankTag: 'TK-003', fluidId: 'gasoline', tankType: 'ifr-alu', volume: 8000 }),
  ];
  tanks[2].input.rates = { steel: 123 };
  const activeId = tanks[1].id;
  check('save writes the farm', saveFarm(storage, tanks, activeId) && storage.getItem(FARM_KEY) !== null);
  const back = loadFarm(storage);
  check('tank count kept', back.tanks.length === 3);
  check('order kept', back.tanks.map((t) => t.input.tankTag).join(',') === 'TK-001,TK-002,TK-003');
  check('ids kept', back.tanks.map((t) => t.id).join(',') === tanks.map((t) => t.id).join(','));
  check('active tank kept', back.activeId === activeId);
  check('per-tank product kept', back.tanks[1].input.fluidId === 'water' && back.tanks[2].input.fluidId === 'gasoline');
  check('per-tank volume kept', back.tanks[2].input.volume === 8000);
  check('edited rates kept', back.tanks[2].input.rates.steel === 123);
  check('shared values kept', SHARED_KEYS.every((k) => back.tanks.every((t) => t.input[k] === project[k])));
  check('loaded tanks are separate objects', back.tanks[0].input !== back.tanks[1].input);
  // A tank added after the reload still inherits the project values.
  const t4 = addTank(back.tanks, back.activeId, { tankTag: 'TK-004' });
  check('add after reload inherits', SHARED_KEYS.every((k) => t4.input[k] === project[k]));
}

console.log('\n=== A tank edit does not change the other tanks');
{
  const tanks = [
    createTank({ ...project, tankTag: 'TK-001', volume: 5000 }),
    createTank({ ...project, tankTag: 'TK-002', volume: 800, fluidId: 'water', tankType: 'fixed-dome' }),
  ];
  const before = tanks[0].input.volume;
  editTank(tanks, tanks[1].id, 'volume', 12000);
  check('edited tank changed', tanks[1].input.volume === 12000);
  check('other tank volume unchanged', tanks[0].input.volume === before);
  editTank(tanks, tanks[1].id, 'tankTag', 'TK-099');
  check('tank tag is not shared', tanks[0].input.tankTag === 'TK-001');
  editTank(tanks, tanks[1].id, 'tankType', 'efr');
  check('tank type is not shared', tanks[0].input.tankType !== 'efr');
  editTank(tanks, tanks[1].id, 'sealPrimary', 'foam-log');
  check('seal choice is not shared', tanks[0].input.sealPrimary !== 'foam-log');
  check('edit of a missing tank is ignored', editTank(tanks, 'no-such-tank', 'volume', 1) === false);
}

console.log('\n=== A shared edit reaches every tank');
{
  const tanks = [
    createTank({ ...project, tankTag: 'TK-001' }),
    createTank({ ...project, tankTag: 'TK-002' }),
    createTank({ ...project, tankTag: 'TK-003' }),
  ];
  editTank(tanks, tanks[1].id, 'projectName', 'Sitra Terminal');
  check('project name on all tanks', tanks.every((t) => t.input.projectName === 'Sitra Terminal'));
  editTank(tanks, tanks[0].id, 'taxPctDisplay', 12);
  check('tax in percent on all tanks', tanks.every((t) => Math.abs(t.input.taxPct - 0.12) < 1e-9));
  editTank(tanks, tanks[2].id, 'rateFactor', 1.25);
  check('rate factor on all tanks', tanks.every((t) => t.input.rateFactor === 1.25));
  editTank(tanks, tanks[0].id, 'country', 'UAE');
  check('country on all tanks', tanks.every((t) => t.input.country === 'UAE'));
  check('currency follows the country', tanks.every((t) => t.input.currency === 'AED'));
  check('tax follows the country', tanks.every((t) => t.input.taxPct === 0.05));
  check('city follows the country', tanks.every((t) => t.input.siteCity === 'dubai'));
}

console.log('\n=== Old saved data still loads');
{
  const storage = fakeStorage();
  storage.setItem(STATE_KEY, JSON.stringify({ projectName: 'Old Single Tank', volume: 2000, tankTag: 'TK-007' }));
  const back = loadFarm(storage);
  check('old single design becomes one tank', back.tanks.length === 1 && back.activeId === back.tanks[0].id);
  check('old values kept', back.tanks[0].input.projectName === 'Old Single Tank' && back.tanks[0].input.volume === 2000);
  const empty = loadFarm(fakeStorage());
  check('empty storage starts one tank', empty.tanks.length === 1 && empty.tanks[0].input.tankTag === 'TK-001');
  const corrupt = fakeStorage();
  corrupt.setItem(FARM_KEY, '{not json');
  check('corrupt farm falls back to one tank', loadFarm(corrupt).tanks.length === 1);
  const badActive = fakeStorage();
  const two = [createTank({ tankTag: 'TK-001' }), createTank({ tankTag: 'TK-002' })];
  saveFarm(badActive, two, 'gone');
  const fixed = loadFarm(badActive);
  check('missing active tank falls back to the first', fixed.activeId === two[0].id);
}

console.log('\n=== Farm file: export, import and backup');
{
  const tanks = [
    createTank({ ...project, tankTag: 'TK-001', volume: 5000 }),
    createTank({ ...project, tankTag: 'TK-002', fluidId: 'water', tankType: 'fixed-dome', volume: 800 }),
  ];
  const activeId = tanks[1].id;
  const doc = farmFile(tanks, activeId);
  check('file names the app', doc.app === 'TankForge');
  check('file holds every tank', doc.tanks.length === 2);
  check('file keeps the active tank', doc.activeId === activeId);

  const back = parseFarmFile(JSON.stringify(doc));
  check('import reads every tank', back.tanks.length === 2);
  check('import keeps the tags', back.tanks.map((t) => t.input.tankTag).join(',') === 'TK-001,TK-002');
  check('import keeps each product', back.tanks[1].input.fluidId === 'water');
  check('import keeps the active tank', back.activeId === activeId);

  let badJson = '';
  try { parseFarmFile('{not json'); } catch (e) { badJson = e.message; }
  check('broken JSON is refused', badJson.length > 0);
  let noTanks = '';
  try { parseFarmFile(JSON.stringify({ input: { tankTag: 'TK-009' } })); } catch (e) { noTanks = e.message; }
  check('a file without tanks is refused', noTanks.length > 0);

  const storage = fakeStorage();
  check('backup is written', saveBackup(storage, tanks, activeId) && storage.getItem(BACKUP_KEY) !== null);
  const bk = loadBackup(storage);
  check('backup reads back', bk && bk.tanks.length === 2 && bk.activeId === activeId);
  check('backup keeps the products', bk && bk.tanks[1].input.fluidId === 'water');
  check('no backup returns null', loadBackup(fakeStorage()) === null);
  const corrupt = fakeStorage();
  corrupt.setItem(BACKUP_KEY, '{not json');
  check('a corrupt backup returns null', loadBackup(corrupt) === null);
}

console.log('\n=== A missing or corrupt save falls back to the backup');
{
  const tanks = [
    createTank({ ...project, tankTag: 'TK-001' }),
    createTank({ ...project, tankTag: 'TK-002' }),
  ];
  const ok = fakeStorage();
  saveFarm(ok, tanks, tanks[1].id);
  saveBackup(ok, tanks, tanks[1].id);
  const good = loadFarmWithBackup(ok);
  check('a good main save is used', !good.restored && good.farm.tanks.length === 2);

  const missing = fakeStorage();
  saveBackup(missing, tanks, tanks[0].id);
  const fromMissing = loadFarmWithBackup(missing);
  check('a missing save restores the backup', fromMissing.restored && fromMissing.farm.tanks.length === 2);
  check('the restored farm keeps its tags', fromMissing.farm.tanks.map((t) => t.input.tankTag).join(',') === 'TK-001,TK-002');

  const broken = fakeStorage();
  broken.setItem(FARM_KEY, '{not json');
  saveBackup(broken, tanks, tanks[0].id);
  const fromBroken = loadFarmWithBackup(broken);
  check('a corrupt save restores the backup', fromBroken.restored && fromBroken.farm.tanks.length === 2);

  const empty = loadFarmWithBackup(fakeStorage());
  check('an empty store starts one tank', !empty.restored && empty.farm.tanks.length === 1);
}

console.log('\n=== Shared value list');
{
  const t = createTank(project);
  const s = sharedValues(t.input);
  check('one key per shared value', Object.keys(s).length === SHARED_KEYS.length);
  check('holds the project values', s.projectName === project.projectName && s.currency === project.currency);
}

console.log(failed ? `\n${failed} FAILED, ${passed} passed` : `\nALL FARM CHECKS PASSED (${passed})`);
process.exit(failed ? 1 : 0);
