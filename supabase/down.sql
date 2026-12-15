-- Reverse of supabase/schema.sql. Run it in the SQL Editor to remove the
-- licence and account tables. It never touches public.projects.

drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists accounts_touch_updated_at on public.accounts;
drop trigger if exists accounts_guard_write on public.accounts;
drop trigger if exists members_guard_write on public.members;

-- Policies go away with their tables.
drop table if exists public.members;
drop table if exists public.accounts;

drop function if exists public.guard_member_write();
drop function if exists public.guard_account_write();
drop function if exists public.handle_new_user();
drop function if exists public.is_admin();
drop function if exists public.my_account_id();
drop function if exists public.touch_updated_at();
