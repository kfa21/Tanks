// Admin tab: accounts, plans and members. Plain HTML, no payment code.
// The database does the checking: every write here is refused unless the
// signed-in user is an admin who has passed their second factor.
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const day = (v) => (v ? String(v).slice(0, 10) : '—');
const dateValue = (v) => (v ? String(v).slice(0, 10) : '');

const PLANS = ['trial', 'pilot', 'pro'];
const STATUSES = ['active', 'past_due', 'suspended', 'cancelled'];

function planOptions(current) {
  return PLANS.map((p) => `<option value="${p}" ${p === current ? 'selected' : ''}>${p}</option>`).join('');
}

function statusOptions(current) {
  return STATUSES.map((s) => `<option value="${s}" ${s === current ? 'selected' : ''}>${s.replace('_', ' ')}</option>`).join('');
}

function accountOptions(accounts, current) {
  return accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === current ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
}

function editCard(accounts, edit) {
  const isNew = !edit.id;
  return `<section class="card admin-edit">
    <div class="card-head"><h3>${isNew ? 'New account' : 'Edit account'}</h3><span class="card-sub">No payment is taken here</span></div>
    <div class="card-body"><div class="farm-grid">
      <label class="field"><span>Name</span><input id="admName" type="text" value="${esc(edit.name || '')}" placeholder="Company or person"></label>
      <label class="field"><span>Plan</span><select id="admPlan">${planOptions(edit.plan || 'trial')}</select></label>
      <label class="field"><span>Status</span><select id="admStatus">${statusOptions(edit.status || 'active')}</select></label>
      <label class="field"><span>Seats</span><input id="admSeats" type="number" min="1" max="500" step="1" value="${esc(edit.seats == null ? 1 : edit.seats)}"></label>
      <label class="field"><span>Trial ends</span><input id="admTrial" type="date" value="${dateValue(edit.trial_ends_at)}"></label>
      <label class="field"><span>Paid until</span><input id="admPaid" type="date" value="${dateValue(edit.paid_until)}"></label>
      <label class="field admin-notes"><span>Note</span><input id="admNotes" type="text" value="${esc(edit.notes || '')}" placeholder="Optional"></label>
    </div>
    <div class="signin-actions admin-actions">
      <button class="btn accent" data-adm="save-account" data-id="${esc(edit.id || '')}">Save</button>
      <button class="btn" data-adm="cancel">Cancel</button>
    </div></div>
  </section>`;
}

function memberRows(accounts, members) {
  if (!members.length) return '<tr><td colspan="4">No members yet.</td></tr>';
  return members.map((m) => `<tr>
    <td>${esc(m.email || m.user_id)}</td>
    <td><select data-mrole="${esc(m.user_id)}">
      <option value="client" ${m.role === 'client' ? 'selected' : ''}>client</option>
      <option value="admin" ${m.role === 'admin' ? 'selected' : ''}>admin</option>
    </select></td>
    <td><select data-macct="${esc(m.user_id)}">${accountOptions(accounts, m.account_id)}</select></td>
    <td><button class="btn ghost adm-btn" data-adm="save-member" data-user="${esc(m.user_id)}">Save</button></td>
  </tr>`).join('');
}

export function adminHTML({ accounts = [], members = [], edit = null } = {}) {
  const count = (id) => members.filter((m) => m.account_id === id).length;
  const rows = accounts.length
    ? accounts.map((a) => `<tr>
      <td><b>${esc(a.name)}</b></td>
      <td>${esc(a.plan)}</td>
      <td>${esc(String(a.status).replace('_', ' '))}</td>
      <td>${esc(a.seats)}</td>
      <td>${esc(day(a.paid_until))}</td>
      <td>${count(a.id)}</td>
      <td><button class="btn ghost adm-btn" data-adm="edit" data-id="${esc(a.id)}">Edit</button></td>
    </tr>`).join('')
    : '<tr><td colspan="7">No accounts yet.</td></tr>';

  return `
  <div class="view-head"><div><h2>Admin</h2><p>Accounts, plans and members. A change is saved only after your 2FA code.</p></div>
    <div class="view-actions"><button class="btn accent" data-adm="new">New account</button><button class="btn" data-adm="reload">Refresh</button></div></div>
  ${edit ? editCard(accounts, edit) : ''}
  <section class="card">
    <div class="card-head"><h3>Accounts</h3><span class="card-sub">${accounts.length} total</span></div>
    <div class="card-body"><div class="tbl-wrap"><table>
      <thead><tr><th>Name</th><th>Plan</th><th>Status</th><th>Seats</th><th>Paid until</th><th>Members</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div></div>
  </section>
  <section class="card">
    <div class="card-head"><h3>Members</h3><span class="card-sub">Change a role, or move a member to another account</span></div>
    <div class="card-body"><div class="tbl-wrap"><table>
      <thead><tr><th>Email</th><th>Role</th><th>Account</th><th></th></tr></thead>
      <tbody>${memberRows(accounts, members)}</tbody>
    </table></div></div>
  </section>
  <p class="hint">An account with status other than active, or an end date in the past, is read-only in the app: cloud save and the AI reader stop, while view, local edits and print keep working.</p>`;
}

export function readAccountForm(doc) {
  const val = (id) => {
    const el = doc.getElementById(id);
    return el ? el.value : '';
  };
  const date = (v) => (v ? new Date(`${v}T23:59:59Z`).toISOString() : null);
  return {
    name: val('admName').trim() || 'Account',
    plan: val('admPlan') || 'trial',
    status: val('admStatus') || 'active',
    seats: Math.max(1, Math.min(500, Math.round(Number(val('admSeats')) || 1))),
    trial_ends_at: date(val('admTrial')),
    paid_until: date(val('admPaid')),
    notes: val('admNotes').trim() || null,
  };
}
