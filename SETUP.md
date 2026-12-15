# Cloud save, accounts and 2FA with Supabase

TankForge works fully offline with no account and no setup. Saved projects live in
the browser on this machine. This guide adds an optional account so the same saved
projects appear on another PC, plus a licence and account table, an admin role and
two-factor sign-in.

The app holds only the **publishable** key, which is safe in a browser. Never put a
service or secret key in this app or in a script.

This is what was set up in the Supabase dashboard for the current build.

## 1. Create the project

1. Create an account and a project at <https://supabase.com>.
2. Wait for the database to finish provisioning.

## 2. Create the projects table and its access rule

Open **SQL Editor** in the Supabase dashboard, paste this, and run it (once is
enough; it is the table the app already uses):

```sql
create table public.projects (
  id uuid primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  name text not null,
  doc jsonb not null,
  updated_at timestamptz not null default now(),
  revision integer not null default 1
);

alter table public.projects enable row level security;

create policy "own projects"
  on public.projects
  for all
  using (owner = auth.uid())
  with check (owner = auth.uid());

create index projects_owner_updated_idx
  on public.projects (owner, updated_at desc);

grant select, insert, update, delete on public.projects to authenticated;
```

The grant is needed. Without it, a signed-in user gets "permission denied" even
though the policy is correct.

Row level security is what stops one customer from reading or writing another
customer's row. Do not disable it.

## 3. Create the accounts, members and 2FA rules

This is `supabase/schema.sql` in the repo. Paste the whole file into the SQL
Editor and run it. You can run it again at any time: every statement is safe to
repeat. It does not touch `public.projects`.

```sql
-- TankForge: licence and account tables, roles and 2FA rules.
--
-- Run this whole file once in the Supabase dashboard SQL Editor.
-- You can run it again: every statement is safe to repeat.
-- It never creates, changes or drops public.projects.

-- ---------------------------------------------------------------- tables

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plan text not null default 'trial' check (plan in ('trial', 'pilot', 'pro')),
  status text not null default 'active' check (status in ('active', 'past_due', 'suspended', 'cancelled')),
  seats int not null default 1 check (seats between 1 and 500),
  trial_ends_at timestamptz,
  paid_until timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  role text not null default 'client' check (role in ('client', 'admin')),
  email text,
  created_at timestamptz not null default now()
);

create index if not exists members_account_idx on public.members (account_id);

-- ------------------------------------------------------------ updated_at

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists accounts_touch_updated_at on public.accounts;
create trigger accounts_touch_updated_at
  before update on public.accounts
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------- new user gets an account

-- One way only: every new auth user gets a fresh account row and a client
-- member row, so no one is ever left without one. A person who should share
-- an account is moved to it by an admin.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_account uuid;
begin
  -- A member row may already exist for this user (for example a retried sign-up).
  if exists (select 1 from public.members m where m.user_id = new.id) then
    return new;
  end if;
  insert into public.accounts (name) values (coalesce(new.email, 'New account'))
    returning id into new_account;
  insert into public.members (user_id, account_id, role, email)
    values (new.id, new_account, 'client', new.email)
    on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users who signed up before this file ran also get an account.
do $$
declare
  u record;
  new_account uuid;
begin
  for u in select id, email from auth.users loop
    if not exists (select 1 from public.members m where m.user_id = u.id) then
      insert into public.accounts (name) values (coalesce(u.email, 'Account'))
        returning id into new_account;
      insert into public.members (user_id, account_id, role, email)
        values (u.id, new_account, 'client', u.email);
    end if;
  end loop;
end;
$$;

-- ------------------------------------------------------ helper functions

create or replace function public.my_account_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select m.account_id from public.members m where m.user_id = auth.uid() limit 1;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.members m
    where m.user_id = auth.uid() and m.role = 'admin'
  );
$$;

revoke all on function public.my_account_id() from public;
revoke all on function public.my_account_id() from anon;
revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.my_account_id() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- ------------------------------------------------------------ write guards

-- Row level security already stops a client from changing a row, but it does
-- it by hiding the row: PostgREST then answers "0 rows changed" (200), which
-- looks like success. These guards are statement triggers, so they run even
-- when no row matches, and refuse with HTTP 403. They also stop an admin from
-- a browser tab that has not passed the second factor: an admin write needs
-- aal2. When auth.uid() is null the writer is the database itself (the sign-up
-- trigger above), so the guard stays out of the way.
create or replace function public.guard_account_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Only an admin can change accounts' using errcode = 'insufficient_privilege';
  end if;
  if auth.uid() is not null and public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'An admin must pass 2FA before a change' using errcode = 'insufficient_privilege';
  end if;
  return null;
end;
$$;

create or replace function public.guard_member_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Only an admin can change members' using errcode = 'insufficient_privilege';
  end if;
  if auth.uid() is not null and public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'An admin must pass 2FA before a change' using errcode = 'insufficient_privilege';
  end if;
  return null;
end;
$$;

drop trigger if exists accounts_guard_write on public.accounts;
create trigger accounts_guard_write
  before insert or update or delete on public.accounts
  for each statement execute function public.guard_account_write();

drop trigger if exists members_guard_write on public.members;
create trigger members_guard_write
  before insert or update or delete on public.members
  for each statement execute function public.guard_member_write();

revoke all on function public.guard_account_write() from public;
revoke all on function public.guard_member_write() from public;
grant execute on function public.guard_account_write() to authenticated;
grant execute on function public.guard_member_write() to authenticated;

-- ------------------------------------------------------- row level security

alter table public.accounts enable row level security;
alter table public.members enable row level security;

revoke all on table public.accounts from anon;
revoke all on table public.members from anon;
grant select, insert, update, delete on table public.accounts to authenticated;
grant select, insert, update, delete on table public.members to authenticated;

-- accounts: an admin reads and writes every row. A client reads only the row
-- of the account they belong to, and cannot write any row.
drop policy if exists "accounts admin all" on public.accounts;
create policy "accounts admin all"
  on public.accounts
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "accounts own read" on public.accounts;
create policy "accounts own read"
  on public.accounts
  for select
  to authenticated
  using (id = public.my_account_id());

-- members: an admin reads and writes every row. A client reads only their own
-- member row, so they can see their role but cannot change it.
drop policy if exists "members admin all" on public.members;
create policy "members admin all"
  on public.members
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "members own read" on public.members;
create policy "members own read"
  on public.members
  for select
  to authenticated
  using (user_id = auth.uid());

-- Admin writes need the second factor. Restrictive policies can only remove
-- access, so a client is unaffected and an admin without aal2 is refused.
-- They cover writes only: an admin can still read the lists before the code.
drop policy if exists "accounts admin insert needs aal2" on public.accounts;
create policy "accounts admin insert needs aal2"
  on public.accounts
  as restrictive
  for insert
  to authenticated
  with check (not public.is_admin() or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists "accounts admin update needs aal2" on public.accounts;
create policy "accounts admin update needs aal2"
  on public.accounts
  as restrictive
  for update
  to authenticated
  using (not public.is_admin() or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
  with check (not public.is_admin() or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists "accounts admin delete needs aal2" on public.accounts;
create policy "accounts admin delete needs aal2"
  on public.accounts
  as restrictive
  for delete
  to authenticated
  using (not public.is_admin() or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists "members admin insert needs aal2" on public.members;
create policy "members admin insert needs aal2"
  on public.members
  as restrictive
  for insert
  to authenticated
  with check (not public.is_admin() or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists "members admin update needs aal2" on public.members;
create policy "members admin update needs aal2"
  on public.members
  as restrictive
  for update
  to authenticated
  using (not public.is_admin() or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
  with check (not public.is_admin() or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists "members admin delete needs aal2" on public.members;
create policy "members admin delete needs aal2"
  on public.members
  as restrictive
  for delete
  to authenticated
  using (not public.is_admin() or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');
```

`supabase/down.sql` removes all of it and never touches `public.projects`.

## 4. Make Farhan Kazi the admin

Farhan must sign up in the app first, so his user and his member row exist. Then
run this one line in the SQL Editor, with his real email:

```sql
update public.members set role = 'admin' where email = 'farhan@example.com';
```

Change `farhan@example.com` to the email he signed up with. Check it:

```sql
select email, role from public.members order by created_at;
```

After this his app shows an **Admin** tab. He must pass 2FA before a change is
accepted. If he turns 2FA off, the database refuses his writes, so turn it on
first (section 6).

## 5. Turn on email and password sign-in

1. **Authentication → Providers → Email**: turn it on.
2. **Authentication → Sign In / Providers → Email → Confirm email**: turn it **off**.
   The app sends no email. With confirmation off, sign-up returns a session at once.
3. No email template change is needed. The app does not use a code or a link.
4. **Authentication → URL Configuration**: set **Site URL** to the address where you
   open the app, for example `http://127.0.0.1:5173/` or your GitHub Pages address.

## 6. Turn on the authenticator app (TOTP)

1. **Authentication → Multi-Factor Auth**: turn **TOTP** on. It is free on every
   Supabase plan. New projects have it on already.
2. In the app, sign in, click **Account**, then **Turn on 2FA**. Scan the QR code
   with an authenticator app, or type the secret. Type the 6-digit code and click
   **Turn on**.
3. Add the same secret to a second device or app at once. Supabase has **no backup
   codes**: a lost phone means no sign-in. An admin can still reset it for a user
   from **Authentication → Users**.
4. At the next sign-in the app asks for the 6-digit code before it is usable.
   **Turn off 2FA** in the same panel turns it off again.

## 7. Put the two public values in the app

In **Project Settings → API Keys**, copy:

- **Project URL**
- **Publishable key** (`sb_publishable_…`)

Use the publishable key, not the legacy `anon` key. The legacy keys are retired in
early 2027. Then open `src/config.js` and fill both values:

```js
export const CONFIG = {
  supabaseUrl: 'https://YOUR-PROJECT.supabase.co',
  supabaseAnonKey: 'sb_publishable_YOUR-KEY',
};
```

Leave both values empty to keep the app local-only. Rebuild the Windows app after
a change to `src/config.js`:

```bash
bun run build:desktop
```

## 8. What the licence does in the app

After sign-in the app reads the member row and the account row. Cloud save and the
AI reader stop, and a short plain message shows the reason, when:

- the account status is not `active` (`past_due`, `suspended`, `cancelled`), or
- `paid_until` is in the past, or
- `trial_ends_at` is in the past.

View, edit on this machine and print keep working. The sidebar shows the plan and
status in one small line. An account with no end dates and status `active` is a
normal trial and everything works.

## 9. Use it

1. Open the app and click **Sign in**.
2. Enter your email and a password of at least 6 characters.
3. First time: click **Create account**. Later: click **Sign in**.
4. If you turned on 2FA, type the 6-digit code.
5. On the first sign-in on a machine that already has saved projects, choose
   **Keep both** or **Replace the cloud copy**.
6. **Save** writes the project here and to your account.

## Notes

- Errors appear in plain words, for example "Wrong email or password." and "That
  email is already registered. Sign in instead."
- Last write wins by saved time.
- The session token is kept in this browser's local storage, as in most web apps.
  The publishable key is public by design; the database rules protect the rows.
- Only saved projects use the cloud. The working copy and its backup stay local.
- To remove a test or old account, use **Authentication → Users**. To remove its
  licence rows, delete the account row: the member row goes with it.
  ```sql
  delete from public.accounts where name = 'the account name';
  ```
- Test rows from `scripts/live-test.js`: delete with
  ```sql
  delete from public.accounts where name like 'tankforge-test-%';
  ```
