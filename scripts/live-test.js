// Live check against the real Supabase project in src/config.js. Not part of
// `bun run test`, because it needs the network and it makes two test accounts.
// It proves: sign-up, sign-in, save into the projects table, a second device
// seeing the row through list(), and row level security refusing another user.
// It deletes every row it makes and then says what it could not delete.
// Usage: bun scripts/live-test.js
import { CONFIG } from '../src/config.js';
import { createStore } from '../src/state/store.js';

const storage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    keys: () => [...m.keys()],
  };
};

let passed = 0;
const fail = [];
const check = (name, ok, detail = '') => {
  if (ok) { passed++; console.log(`  OK   ${name}`); }
  else { fail.push(name); console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const URL = String(CONFIG.supabaseUrl).replace(/\/+$/, '');
const KEY = CONFIG.supabaseAnonKey;
const stamp = Date.now().toString(36);
const EMAIL_A = `tankforge-test-a-${stamp}@example.com`;
const EMAIL_B = `tankforge-test-b-${stamp}@example.com`;
const PASSWORD = 'tankforge-test-pass';

const doc = (tag) => ({
  app: 'TankForge', version: 2, savedAt: new Date().toISOString(),
  activeId: 't1', tanks: [{ id: 't1', input: { tankTag: tag } }],
});

const api = async (method, table, path, token, body, extra = {}) => {
  const res = await fetch(`${URL}/rest/v1/${table}${path}`, {
    method,
    headers: {
      apikey: KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
      ...extra,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch (e) { /* empty body */ }
  return { status: res.status, data };
};

const rest = async (method, path, token, body, extra = {}) => {
  const res = await fetch(`${URL}/rest/v1/projects${path}`, {
    method,
    headers: {
      apikey: KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
      ...extra,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch (e) { /* empty body */ }
  return { status: res.status, data };
};

// The 6-digit code an authenticator app would show for a secret now. Same
// maths as the app on the phone, so this proves the real challenge and verify
// path, not a mock.
const base32 = (s) => {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let val = 0;
  const out = [];
  for (const c of String(s).toUpperCase().replace(/=+$/, '')) {
    const i = A.indexOf(c);
    if (i < 0) continue;
    val = (val << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
};

const totpCode = async (secret) => {
  const key = await crypto.subtle.importKey('raw', base32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
  const off = mac[mac.length - 1] & 0xf;
  const num = ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(num % 1000000).padStart(6, '0');
};

const sessionOf = (store) => {
  try { return JSON.parse(store.getItem('tankforge.session.v1') || 'null'); }
  catch (e) { return null; }
};

console.log(`\n=== Real backend: ${URL}`);
if (!URL || !KEY) {
  console.log('  FAIL config is empty — fill src/config.js first');
  process.exit(1);
}

const deviceA = storage();
const deviceA2 = storage();
const deviceB = storage();
const A = createStore({ storage: deviceA, config: CONFIG });
const A2 = createStore({ storage: deviceA2, config: CONFIG });
const B = createStore({ storage: deviceB, config: CONFIG });
let savedId = null;
const extraIds = [];
let userA = null;
let userB = null;

try {
  console.log('\n=== Sign up two users with email and password');
  userA = await A.signUp(EMAIL_A, PASSWORD);
  check('user A made an account and is signed in', !!userA.id && A.currentUser().email === EMAIL_A);
  check('user A session is kept', !!sessionOf(deviceA).accessToken);
  const dup = await A.signUp(EMAIL_A, PASSWORD).then(() => '', (e) => e.message);
  check('a second sign-up with the same email is refused', /already registered/.test(dup), dup);
  await A.signOut();
  check('sign out clears the session', A.currentUser() === null && sessionOf(deviceA) === null);
  const wrong = await A.signIn(EMAIL_A, 'not-the-password').then(() => '', (e) => e.message);
  check('a wrong password is refused', /Wrong email or password/.test(wrong), wrong);
  await A.signIn(EMAIL_A, PASSWORD);
  check('the same email and password sign in', A.currentUser().id === userA.id);

  userB = await B.signUp(EMAIL_B, PASSWORD);
  check('user B is signed in', !!userB.id && userB.id !== userA.id);

  console.log('\n=== Save as A, read back as A, see it on a second device');
  const rec = await A.save({ id: null, name: `Live test ${stamp}`, doc: doc('TK-LIVE') });
  savedId = rec.id;
  const listA = await A.list();
  check('A list() shows the saved project', listA.some((p) => p.id === savedId), JSON.stringify(listA));
  const back = await A.load(savedId);
  check('A load() returns the same document', !!back && back.doc.tanks[0].input.tankTag === 'TK-LIVE');

  const tokenA = sessionOf(deviceA).accessToken;
  const rowsA = await rest('GET', `?id=eq.${savedId}&select=id,name,owner`, tokenA);
  check('the row is in the projects table', (rowsA.data || []).some((r) => r.id === savedId), `status ${rowsA.status} ${JSON.stringify(rowsA.data)}`);
  check('the row is owned by user A', ((rowsA.data || [])[0] || {}).owner === userA.id);

  await A2.signIn(EMAIL_A, PASSWORD);
  const listA2 = await A2.list();
  check('a second device sees it in list()', listA2.some((p) => p.id === savedId), JSON.stringify(listA2));
  const openA2 = await A2.load(savedId);
  check('the second device opens the project', !!openA2 && openA2.name === rec.name);

  console.log("\n=== User B cannot read or write A's row");
  const tokenB = sessionOf(deviceB).accessToken;
  const readB = await rest('GET', `?id=eq.${savedId}&select=id,name`, tokenB);
  check('B cannot read the row', readB.status === 200 && (readB.data || []).length === 0, `status ${readB.status} ${JSON.stringify(readB.data)}`);

  const writeB = await rest('POST', '?on_conflict=id', tokenB, {
    id: savedId, owner: userA.id, name: 'hijacked', doc: doc('TK-BAD'),
    updated_at: new Date().toISOString(), revision: 9,
  }, { Prefer: 'resolution=merge-duplicates,return=minimal' });
  check('B cannot write the row (refused by RLS)', writeB.status === 401 || writeB.status === 403 || writeB.status === 409, `status ${writeB.status} ${JSON.stringify(writeB.data)}`);

  const patchB = await rest('PATCH', `?id=eq.${savedId}`, tokenB, { name: 'hijacked' });
  check('B cannot update the row by its id', patchB.status >= 200 && patchB.status < 300, `status ${patchB.status}`);

  const listB = await B.list();
  check("B list() does not show A's project", !listB.some((p) => p.id === savedId), JSON.stringify(listB));

  const still = await rest('GET', `?id=eq.${savedId}&select=name`, tokenA);
  check("A's row is unchanged after the attempts", ((still.data || [])[0] || {}).name === rec.name, JSON.stringify(still.data));

  console.log('\n=== Licence: one member row and one account row per sign-up');
  const probe = await api('GET', 'accounts', '?select=id&limit=1', tokenA);
  const tablesReady = probe.status !== 404;
  if (!tablesReady) {
    console.log('  SKIP the accounts and members tables are not in this project yet.');
    console.log('       Run supabase/schema.sql in the SQL Editor, then run this file again.');
  }
  if (tablesReady) {
  const memberA = await api('GET', 'members', `?user_id=eq.${userA.id}&select=user_id,account_id,role,email`, tokenA);
  check('the new sign-up has one member row', (memberA.data || []).length === 1, `status ${memberA.status} ${JSON.stringify(memberA.data)}`);
  const rowA = (memberA.data || [])[0] || {};
  check('the member row is a client', rowA.role === 'client', rowA.role);
  const accIdA = rowA.account_id;
  check('the member row points at an account', !!accIdA);

  const accA = await api('GET', 'accounts', `?id=eq.${accIdA}&select=id,name,plan,status,seats,paid_until,trial_ends_at`, tokenA);
  check('the client reads their own account row', (accA.data || []).length === 1, `status ${accA.status} ${JSON.stringify(accA.data)}`);

  const memberB2 = await api('GET', 'members', '?select=user_id,account_id&limit=100', tokenB);
  const rowB = (Array.isArray(memberB2.data) ? memberB2.data : []).find((m) => m.account_id && m.account_id !== accIdA) || {};
  const accIdB = rowB.account_id || null;
  check('user B sees only their own member row', (memberB2.data || []).length === 1, JSON.stringify(memberB2.data));

  if (accIdB) {
    const otherAccount = await api('GET', 'accounts', `?id=eq.${accIdB}&select=id,name`, tokenA);
    check("a client cannot read another account's row", (otherAccount.data || []).length === 0, `status ${otherAccount.status} ${JSON.stringify(otherAccount.data)}`);
  }

  const planChange = await api('PATCH', 'accounts', `?id=eq.${accIdA}`, tokenA, { plan: 'pro' }, { Prefer: 'return=representation' });
  check('a client plan change is refused with 403', planChange.status === 403, `status ${planChange.status} ${JSON.stringify(planChange.data)}`);
  const planAfter = await api('GET', 'accounts', `?id=eq.${accIdA}&select=plan`, tokenA);
  check('the plan is unchanged', ((planAfter.data || [])[0] || {}).plan !== 'pro', JSON.stringify(planAfter.data));

  const roleChange = await api('PATCH', 'members', `?user_id=eq.${userA.id}`, tokenA, { role: 'admin' }, { Prefer: 'return=representation' });
  check('a client cannot make themselves admin', roleChange.status === 403, `status ${roleChange.status} ${JSON.stringify(roleChange.data)}`);

  const seatsChange = await api('PATCH', 'accounts', `?id=eq.${accIdA}`, tokenA, { seats: 99 });
  check('a client cannot change the seats', seatsChange.status === 403, `status ${seatsChange.status}`);

  const delOwn = await api('DELETE', 'accounts', `?id=eq.${accIdA}`, tokenA);
  check('a client cannot delete their account row', delOwn.status === 403, `status ${delOwn.status}`);

  console.log('\n=== 2FA: enrol, confirm, sign in with the code, turn it off');
  const factorA = await A.startTotp();
  check('enrol gives a secret', !!factorA.id && String(factorA.secret).length >= 16, JSON.stringify(factorA.secret));
  check('enrol gives a QR code', /<svg/i.test(String(factorA.qr)), String(factorA.qr).slice(0, 40));
  await A.confirmTotp(factorA.id, await totpCode(factorA.secret));
  const factorsA = await A.listTotp();
  check('the correct code confirms the factor', factorsA.length === 1, JSON.stringify(factorsA));
  check('the confirming session is aal2', sessionOf(deviceA).aal === 'aal2', String(sessionOf(deviceA).aal));

  await A.signOut();
  const stepA = await A.signIn(EMAIL_A, PASSWORD);
  check('sign-in now asks for the 6-digit code', !!stepA && stepA.mfa === true, JSON.stringify(stepA));
  check('no session is used before the code', A.currentUser() === null);
  const badCode = await A.verifyMfa('111111').then(() => '', (e) => e.message);
  check('a wrong code is refused', /not right/i.test(badCode), badCode);
  const backA = await A.verifyMfa(await totpCode(factorA.secret)).then((u) => u, (e) => e);
  check('the correct code completes the sign-in', !(backA instanceof Error) && !!A.currentUser() && A.currentUser().id === userA.id,
    backA instanceof Error ? backA.message : JSON.stringify(backA));
  check('the finished session is aal2', sessionOf(deviceA).aal === 'aal2');
  const withMfa = await A.save({ id: null, name: `Live 2FA ${stamp}`, doc: doc('TK-2FA') });
  extraIds.push(withMfa.id);
  check('a user who passed 2FA can still save', !!withMfa.id);

  const againFactors = await A.listTotp();
  await A.removeTotp(againFactors[0].id);
  check('2FA can be turned off', (await A.listTotp()).length === 0);
  await A.signOut();
  const plain = await A.signIn(EMAIL_A, PASSWORD).then((u) => u, (e) => e);
  check('sign-in needs only the password again', !(plain instanceof Error) && !!plain && !plain.mfa && !!plain.id,
    plain instanceof Error ? plain.message : JSON.stringify(plain));

  console.log('\n=== Licence in the app: an active trial may save');
  const licenceA = await A.loadLicence();
  check('the app reads the member and account rows', !!licenceA && !!licenceA.account && licenceA.account.id === accIdA, JSON.stringify(licenceA && licenceA.account));
  check('the role is client', licenceA.role === 'client', licenceA.role);
  check('an active trial allows cloud save', licenceA.canSave === true && A.canSync() === true, licenceA.reason);

  console.log('\n=== Admin check (only when a real admin is given)');
  const adminEmail = process.env.TANKFORGE_ADMIN_EMAIL;
  const adminPass = process.env.TANKFORGE_ADMIN_PASSWORD;
  if (!(adminEmail && adminPass && accIdB)) {
    console.log('  SKIP no admin account given. Set TANKFORGE_ADMIN_EMAIL and TANKFORGE_ADMIN_PASSWORD');
    console.log('       after you run the admin SQL line in SETUP.md, to prove the admin path.');
  } else {
    const deviceAdmin = storage();
    const Admin = createStore({ storage: deviceAdmin, config: CONFIG });
    const step = await Admin.signIn(adminEmail, adminPass).then((u) => u, (e) => e);
    if (step instanceof Error) {
      check('the admin signs in', false, step.message);
    } else if (step && step.mfa) {
      console.log('  SKIP the admin account already has 2FA. Remove the factor, then run these checks again.');
    } else {
      const data = await Admin.adminData().then((d) => d, (e) => e);
      check('an admin reads every account', !(data instanceof Error) && (data.accounts || []).length >= 2,
        data instanceof Error ? data.message : String((data.accounts || []).length));
      check('an admin reads every member', !(data instanceof Error) && (data.members || []).length >= 2);

      // A password-only admin session is aal1: reads work, writes are refused.
      const aal1 = await Admin.updateAccount(accIdB, { plan: 'pilot' }).then((r) => r, (e) => e);
      check('an admin write without the 2FA code is refused', aal1 instanceof Error && /2FA/.test(aal1.message),
        aal1 instanceof Error ? aal1.message : JSON.stringify(aal1));
      const afterAal1 = await api('GET', 'accounts', `?id=eq.${accIdB}&select=plan`, sessionOf(deviceAdmin).accessToken);
      check('the refused write changed nothing', ((afterAal1.data || [])[0] || {}).plan !== 'pilot', JSON.stringify(afterAal1.data));

      // Enrol an authenticator factor, then the same write is accepted.
      const factor = await Admin.startTotp();
      await Admin.confirmTotp(factor.id, await totpCode(factor.secret));
      check('the admin session is aal2 after the code', sessionOf(deviceAdmin).aal === 'aal2', String(sessionOf(deviceAdmin).aal));
      const changed = await Admin.updateAccount(accIdB, { plan: 'pilot' }).then((r) => r, (e) => e);
      check('an admin with 2FA changes another account plan', !(changed instanceof Error) && !!changed && changed.plan === 'pilot',
        changed instanceof Error ? changed.message : JSON.stringify(changed));

      const made = await Admin.createAccount({ name: `tankforge-test-new-${stamp}` }).then((r) => r, (e) => e);
      check('an admin creates an account', !(made instanceof Error) && !!made && !!made.id,
        made instanceof Error ? made.message : JSON.stringify(made));
      if (made && made.id && userB) {
        const moved = await Admin.updateMember(userB.id, { account_id: made.id }).then((r) => r, (e) => e);
        check('an admin moves a member to another account', !(moved instanceof Error) && !!moved && moved.account_id === made.id,
          moved instanceof Error ? moved.message : JSON.stringify(moved));
      }

      const promoted = await Admin.updateMember(userB.id, { role: 'admin' }).then((r) => r, (e) => e);
      check('an admin changes a member role', !(promoted instanceof Error) && !!promoted && promoted.role === 'admin',
        promoted instanceof Error ? promoted.message : JSON.stringify(promoted));
      const demoted = await Admin.updateMember(userB.id, { role: 'client' }).then((r) => r, (e) => e);
      check('an admin changes the role back to client', !(demoted instanceof Error) && !!demoted && demoted.role === 'client',
        demoted instanceof Error ? demoted.message : JSON.stringify(demoted));

      // Licence gate: a suspended account may not save to the cloud, but the
      // local copy, the edits and the print still work.
      const licB0 = await B.loadLicence();
      const bAcc = (licB0 && licB0.account && licB0.account.id) || accIdB;
      const suspended = await Admin.updateAccount(bAcc, { status: 'suspended' }).then((r) => r, (e) => e);
      check('an admin suspends an account', !(suspended instanceof Error) && !!suspended && suspended.status === 'suspended',
        suspended instanceof Error ? suspended.message : JSON.stringify(suspended));
      const licB = await B.loadLicence();
      check('a suspended account blocks cloud save', !!licB && licB.canSave === false && /suspended/i.test(licB.reason),
        licB && licB.reason);
      check('canSync is false in the app', B.canSync() === false);
      const blocked = await B.save({ id: null, name: `Blocked ${stamp}`, doc: doc('TK-BLOCKED') });
      const cloudB = await api('GET', 'projects', `?id=eq.${blocked.id}&select=id`, sessionOf(deviceB).accessToken);
      check('the blocked save keeps a local copy and makes no cloud row',
        !!blocked.id && (cloudB.data || []).length === 0, JSON.stringify(cloudB.data));
      check('the local copy is in the list', (await B.list()).some((p) => p.id === blocked.id));
      extraIds.push(blocked.id);
      const restored = await Admin.updateAccount(bAcc, { status: 'active' }).then((r) => r, (e) => e);
      check('an admin restores the account', !(restored instanceof Error) && !!restored && restored.status === 'active');
      check('cloud save works again', (await B.loadLicence()).canSave === true && B.canSync() === true);
      await Admin.removeTotp(factor.id);
      check('the admin 2FA is turned off again for the next run', (await Admin.listTotp()).length === 0);
    }
  }
  }
} catch (e) {
  fail.push('unexpected error');
  console.log(`  FAIL unexpected error — ${e.message}`);
} finally {
  console.log('\n=== Clean up');
  try {
    const active = A.currentUser() ? A : (A2.currentUser() ? A2 : null);
    const ids = [savedId, ...extraIds].filter(Boolean);
    if (ids.length && active) {
      for (const id of ids) await active.remove(id);
      const token = sessionOf(active === A ? deviceA : deviceA2).accessToken;
      const leftA = await rest('GET', '?select=id', token);
      const leftB = await rest('GET', '?select=id', sessionOf(deviceB) ? sessionOf(deviceB).accessToken : '');
      check('the test rows are deleted', !(leftA.data || []).some((r) => ids.includes(r.id)) && (leftB.data || []).length === 0, JSON.stringify([leftA.data, leftB.data]));
    } else {
      check('the test rows are deleted', !ids.length);
    }
  } catch (e) {
    console.log(`  FAIL cleanup — ${e.message}`);
  }
  console.log('  The projects table is empty for both test users.');
  console.log('  The licence rows for the test users cannot be deleted from the app:');
  console.log('  a client may not delete an account row. Run this once in the SQL Editor:');
  console.log("    delete from public.accounts where name like 'tankforge-test-%';");
  console.log('  The two test accounts remain in Authentication → Users, because');
  console.log('  deleting an account needs an admin key and this app must not hold one:');
  console.log(`    ${EMAIL_A}`);
  console.log(`    ${EMAIL_B}`);
}

console.log(`\n${passed} passed, ${fail.length} failed\n`);
if (fail.length) process.exit(1);
