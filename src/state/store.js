// Project storage: one small interface in front of localStorage and Supabase.
// The app keeps an offline working copy and saved projects under this module.
// With no config, or signed out, every call stays local. Nothing else in the
// app reads the project keys or talks to the network.
import { CONFIG } from '../config.js';
import {
  saveFarm, loadFarmWithBackup, saveBackup, farmFile, parseFarmFile,
} from './farm.js';

export const PROJ_KEY = 'tankforge.projects.v1';
const SESSION_KEY = 'tankforge.session.v1';
const PROJECT_KEY = 'tankforge.projectid.v1';
const PENDING_KEY = 'tankforge.pending.v1';

const defaultStorage = (() => {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
})();

const uuid = () => (globalThis.crypto && globalThis.crypto.randomUUID
  ? globalThis.crypto.randomUUID()
  : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const NOT_SET_UP = 'Cloud sync is not set up. See SETUP.md.';

// Supabase says why a sign-in failed in its own words. Turn the common cases
// into one plain sentence, and keep the rest short enough to show in a toast.
// A failed fetch has two causes: this device is offline, or the internet works
// but the cloud server cannot be reached (paused or deleted project, DNS down).
function friendlyAuthError(err, serverUrl) {
  const msg = String((err && err.message) || '');
  if (/invalid login credentials/i.test(msg)) return new Error('Wrong email or password.');
  if (/email not confirmed/i.test(msg)) return new Error('This email is not confirmed. Turn off "Confirm email" in Supabase.');
  if (/user already registered|already been registered/i.test(msg)) return new Error('That email is already registered. Sign in instead.');
  if (/password should be at least|password is too short/i.test(msg)) return new Error('The password must be at least 6 characters.');
  if (/unable to validate email|invalid email|invalid format/i.test(msg)) return new Error('That email address does not look right.');
  if (/invalid.*(totp|code)|code.*(invalid|expired)|mfa.*(invalid|expired)/i.test(msg)) return new Error('That code is not right. Enter the current 6-digit code.');
  if (/rate limit|too many/i.test(msg)) return new Error('Too many attempts. Wait a minute and try again.');
  if ((err && err.network) || /failed to fetch|networkerror|load failed|fetch failed/i.test(msg)) {
    const offline = typeof navigator !== 'undefined' && navigator && navigator.onLine === false;
    if (offline) return new Error('No connection. Check your internet and try again.');
    let host = '';
    try { host = serverUrl ? new URL(serverUrl).host : ''; } catch (e) { /* no URL */ }
    return new Error(`Cannot reach the cloud server${host ? ` (${host})` : ''}. Your internet works, so the server may be paused or down. Check the Supabase project, or try again later.`);
  }
  return new Error(msg ? `Sign-in failed: ${msg}` : 'Sign-in failed.');
}

const STATUS_WORDS = { active: 'active', past_due: 'past due', suspended: 'suspended', cancelled: 'cancelled' };
const dayText = (iso) => {
  try { return new Date(iso).toISOString().slice(0, 10); } catch (e) { return String(iso || ''); }
};

// One plain answer from the member row and the account row: may this user use
// cloud save and the AI reader, and if not, why? A trial row has status active
// and a trial end date; after that date the account is read-only.
function evaluateLicence(member, account, at) {
  const role = member && member.role === 'admin' ? 'admin' : 'client';
  const base = { member: member || null, account: account || null, role, canSave: true, reason: '' };
  if (!account) {
    return { ...base, canSave: false, reason: 'No account row was found for this user. Run supabase/schema.sql.' };
  }
  const t = at().getTime();
  const past = (v) => !!v && new Date(v).getTime() < t;
  let reason = '';
  if (account.status !== 'active') {
    reason = `The account is ${STATUS_WORDS[account.status] || account.status}.`;
  } else if (past(account.paid_until)) {
    reason = `The paid plan ended on ${dayText(account.paid_until)}.`;
  } else if (past(account.trial_ends_at)) {
    reason = `The trial ended on ${dayText(account.trial_ends_at)}.`;
  }
  return { ...base, canSave: !reason, reason };
}

function adminError(e) {
  if (e && e.status === 403) return new Error('Only an admin can change this, and an admin must pass 2FA first.');
  if (e && e.status === 401) return new Error('Sign in again.');
  return new Error((e && e.message) || 'Could not save the change.');
}

// A saved project is one document in the farm export shape, plus its local
// record. The cloud row holds the same document, so export, import and cloud
// cannot drift apart.
function summary(rec) {
  return {
    id: rec.id,
    name: rec.name,
    updatedAt: rec.updatedAt || '',
    revision: rec.revision || 1,
    tanks: rec.doc && Array.isArray(rec.doc.tanks) ? rec.doc.tanks.length : 0,
    source: rec.source || 'local',
  };
}

function rowToProject(row) {
  if (!row || !row.doc || !Array.isArray(row.doc.tanks)) return null;
  return {
    id: row.id,
    name: row.name || 'Untitled',
    updatedAt: row.updated_at || row.updatedAt || '',
    revision: Number(row.revision) || 1,
    doc: row.doc,
  };
}

// The access token says how strongly the user proved who they are: aal1 is a
// password only, aal2 includes the authenticator code. The app reads it from
// the token so an admin knows whether a write will be accepted.
function tokenAal(token) {
  try {
    const body = String(token || '').split('.')[1];
    if (!body) return 'aal1';
    const b64 = body.replace(/-/g, '+').replace(/_/g, '/');
    let bin = '';
    if (typeof atob === 'function') bin = atob(b64);
    else if (globalThis.Buffer) bin = globalThis.Buffer.from(b64, 'base64').toString('binary');
    const claims = JSON.parse(bin);
    return claims && claims.aal === 'aal2' ? 'aal2' : 'aal1';
  } catch (e) { return 'aal1'; }
}

function toSession(data) {
  const d = data || {};
  const user = d.user || {};
  return {
    accessToken: d.access_token || '',
    refreshToken: d.refresh_token || '',
    expiresAt: Date.now() + (Number(d.expires_in) || 3600) * 1000,
    aal: tokenAal(d.access_token),
    user: {
      id: user.id || '',
      email: user.email || '',
      factors: (user.factors || []).map((f) => ({
        id: f.id,
        type: f.factor_type || f.type || 'totp',
        status: f.status || '',
      })),
    },
  };
}

// The verify call hands back a raw auth reply; keep the session shape one way.
function asSession(x) {
  return x && x.accessToken ? x : toSession(x);
}

// A verified authenticator factor makes the password step only the first step.
function needsSecondFactor(session) {
  if (!session || session.aal === 'aal2') return false;
  return (session.user.factors || []).some((f) => f.type === 'totp' && f.status === 'verified');
}

// Minimal Supabase client with the public anon key only. The app never sends a
// service key. Row level security in the database keeps each owner separate.
function supabaseBackend(config) {
  const base = String(config.supabaseUrl).replace(/\/+$/, '');
  const key = config.supabaseAnonKey;
  const headers = (token) => {
    const h = { apikey: key, 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };
  const call = async (url, opts) => {
    let res;
    try { res = await fetch(url, opts); } catch (e) {
      const err = new Error((e && e.message) || 'Failed to fetch');
      err.network = true;
      throw err;
    }
    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      try {
        const body = await res.json();
        msg = body.msg || body.message || body.error_description || msg;
      } catch (e) { /* no JSON body */ }
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
  const rows = (token, path) => call(`${base}/rest/v1/projects${path}`, { headers: headers(token) });
  const rest = (token, path, opts = {}) => call(`${base}/rest/v1/${path}`, {
    ...opts,
    headers: { ...headers(token), ...(opts.headers || {}) },
  });
  const auth = (token, path, opts = {}) => call(`${base}/auth/v1${path}`, {
    ...opts,
    headers: { ...headers(token), ...(opts.headers || {}) },
  });
  return {
    signUp: (email, password) => call(`${base}/auth/v1/signup`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ email, password }),
    }),
    signIn: (email, password) => call(`${base}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ email, password }),
    }).then(toSession),
    refresh: (refreshToken) => call(`${base}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ refresh_token: refreshToken }),
    }).then(toSession),
    list: (token) => rows(token, '?select=id,name,updated_at,revision,doc&order=updated_at.desc'),
    get: (token, id) => rows(token, `?id=eq.${encodeURIComponent(id)}&select=id,name,updated_at,revision,doc`)
      .then((list) => (list && list[0]) || null),
    save: (token, p) => call(`${base}/rest/v1/projects?on_conflict=id`, {
      method: 'POST',
      headers: { ...headers(token), Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: p.id, owner: p.owner, name: p.name, doc: p.doc,
        updated_at: p.updatedAt, revision: p.revision,
      }),
    }),
    remove: (token, id) => call(`${base}/rest/v1/projects?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: headers(token),
    }),

    // Licence and account rows. Row level security decides what comes back.
    member: (token, userId) => rest(token, `members?user_id=eq.${encodeURIComponent(userId)}&select=user_id,account_id,role,email`)
      .then((l) => (l && l[0]) || null),
    account: (token, id) => rest(token, `accounts?id=eq.${encodeURIComponent(id)}&select=*`)
      .then((l) => (l && l[0]) || null),
    accounts: (token) => rest(token, 'accounts?select=*&order=name.asc'),
    members: (token) => rest(token, 'members?select=user_id,account_id,role,email,created_at&order=email.asc'),
    createAccount: (token, row) => rest(token, 'accounts', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(row),
    }).then((l) => (l && l[0]) || null),
    updateAccount: (token, id, patch) => rest(token, `accounts?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    }).then((l) => (l && l[0]) || null),
    updateMember: (token, userId, patch) => rest(token, `members?user_id=eq.${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    }).then((l) => (l && l[0]) || null),

    // Authenticator app (TOTP). Free on every Supabase plan.
    authUser: (token) => auth(token, '/user'),
    enrollTotp: (token, name) => auth(token, '/factors', {
      method: 'POST',
      body: JSON.stringify({ factor_type: 'totp', friendly_name: name || 'TankForge' }),
    }),
    challengeTotp: (token, factorId) => auth(token, `/factors/${encodeURIComponent(factorId)}/challenge`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
    verifyTotp: (token, factorId, challengeId, code) => auth(token, `/factors/${encodeURIComponent(factorId)}/verify`, {
      method: 'POST',
      body: JSON.stringify({ challenge_id: challengeId, code: String(code) }),
    }).then(toSession),
    unenrollTotp: (token, factorId) => auth(token, `/factors/${encodeURIComponent(factorId)}`, {
      method: 'DELETE',
    }),
  };
}

export function createStore({ storage = defaultStorage, config = CONFIG, backend = null, now = () => new Date() } = {}) {
  const enabled = Boolean(config && config.supabaseUrl && config.supabaseAnonKey);
  const api = backend || (enabled ? supabaseBackend(config) : null);
  const authError = (e) => friendlyAuthError(e, config && config.supabaseUrl);

  const getRaw = (k) => {
    try { return storage ? storage.getItem(k) : null; } catch (e) { return null; }
  };
  const setRaw = (k, v) => {
    try { if (storage) storage.setItem(k, v); } catch (e) { /* quota or disabled storage */ }
  };
  const delRaw = (k) => {
    try { if (storage) storage.removeItem(k); } catch (e) { /* ignore */ }
  };

  const readSession = () => {
    try {
      const s = JSON.parse(getRaw(SESSION_KEY) || 'null');
      return s && s.accessToken && s.user && s.user.id ? s : null;
    } catch (e) { return null; }
  };
  const writeSession = (s) => setRaw(SESSION_KEY, JSON.stringify(s));
  const removeSession = () => delRaw(SESSION_KEY);

  // A stale session cannot be used without config.
  if (!enabled) removeSession();

  const listeners = new Set();
  let lastState = readSession() ? 'signed-in' : 'signed-out';
  let licence = null;
  let pending = (() => {
    try { return JSON.parse(getRaw(PENDING_KEY) || 'null'); } catch (e) { return null; }
  })();

  function currentUser() {
    const s = readSession();
    return s ? s.user : null;
  }

  function setStatus(syncState) {
    lastState = syncState;
    const payload = { state: syncState, user: currentUser() };
    for (const cb of listeners) {
      try { cb(payload); } catch (e) { /* a listener must not break a save */ }
    }
  }

  function onStatus(cb) {
    listeners.add(cb);
    try { cb({ state: lastState, user: currentUser() }); } catch (e) { /* ignore */ }
    return () => listeners.delete(cb);
  }

  async function ensureSession() {
    let s = readSession();
    if (!s) return null;
    if (s.expiresAt && s.expiresAt < Date.now() + 60 * 1000) {
      if (!api) return null;
      try {
        const next = await api.refresh(s.refreshToken);
        writeSession(next);
        return next;
      } catch (e) {
        removeSession();
        setStatus('signed-out');
        return null;
      }
    }
    return s;
  }

  function normalizeLocal(p) {
    if (!p || typeof p !== 'object') return null;
    let doc = p.doc;
    if (!doc || !Array.isArray(doc.tanks)) {
      if (!Array.isArray(p.tanks)) return null;
      doc = {
        app: 'TankForge', version: 2,
        savedAt: p.savedAt || p.updatedAt || now().toISOString(),
        activeId: p.activeId, tanks: p.tanks,
      };
    }
    try {
      const parsed = parseFarmFile(JSON.stringify(doc));
      return {
        id: p.id || uuid(),
        name: p.name || 'Untitled',
        updatedAt: p.updatedAt || p.savedAt || doc.savedAt || '',
        revision: Number(p.revision) || 1,
        doc: {
          app: 'TankForge', version: 2,
          savedAt: doc.savedAt || p.savedAt || p.updatedAt || '',
          activeId: parsed.activeId, tanks: parsed.tanks,
        },
      };
    } catch (e) { return null; }
  }

  function readLocal() {
    let list = [];
    try { list = JSON.parse(getRaw(PROJ_KEY) || '[]') || []; } catch (e) { list = []; }
    if (!Array.isArray(list)) return [];
    return list.map(normalizeLocal).filter(Boolean)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  function writeLocal(list) {
    setRaw(PROJ_KEY, JSON.stringify(list.map((p) => ({
      id: p.id, name: p.name, updatedAt: p.updatedAt, revision: p.revision, doc: p.doc,
    }))));
  }

  function upsert(list, rec) {
    const i = list.findIndex((p) => p.id === rec.id);
    if (i >= 0) list[i] = rec; else list.push(rec);
    return list;
  }

  function mergeProjects(local, cloud) {
    const map = new Map();
    for (const p of local) map.set(p.id, { ...p, source: 'local' });
    for (const p of cloud) {
      const cur = map.get(p.id);
      if (!cur) map.set(p.id, { ...p, source: 'cloud' });
      else if ((p.updatedAt || '') > (cur.updatedAt || '')) map.set(p.id, { ...p, source: 'both' });
      else map.set(p.id, { ...cur, source: 'both' });
    }
    return [...map.values()].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  function currentProjectId() {
    return getRaw(PROJECT_KEY) || null;
  }

  function setCurrentProjectId(id) {
    if (id) setRaw(PROJECT_KEY, String(id));
    else delRaw(PROJECT_KEY);
  }

  function localProjects() {
    return readLocal().map(summary);
  }

  function localCount() {
    return readLocal().length;
  }

  async function list() {
    const local = readLocal();
    if (!enabled || !readSession()) return local.map(summary);
    try {
      const s = await ensureSession();
      if (!s) return local.map(summary);
      const cloud = ((await api.list(s.accessToken)) || []).map(rowToProject).filter(Boolean);
      setStatus('signed-in');
      return mergeProjects(local, cloud).map(summary);
    } catch (e) {
      setStatus('offline');
      return local.map(summary);
    }
  }

  function refresh() {
    return list();
  }

  async function load(id) {
    setCurrentProjectId(id);
    const local = readLocal().find((p) => p.id === id) || null;
    if (!enabled || !readSession()) return local;
    try {
      const s = await ensureSession();
      if (!s) return local;
      const cloud = rowToProject(await api.get(s.accessToken, id));
      if (cloud && (!local || (cloud.updatedAt || '') > (local.updatedAt || ''))) {
        writeLocal(upsert(readLocal(), cloud));
        setStatus('signed-in');
        return cloud;
      }
      setStatus('signed-in');
      return local || cloud;
    } catch (e) {
      setStatus('offline');
      return local;
    }
  }

  async function save({ id, name, doc } = {}) {
    let parsed;
    try { parsed = parseFarmFile(JSON.stringify(doc)); }
    catch (e) { throw new Error('This project has no tanks.'); }
    const existing = id ? readLocal().find((p) => p.id === id) : null;
    const updatedAt = now().toISOString();
    const rec = {
      id: id || uuid(),
      name: name || 'Untitled',
      updatedAt,
      revision: (existing ? existing.revision : 0) + 1,
      doc: { app: 'TankForge', version: 2, savedAt: updatedAt, activeId: parsed.activeId, tanks: parsed.tanks },
    };
    writeLocal(upsert(readLocal(), rec));
    setCurrentProjectId(rec.id);
    // A licence that blocks cloud save still keeps the local copy. The panel
    // says why. View, edits and print never stop.
    if (enabled && readSession() && canSync()) {
      setStatus('saving');
      try {
        const s = await ensureSession();
        if (!s) { setStatus('signed-out'); return rec; }
        await api.save(s.accessToken, { ...rec, owner: s.user.id });
        setStatus('saved');
      } catch (e) {
        setStatus('offline');
      }
    }
    return rec;
  }

  async function remove(id) {
    writeLocal(readLocal().filter((p) => p.id !== id));
    if (currentProjectId() === id) setCurrentProjectId(null);
    if (!enabled || !readSession()) return;
    setStatus('saving');
    try {
      const s = await ensureSession();
      if (s) await api.remove(s.accessToken, id);
      setStatus('saved');
    } catch (e) {
      setStatus('offline');
    }
  }

  // First sign-in on a machine with local projects. Keep both copies, or let
  // this machine's copies overwrite the cloud rows with the same id.
  async function mergeLocal(mode) {
    const local = readLocal();
    if (!enabled || !readSession() || !local.length) return 0;
    setStatus('saving');
    try {
      const s = await ensureSession();
      if (!s) { setStatus('signed-out'); return 0; }
      const next = [];
      for (const rec of local) {
        let target = rec;
        if (mode === 'both') {
          const existing = await api.get(s.accessToken, rec.id);
          if (existing) target = { ...rec, id: uuid() };
        }
        await api.save(s.accessToken, { ...target, owner: s.user.id });
        next.push(target);
      }
      writeLocal(next);
      if (currentProjectId() && !next.some((p) => p.id === currentProjectId())) setCurrentProjectId(null);
      setStatus('saved');
      return next.length;
    } catch (e) {
      setStatus('offline');
      return 0;
    }
  }

  // Email and password, no email is sent. "Confirm email" must be off in the
  // Supabase project, so sign-up hands back a session at once. If the project
  // still asks for confirmation, the account is made and a normal sign-in is
  // tried; the plain error says what to do when that fails.
  async function signUp(email, password) {
    if (!enabled || !api) throw new Error(NOT_SET_UP);
    const mail = String(email || '').trim();
    const pass = String(password || '');
    if (!mail) throw new Error('Enter your email.');
    if (pass.length < 6) throw new Error('The password must be at least 6 characters.');
    let data;
    try { data = await api.signUp(mail, pass); } catch (e) { throw authError(e); }
    let session = data && data.access_token ? toSession(data) : null;
    if (!session) {
      try { session = await api.signIn(mail, pass); } catch (e) { throw authError(e); }
    }
    writeSession(session);
    setStatus('signed-in');
    await loadLicence();
    return session.user;
  }

  // Returns the user, or { mfa: true } when the app must ask for the 6-digit
  // code before the session is used. The half-open session is kept apart and
  // becomes the real session only after a correct code.
  async function signIn(email, password) {
    if (!enabled || !api) throw new Error(NOT_SET_UP);
    const mail = String(email || '').trim();
    if (!mail) throw new Error('Enter your email.');
    if (!String(password || '')) throw new Error('Enter your password.');
    let session;
    try { session = await api.signIn(mail, String(password)); } catch (e) { throw authError(e); }
    if (needsSecondFactor(session)) {
      pending = session;
      setRaw(PENDING_KEY, JSON.stringify(session));
      licence = null;
      setStatus('signed-out');
      return { id: session.user.id, email: session.user.email, mfa: true };
    }
    pending = null;
    delRaw(PENDING_KEY);
    writeSession(session);
    setStatus('signed-in');
    await loadLicence();
    return session.user;
  }

  async function signOut() {
    removeSession();
    licence = null;
    pending = null;
    delRaw(PENDING_KEY);
    setStatus('signed-out');
  }

  /* ------------------------------------------------------ licence, 2FA, admin */

  function canSync() {
    return !licence || licence.canSave !== false;
  }

  function getLicence() {
    return licence;
  }

  // Read the member row and the account row after sign-in. A read error must
  // not stop a normal user from working: the previous answer is kept, and with
  // no answer at all cloud save stays on.
  async function loadLicence() {
    if (!enabled || !readSession() || !api) { licence = null; return null; }
    try {
      const s = await ensureSession();
      if (!s) { licence = null; return null; }
      const member = await api.member(s.accessToken, s.user.id);
      const account = member && member.account_id ? await api.account(s.accessToken, member.account_id) : null;
      licence = evaluateLicence(member, account, now);
    } catch (e) {
      if (!licence) licence = { member: null, account: null, role: 'client', canSave: true, reason: '', unknown: true };
    }
    setStatus(lastState);
    return licence;
  }

  function hasPendingMfa() {
    return !!(pending && pending.accessToken);
  }

  // The code step of a sign-in. A correct code swaps the half-open session for
  // a full one that Supabase marks aal2.
  async function verifyMfa(code) {
    const p = pending && pending.accessToken ? pending : (() => {
      try { return JSON.parse(getRaw(PENDING_KEY) || 'null'); } catch (e) { return null; }
    })();
    if (!p || !p.accessToken) throw new Error('Sign in again to get a new code prompt.');
    const factor = (p.user.factors || []).find((f) => f.type === 'totp' && f.status === 'verified');
    if (!factor) throw new Error('No authenticator app is set up on this account. Sign in again.');
    const digits = String(code || '').replace(/\D/g, '');
    if (digits.length !== 6) throw new Error('Enter the 6-digit code.');
    try {
      const ch = await api.challengeTotp(p.accessToken, factor.id);
      const next = asSession(await api.verifyTotp(p.accessToken, factor.id, ch.id, digits));
      next.aal = 'aal2';
      writeSession(next);
      pending = null;
      delRaw(PENDING_KEY);
      setStatus('signed-in');
      await loadLicence();
      return next.user;
    } catch (e) {
      throw authError(e);
    }
  }

  async function listTotp() {
    if (!enabled || !api) return [];
    const s = await ensureSession();
    if (!s) return [];
    const user = await api.authUser(s.accessToken);
    return ((user && user.factors) || [])
      .filter((f) => (f.factor_type || f.type) === 'totp' && f.status === 'verified')
      .map((f) => ({ id: f.id }));
  }

  // Step one of enrolment: Supabase makes the secret, the app shows the QR code
  // and the secret, and nothing is active until a correct code is entered.
  async function startTotp() {
    if (!enabled || !api) throw new Error(NOT_SET_UP);
    const s = await ensureSession();
    if (!s) throw new Error('Sign in first.');
    let f;
    try { f = await api.enrollTotp(s.accessToken, 'TankForge'); }
    catch (e) { throw authError(e); }
    const totp = (f && f.totp) || {};
    if (!f || !f.id) throw new Error('Could not start 2FA. Try again.');
    return { id: f.id, secret: totp.secret || '', qr: totp.qr_code || '' };
  }

  // Step two: prove the app holds the secret. A correct code also lifts this
  // session to aal2, so an admin can write at once.
  async function confirmTotp(factorId, code) {
    if (!enabled || !api) throw new Error(NOT_SET_UP);
    const s = await ensureSession();
    if (!s) throw new Error('Sign in first.');
    const digits = String(code || '').replace(/\D/g, '');
    if (digits.length !== 6) throw new Error('Enter the 6-digit code.');
    try {
      const ch = await api.challengeTotp(s.accessToken, factorId);
      const next = asSession(await api.verifyTotp(s.accessToken, factorId, ch.id, digits));
      next.aal = 'aal2';
      writeSession(next);
      setStatus('signed-in');
      return next.user;
    } catch (e) {
      throw authError(e);
    }
  }

  async function removeTotp(factorId) {
    if (!enabled || !api) throw new Error(NOT_SET_UP);
    const s = await ensureSession();
    if (!s) throw new Error('Sign in first.');
    try { await api.unenrollTotp(s.accessToken, factorId); }
    catch (e) { throw authError(e); }
    return true;
  }

  async function adminData() {
    if (!enabled || !api) throw new Error(NOT_SET_UP);
    const s = await ensureSession();
    if (!s) throw new Error('Sign in first.');
    const accounts = (await api.accounts(s.accessToken).catch((e) => { throw adminError(e); })) || [];
    const members = (await api.members(s.accessToken).catch((e) => { throw adminError(e); })) || [];
    return { accounts, members };
  }

  async function createAccount(row) {
    const s = await ensureSession();
    if (!s) throw new Error('Sign in first.');
    try { return await api.createAccount(s.accessToken, row); }
    catch (e) { throw adminError(e); }
  }

  async function updateAccount(id, patch) {
    const s = await ensureSession();
    if (!s) throw new Error('Sign in first.');
    try { return await api.updateAccount(s.accessToken, id, patch); }
    catch (e) { throw adminError(e); }
  }

  async function updateMember(userId, patch) {
    const s = await ensureSession();
    if (!s) throw new Error('Sign in first.');
    try { return await api.updateMember(s.accessToken, userId, patch); }
    catch (e) { throw adminError(e); }
  }

  function loadWorking() {
    return loadFarmWithBackup(storage);
  }

  function saveWorking(tanks, activeId) {
    return saveFarm(storage, tanks, activeId);
  }

  function backupWorking(tanks, activeId) {
    return saveBackup(storage, tanks, activeId);
  }

  return {
    enabled,
    currentUser,
    signUp,
    signIn,
    signOut,
    list,
    refresh,
    load,
    save,
    remove,
    mergeLocal,
    loadLicence,
    getLicence,
    canSync,
    verifyMfa,
    hasPendingMfa,
    listTotp,
    startTotp,
    confirmTotp,
    removeTotp,
    adminData,
    createAccount,
    updateAccount,
    updateMember,
    loadWorking,
    saveWorking,
    backupWorking,
    onStatus,
    localProjects,
    localCount,
    currentProjectId,
    setCurrentProjectId,
  };
}

export const store = createStore();
