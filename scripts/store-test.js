// Checks for the project store: local-only behaviour with no config, the
// Supabase path against a fake backend, last-write-wins, the first-run merge,
// offline saves and old saved-project records.
// Usage: bun scripts/store-test.js
import { createStore, PROJ_KEY } from '../src/state/store.js';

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

const CONFIG = { supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'anon-key' };
const EMPTY = { supabaseUrl: '', supabaseAnonKey: '' };
const at = (iso) => () => new Date(iso);

const doc = (tag, extra = {}) => ({
  app: 'TankForge', version: 2, savedAt: '2026-01-01T00:00:00.000Z',
  activeId: 't1', tanks: [{ id: 't1', input: { tankTag: tag, ...extra } }],
});

// Stands in for Supabase auth + REST with row level security. A token carries
// its owner, and a row can only be read or written by that owner.
function fakeBackend({ failSave = false } = {}) {
  const rows = new Map();
  const calls = [];
  const ownerOf = (token) => String(token || '').replace(/^tok:/, '');
  const denied = () => {
    const e = new Error('Only an admin can change this');
    e.status = 403;
    return e;
  };
  const accountRow = (id) => ({
    id, name: `Account ${id}`, plan: 'trial', status: 'active', seats: 1,
    trial_ends_at: null, paid_until: null, notes: null,
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
  });
  return {
    rows,
    calls,
    users: {
      'a@example.com': { id: 'user-1', password: 'secret-a' },
      'b@example.com': { id: 'user-2', password: 'secret-b' },
    },
    accountsMap: new Map([
      ['acc-1', { ...accountRow('acc-1'), name: 'Alpha' }],
      ['acc-2', { ...accountRow('acc-2'), name: 'Beta' }],
    ]),
    membersMap: new Map([
      ['user-1', { user_id: 'user-1', account_id: 'acc-1', role: 'client', email: 'a@example.com' }],
      ['user-2', { user_id: 'user-2', account_id: 'acc-2', role: 'client', email: 'b@example.com' }],
    ]),
    factors: new Map(),
    aal2: new Set(),
    roleOf: function (uid) {
      const m = this.membersMap.get(uid);
      return m ? m.role : '';
    },
    async signUp(email, password) {
      calls.push(['signup', email]);
      if (this.users[email]) throw new Error('User already registered');
      if (String(password).length < 6) throw new Error('Password should be at least 6 characters');
      const id = `user-${Object.keys(this.users).length + 1}`;
      this.users[email] = { id, password };
      // Same as the database trigger: a new account row and a client member row.
      this.accountsMap.set(`acc-${id}`, { ...accountRow(`acc-${id}`), name: email });
      this.membersMap.set(id, { user_id: id, account_id: `acc-${id}`, role: 'client', email });
      return {
        access_token: `tok:${id}`, refresh_token: 'refresh-1', expires_in: 3600,
        user: { id, email },
      };
    },
    async signIn(email, password) {
      calls.push(['signin', email]);
      const u = this.users[email];
      if (!u || u.password !== password) throw new Error('Invalid login credentials');
      return {
        accessToken: `tok:${u.id}`, refreshToken: 'refresh-1', expiresAt: Date.now() + 3600e3,
        aal: this.aal2.has(u.id) ? 'aal2' : 'aal1',
        user: {
          id: u.id, email,
          factors: (this.factors.get(u.id) || []).map((f) => ({ id: f.id, type: f.factor_type, status: f.status })),
        },
      };
    },
    async refresh() { throw new Error('expired'); },
    async list(token) {
      const o = ownerOf(token);
      return [...rows.values()].filter((r) => r.owner === o).map((r) => ({ ...r }));
    },
    async get(token, id) {
      const r = rows.get(id);
      return r && r.owner === ownerOf(token) ? { ...r } : null;
    },
    async save(token, p) {
      if (failSave) throw new Error('Failed to fetch');
      if (p.owner !== ownerOf(token)) throw new Error('new row violates row-level security policy for table "projects"');
      rows.set(p.id, {
        id: p.id, owner: p.owner, name: p.name, doc: p.doc,
        updated_at: p.updatedAt, revision: p.revision,
      });
    },
    async remove(token, id) {
      const r = rows.get(id);
      if (r && r.owner === ownerOf(token)) rows.delete(id);
      else if (r) throw new Error('no rows deleted');
    },

    // accounts and members with the same rules as the SQL policies
    async member(token, uid) {
      const me = ownerOf(token);
      const row = this.membersMap.get(uid);
      if (!row) return null;
      if (uid !== me && this.roleOf(me) !== 'admin') return null;
      return { ...row };
    },
    async account(token, id) {
      const me = ownerOf(token);
      const row = this.accountsMap.get(id);
      if (!row) return null;
      if (this.roleOf(me) === 'admin') return { ...row };
      const own = this.membersMap.get(me);
      return own && own.account_id === id ? { ...row } : null;
    },
    async accounts(token) {
      const me = ownerOf(token);
      if (this.roleOf(me) === 'admin') return [...this.accountsMap.values()].map((a) => ({ ...a }));
      const own = this.membersMap.get(me);
      return own && this.accountsMap.has(own.account_id) ? [{ ...this.accountsMap.get(own.account_id) }] : [];
    },
    async members(token) {
      const me = ownerOf(token);
      if (this.roleOf(me) === 'admin') return [...this.membersMap.values()].map((m) => ({ ...m }));
      const own = this.membersMap.get(me);
      return own ? [{ ...own }] : [];
    },
    async createAccount(token, row) {
      if (this.roleOf(ownerOf(token)) !== 'admin') throw denied();
      if (!this.aal2.has(ownerOf(token))) throw denied();
      const id = `acc-new-${this.accountsMap.size + 1}`;
      const rec = { ...accountRow(id), ...row };
      this.accountsMap.set(id, rec);
      return { ...rec };
    },
    async updateAccount(token, id, patch) {
      if (this.roleOf(ownerOf(token)) !== 'admin') throw denied();
      if (!this.aal2.has(ownerOf(token))) throw denied();
      const rec = { ...this.accountsMap.get(id), ...patch };
      this.accountsMap.set(id, rec);
      return { ...rec };
    },
    async updateMember(token, uid, patch) {
      if (this.roleOf(ownerOf(token)) !== 'admin') throw denied();
      if (!this.aal2.has(ownerOf(token))) throw denied();
      const rec = { ...this.membersMap.get(uid), ...patch };
      this.membersMap.set(uid, rec);
      return { ...rec };
    },

    async authUser(token) {
      const uid = ownerOf(token);
      return { id: uid, factors: (this.factors.get(uid) || []).map((f) => ({ ...f })) };
    },
    async enrollTotp(token, name) {
      const uid = ownerOf(token);
      const list = this.factors.get(uid) || [];
      const factor = { id: `f-${uid}-${list.length + 1}`, factor_type: 'totp', friendly_name: name, status: 'unverified' };
      list.push(factor);
      this.factors.set(uid, list);
      return { id: factor.id, totp: { secret: 'TESTSECRET', qr_code: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' } };
    },
    async challengeTotp() { return { id: 'challenge-1' }; },
    async verifyTotp(token, factorId, challengeId, code) {
      if (String(code) !== '123456') throw new Error('Invalid TOTP code entered');
      const uid = ownerOf(token);
      for (const f of this.factors.get(uid) || []) if (f.id === factorId) f.status = 'verified';
      this.aal2.add(uid);
      const email = Object.keys(this.users).find((k) => this.users[k].id === uid) || '';
      return {
        access_token: `tok:${uid}`, refresh_token: 'refresh-2', expires_in: 3600,
        user: { id: uid, email, factors: (this.factors.get(uid) || []).filter((f) => f.status === 'verified') },
      };
    },
    async unenrollTotp(token, factorId) {
      const uid = ownerOf(token);
      this.factors.set(uid, (this.factors.get(uid) || []).filter((f) => f.id !== factorId));
      this.aal2.delete(uid);
      return null;
    },
  };
}

console.log('\n=== No config: the app behaves as today, with no backend call');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const s = createStore({ storage, config: EMPTY, backend: fb });
  check('store is not enabled', s.enabled === false);
  check('nobody is signed in', s.currentUser() === null);
  let status = 'none';
  s.onStatus((p) => { status = p.state; });
  check('starts signed out', status === 'signed-out', status);
  const rec = await s.save({ id: null, name: 'Local farm', doc: doc('TK-001') });
  check('save returns a record with an id', !!rec.id);
  check('save writes the project locally', s.localCount() === 1);
  check('local record keeps the farm document', rec.doc.tanks.length === 1);
  check('no backend call was made', fb.calls.length === 0, JSON.stringify(fb.calls));
  check('status is not "saving"', status !== 'saving', status);
  const list = await s.list();
  check('list shows the local project', list.length === 1 && list[0].name === 'Local farm');
  check('list reports one tank', list[0].tanks === 1);
  const loaded = await s.load(rec.id);
  check('load returns the same project', loaded && loaded.id === rec.id);
  check('the saved id is remembered', s.currentProjectId() === rec.id);
  await s.remove(rec.id);
  check('remove deletes the local row', s.localCount() === 0 && s.currentProjectId() === null);
  check('sign-in is refused without config', await s.signIn('a@example.com', 'secret-a').then(() => false, () => true));
}

console.log('\n=== The working copy is still local storage');
{
  const storage = fakeStorage();
  const s = createStore({ storage, config: EMPTY });
  const tanks = [{ id: 'tk-1', input: {} }];
  check('saveWorking writes the farm', s.saveWorking(tanks, 'tk-1') === true);
  const { farm } = s.loadWorking();
  check('loadWorking reads it back', farm.tanks.length === 1 && farm.activeId === 'tk-1');
  s.backupWorking(tanks, 'tk-1');
  check('backupWorking writes the backup', storage.getItem('tankforge.farm.backup.v2') !== null);
}

console.log('\n=== Old saved-project records still load');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  storage.setItem(PROJ_KEY, JSON.stringify([{
    id: 'old-1', name: 'Old farm', savedAt: '2025-06-01T00:00:00.000Z',
    activeId: 't1', tanks: [{ id: 't1', input: { tankTag: 'TK-900' } }],
  }]));
  const s = createStore({ storage, config: EMPTY, backend: fb });
  const list = await s.list();
  check('legacy record is listed', list.length === 1 && list[0].id === 'old-1');
  check('legacy record keeps its name', list[0].name === 'Old farm');
  check('legacy record keeps its tank count', list[0].tanks === 1);
  const p = await s.load('old-1');
  check('legacy record loads into the farm shape', p && p.doc.tanks[0].input.tankTag === 'TK-900');
  check('legacy record gets a revision', p.revision === 1);
}

console.log('\n=== Sign up and sign in with email and password');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const s = createStore({ storage, config: CONFIG, backend: fb });
  const created = await s.signUp('new@example.com', 'secret-new');
  check('sign up makes the account and signs it in', created.email === 'new@example.com');
  check('sign up stores the session', !!storage.getItem('tankforge.session.v1'));
  check('sign up is a real call to the backend', fb.calls.some(([k, e]) => k === 'signup' && e === 'new@example.com'));
  const dup = await s.signUp('new@example.com', 'secret-new').then(() => '', (e) => e.message);
  check('a duplicate email is refused in plain words', dup === 'That email is already registered. Sign in instead.', dup);
  const short = await s.signUp('other@example.com', '123').then(() => '', (e) => e.message);
  check('a short password is refused in plain words', short === 'The password must be at least 6 characters.', short);
  await s.signOut();
  const bad = await s.signIn('new@example.com', 'wrong-pass').then(() => '', (e) => e.message);
  check('a wrong password is refused in plain words', bad === 'Wrong email or password.', bad);
  const again = await s.signIn('new@example.com', 'secret-new');
  check('the same email and password sign in', again.id === created.id);
  check('the name is remembered', s.currentUser().email === 'new@example.com');
}

console.log('\n=== Offline and unreachable server give different messages');
{
  const storage = fakeStorage();
  const down = {
    async signIn() { const e = new Error('Failed to fetch'); e.network = true; throw e; },
  };
  const sDown = createStore({ storage, config: CONFIG, backend: down });
  const serverDown = await sDown.signIn('a@example.com', 'secret-a').then(() => '', (e) => e.message);
  check('unreachable server names the cloud server', /Cannot reach the cloud server \(example\.supabase\.co\)/.test(serverDown), serverDown);
  check('unreachable server says the internet works', /internet works/.test(serverDown), serverDown);
  const hadNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
  try {
    const offline = await sDown.signIn('a@example.com', 'secret-a').then(() => '', (e) => e.message);
    check('offline shows the no connection message', /No connection\. Check your internet/.test(offline), offline);
    check('offline message does not blame the server', !/cloud server/.test(offline), offline);
  } finally {
    if (hadNav) Object.defineProperty(globalThis, 'navigator', hadNav);
    else delete globalThis.navigator;
  }
}

console.log('\n=== Sign in, save, list, load and delete through the backend');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const s = createStore({ storage, config: CONFIG, backend: fb, now: at('2026-02-01T10:00:00.000Z') });
  check('store is enabled', s.enabled === true);
  const user = await s.signIn('a@example.com', 'secret-a');
  check('email and password sign the user in', user.email === 'a@example.com');
  check('sign in is a password call', fb.calls.some(([k, e]) => k === 'signin' && e === 'a@example.com'));
  check('currentUser is set', s.currentUser() && s.currentUser().id === 'user-1');
  let status = '';
  s.onStatus((p) => { status = p.state; });
  check('status shows signed in', status === 'signed-in', status);
  const rec = await s.save({ id: null, name: 'Cloud farm', doc: doc('TK-001') });
  check('save writes the local copy', s.localCount() === 1);
  check('save writes the cloud row', fb.rows.size === 1);
  const row = fb.rows.get(rec.id);
  check('cloud row repeats the same document', row.doc.tanks.length === 1);
  check('cloud row belongs to the user', row.owner === 'user-1');
  check('status ends on saved', status === 'saved', status);
  const list = await s.list();
  check('list merges local and cloud', list.length === 1 && list[0].revision === 1);
  const again = await s.save({ id: rec.id, name: 'Cloud farm 2', doc: doc('TK-002') });
  check('a second save updates the same row', fb.rows.size === 1);
  check('revision increases', again.revision === 2 && fb.rows.get(rec.id).revision === 2);
  check('rename does not create a new row', again.id === rec.id);
  const loaded = await s.load(rec.id);
  check('load returns the row', loaded.name === 'Cloud farm 2' && loaded.doc.tanks[0].input.tankTag === 'TK-002');
  await s.remove(rec.id);
  check('delete removes the local row', s.localCount() === 0);
  check('delete removes the cloud row', fb.rows.size === 0);
  await s.signOut();
  check('sign out clears the user', s.currentUser() === null);
  check('session is cleared', storage.getItem('tankforge.session.v1') === null);
}

console.log('\n=== Last write wins on updatedAt');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const s = createStore({ storage, config: CONFIG, backend: fb, now: at('2026-03-01T00:00:00.000Z') });
  await s.signIn('a@example.com', 'secret-a');
  const rec = await s.save({ id: null, name: 'Mine', doc: doc('TK-LOCAL') });
  fb.rows.set(rec.id, {
    id: rec.id, owner: 'user-1', name: 'Theirs', doc: doc('TK-CLOUD'),
    updated_at: '2026-03-02T00:00:00.000Z', revision: 5,
  });
  const newer = await s.load(rec.id);
  check('the newer cloud copy is used', newer.name === 'Theirs', newer.name);
  check('the newer cloud copy is written to local storage', s.localProjects()[0].name === 'Theirs');
  fb.rows.set(rec.id, {
    id: rec.id, owner: 'user-1', name: 'Old cloud', doc: doc('TK-OLD'),
    updated_at: '2026-02-01T00:00:00.000Z', revision: 1,
  });
  const mine = await s.load(rec.id);
  check('the newer local copy is kept', mine.name === 'Theirs', mine.name);
  check('the older cloud copy does not overwrite local', fb.rows.get(rec.id).name === 'Old cloud' && s.localProjects()[0].name === 'Theirs');
}

console.log('\n=== One customer cannot read or write another customer\'s row');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const a = createStore({ storage, config: CONFIG, backend: fb });
  await a.signIn('a@example.com', 'secret-a');
  const rec = await a.save({ id: null, name: 'Private', doc: doc('TK-001') });
  let refused = false;
  try { await fb.save('tok:user-2', { ...rec, owner: 'user-1', updatedAt: new Date().toISOString() }); }
  catch (e) { refused = /row-level security/.test(e.message); }
  check('backend refuses a row written under another owner', refused);
  check('another owner sees no rows', (await fb.list('tok:user-2')).length === 0);
  check('another owner cannot open the row', (await fb.get('tok:user-2', rec.id)) === null);
  check('the owner still sees the row', (await fb.list('tok:user-1')).length === 1);
}

console.log('\n=== Offline save keeps the local copy');
{
  const storage = fakeStorage();
  const fb = fakeBackend({ failSave: true });
  const s = createStore({ storage, config: CONFIG, backend: fb });
  await s.signIn('a@example.com', 'secret-a');
  let status = '';
  s.onStatus((p) => { status = p.state; });
  const rec = await s.save({ id: null, name: 'Offline farm', doc: doc('TK-001') });
  check('the local copy is written', s.localCount() === 1 && rec.id);
  check('the cloud row is not written', fb.rows.size === 0);
  check('status reports offline', status === 'offline', status);
  const list = await s.list();
  check('the local project is still listed', list.length === 1 && list[0].name === 'Offline farm');
}

console.log('\n=== First sign-in merge: keep both');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const s = createStore({ storage, config: CONFIG, backend: fb, now: at('2026-04-01T00:00:00.000Z') });
  // A local project that already exists in the cloud under the same id.
  const local = await s.save({ id: null, name: 'Local version', doc: doc('TK-LOCAL') });
  const id = local.id;
  storage.removeItem('tankforge.session.v1');
  fb.rows.set(id, {
    id, owner: 'user-1', name: 'Cloud version', doc: doc('TK-CLOUD'),
    updated_at: '2026-04-02T00:00:00.000Z', revision: 4,
  });
  await s.signIn('a@example.com', 'secret-a');
  const n = await s.mergeLocal('both');
  check('one local project uploaded', n === 1);
  check('the cloud row is kept', fb.rows.get(id).name === 'Cloud version');
  check('the local copy is added under a new id', fb.rows.size === 2);
  const added = [...fb.rows.values()].find((r) => r.id !== id);
  check('the added row is the local document', added && added.doc.tanks[0].input.tankTag === 'TK-LOCAL');
  check('the added row belongs to the user', added && added.owner === 'user-1');
  check('local storage follows the new id', s.localProjects().some((p) => p.id !== id));
}

console.log('\n=== First sign-in merge: replace the cloud copy');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const s = createStore({ storage, config: CONFIG, backend: fb, now: at('2026-04-01T00:00:00.000Z') });
  const local = await s.save({ id: null, name: 'Local version', doc: doc('TK-LOCAL') });
  const id = local.id;
  storage.removeItem('tankforge.session.v1');
  fb.rows.set(id, {
    id, owner: 'user-1', name: 'Cloud version', doc: doc('TK-CLOUD'),
    updated_at: '2026-04-02T00:00:00.000Z', revision: 4,
  });
  fb.rows.set('other', {
    id: 'other', owner: 'user-1', name: 'Cloud only', doc: doc('TK-OTHER'),
    updated_at: '2026-04-02T00:00:00.000Z', revision: 1,
  });
  await s.signIn('a@example.com', 'secret-a');
  const n = await s.mergeLocal('replace-cloud');
  check('one local project uploaded', n === 1);
  check('the cloud row is replaced by the local copy', fb.rows.get(id).name === 'Local version');
  check('the replaced row holds the local document', fb.rows.get(id).doc.tanks[0].input.tankTag === 'TK-LOCAL');
  check('cloud-only projects stay', fb.rows.has('other'));
  check('no extra row is created', fb.rows.size === 2);
}

console.log('\n=== A new sign-up gets an account and a client member row');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const s = createStore({ storage, config: CONFIG, backend: fb });
  const user = await s.signUp('fresh@example.com', 'secret-fresh');
  const member = await fb.member(`tok:${user.id}`, user.id);
  check('the member row exists', !!member, JSON.stringify(member));
  check('the member is a client', member && member.role === 'client', member && member.role);
  check('the member has an account', member && !!member.account_id);
  check('the account row exists', member && fb.accountsMap.has(member.account_id));
  const licence = await s.loadLicence();
  check('the licence reads the new account', licence && licence.account && licence.account.id === member.account_id);
  check('an active trial may save', licence.canSave === true);
}

console.log('\n=== A client reads only their own account and cannot change it');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const s = createStore({ storage, config: CONFIG, backend: fb });
  await s.signIn('a@example.com', 'secret-a');
  const licence = await s.loadLicence();
  check('the client reads their own account', licence.account && licence.account.id === 'acc-1');
  check('the client is not an admin', licence.role === 'client');
  check('the client cannot read another account row', (await fb.account('tok:user-1', 'acc-2')) === null);
  check('the client account list has one row', (await fb.accounts('tok:user-1')).length === 1);
  const refused = await s.updateAccount('acc-1', { plan: 'pro' }).then(() => '', (e) => e.message);
  check('a client plan change is refused in plain words', /Only an admin/.test(refused), refused);
  check('the plan is unchanged', fb.accountsMap.get('acc-1').plan === 'trial');
  const roleChange = await s.updateMember('user-1', { role: 'admin' }).then(() => '', (e) => e.message);
  check('a client cannot change their own role', /Only an admin/.test(roleChange), roleChange);
  check('the role is unchanged', fb.membersMap.get('user-1').role === 'client');
}

console.log('\n=== An expired trial or a stopped status turns cloud save off');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const s = createStore({ storage, config: CONFIG, backend: fb });
  await s.signIn('a@example.com', 'secret-a');
  fb.accountsMap.get('acc-1').trial_ends_at = '2020-01-01T00:00:00.000Z';
  let licence = await s.loadLicence();
  check('an expired trial blocks cloud save', licence.canSave === false);
  check('the reason names the trial end', /trial ended on 2020-01-01/i.test(licence.reason), licence.reason);
  check('canSync is false', s.canSync() === false);
  const rec = await s.save({ id: null, name: 'Locked farm', doc: doc('TK-LOCK') });
  check('the local copy is still written', s.localCount() === 1 && !!rec.id);
  check('no cloud row is written', fb.rows.size === 0);
  fb.accountsMap.get('acc-1').trial_ends_at = null;
  fb.accountsMap.get('acc-1').status = 'suspended';
  licence = await s.loadLicence();
  check('a suspended account blocks cloud save', licence.canSave === false, licence.reason);
  check('the reason names the status', /suspended/i.test(licence.reason), licence.reason);
  fb.accountsMap.get('acc-1').status = 'active';
  fb.accountsMap.get('acc-1').paid_until = '2024-05-01T00:00:00.000Z';
  licence = await s.loadLicence();
  check('a plan paid only in the past blocks cloud save', licence.canSave === false, licence.reason);
  check('view and local edit still work', s.localProjects().length === 1);
  fb.accountsMap.get('acc-1').paid_until = null;
  licence = await s.loadLicence();
  check('an active account may save again', licence.canSave === true);
}

console.log('\n=== An admin reads every row and a write needs the second factor');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  fb.membersMap.get('user-2').role = 'admin';
  const s = createStore({ storage, config: CONFIG, backend: fb });
  await s.signIn('b@example.com', 'secret-b');
  const licence = await s.loadLicence();
  check('the admin role is read from the member row', licence.role === 'admin');
  check('the admin reads another account row', (await fb.account('tok:user-2', 'acc-1')) !== null);
  const data = await s.adminData();
  check('the admin sees every account', data.accounts.length >= 2, String(data.accounts.length));
  check('the admin sees every member', data.members.length >= 2, String(data.members.length));
  const refused = await s.updateAccount('acc-1', { plan: 'pilot' }).then(() => '', (e) => e.message);
  check('a plan change without 2FA is refused', /2FA/.test(refused), refused);
  check('the plan is still trial', fb.accountsMap.get('acc-1').plan === 'trial');
  const started = await s.startTotp();
  check('enrolment gives a factor id', !!started.id);
  check('enrolment gives the secret', started.secret === 'TESTSECRET');
  check('enrolment gives the QR code', /svg/.test(started.qr));
  const bad = await s.confirmTotp(started.id, '000000').then(() => '', (e) => e.message);
  check('a wrong code is refused in plain words', /code is not right/i.test(bad), bad);
  await s.confirmTotp(started.id, '123456');
  const changed = await s.updateAccount('acc-1', { plan: 'pilot' });
  check('after 2FA the admin changes the plan', changed && changed.plan === 'pilot');
  const made = await s.createAccount({ name: 'New co', plan: 'pilot', status: 'active', seats: 3 });
  check('the admin creates an account', made && made.name === 'New co');
  const moved = await s.updateMember('user-1', { account_id: made.id });
  check('the admin moves a member to another account', moved && moved.account_id === made.id);
  const promoted = await s.updateMember('user-1', { role: 'admin' });
  check('the admin changes a member role', promoted && promoted.role === 'admin');
}

console.log('\n=== 2FA at sign-in: enrol, ask for the code, verify, turn off');
{
  const storage = fakeStorage();
  const fb = fakeBackend();
  const s = createStore({ storage, config: CONFIG, backend: fb });
  await s.signIn('a@example.com', 'secret-a');
  const started = await s.startTotp();
  await s.confirmTotp(started.id, '123456');
  check('the factor is listed as verified', (await s.listTotp()).length === 1);
  // A fresh password sign-in now stops at the code step.
  fb.aal2.delete('user-1');
  await s.signOut();
  const step = await s.signIn('a@example.com', 'secret-a');
  check('sign-in asks for the 6-digit code', !!step && step.mfa === true, JSON.stringify(step));
  check('there is no usable session before the code', s.currentUser() === null);
  check('a pending sign-in is remembered', s.hasPendingMfa() === true);
  const bad = await s.verifyMfa('111111').then(() => '', (e) => e.message);
  check('a wrong code keeps the user out', /code is not right/i.test(bad), bad);
  check('still no session', s.currentUser() === null);
  const user = await s.verifyMfa('123456');
  check('the correct code signs in', user && user.id === 'user-1');
  check('the session is aal2', JSON.parse(storage.getItem('tankforge.session.v1')).aal === 'aal2');
  const saved = await s.save({ id: null, name: 'After 2FA', doc: doc('TK-2FA') });
  check('a normal save still works after 2FA', !!saved.id && fb.rows.size === 1);
  const f = (await s.listTotp())[0];
  await s.removeTotp(f.id);
  check('2FA is off', (await s.listTotp()).length === 0);
  fb.aal2.delete('user-1');
  await s.signOut();
  const plain = await s.signIn('a@example.com', 'secret-a');
  check('with 2FA off the password signs in alone', plain && !plain.mfa && s.currentUser().id === 'user-1');
}

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed) process.exit(1);
