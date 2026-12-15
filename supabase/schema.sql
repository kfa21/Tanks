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

-- ------------------------------------------------------------- bootstrap

-- After Farhan Kazi signs up, run this line once to make his own row admin:
--   update public.members set role = 'admin' where email = 'farhan@example.com';
-- An admin must pass 2FA (aal2) before any account or member write is accepted.
