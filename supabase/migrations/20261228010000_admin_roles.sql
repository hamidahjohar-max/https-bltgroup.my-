-- Apply after verifying existing roles and backups. The legacy "admin" role
-- remains until the master admin assigns each account a new role.
begin;

lock table public.admin_users in access exclusive mode;

do $$
begin
  if (select count(*) from public.admin_users where role = 'master_admin') <> 1 then
    raise exception 'Exactly one existing master admin is required';
  end if;
  if exists (select 1 from public.admin_users where role not in ('master_admin', 'admin')) then
    raise exception 'Review unexpected existing admin roles before migration';
  end if;
end;
$$;

alter table public.admin_users drop constraint if exists admin_users_role_check;
alter table public.admin_users add constraint admin_users_role_check
  check (role in ('master_admin', 'admin', 'super_admin', 'campaign_admin', 'data_admin', 'finance_controller'));

create table public.admin_role_limits (
  role text primary key,
  max_count integer not null check (max_count > 0),
  assigned_count integer not null check (assigned_count between 0 and max_count)
);
alter table public.admin_role_limits enable row level security;
revoke all on public.admin_role_limits from public, anon, authenticated;
insert into public.admin_role_limits (role, max_count, assigned_count) values
  ('master_admin', 1, 1),
  ('super_admin', 4, 0),
  ('campaign_admin', 1, 0),
  ('data_admin', 5, 0),
  ('finance_controller', 2, 0);

create or replace function public.enforce_admin_role_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_role text;
  new_role text;
begin
  if tg_op <> 'INSERT' then old_role := old.role; end if;
  if tg_op <> 'DELETE' then new_role := new.role; end if;
  if old_role is not distinct from new_role then return null; end if;

  -- Lock both counters in a stable order; concurrent updates cannot exceed a quota.
  perform 1 from public.admin_role_limits
    where role in (old_role, new_role) order by role for update;
  if old_role is not null and old_role <> 'admin' then
    update public.admin_role_limits set assigned_count = assigned_count - 1 where role = old_role;
    if not found then raise exception 'Missing role counter'; end if;
  end if;
  if new_role is not null and new_role <> 'admin' then
    update public.admin_role_limits set assigned_count = assigned_count + 1
      where role = new_role and assigned_count < max_count;
    if not found then
      raise exception using errcode = '23514', message = 'ADMIN_ROLE_LIMIT_REACHED';
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.enforce_admin_role_limit() from public, anon, authenticated;

drop trigger if exists enforce_admin_role_limit on public.admin_users;
create trigger enforce_admin_role_limit
  after insert or update of role or delete on public.admin_users
  for each row execute function public.enforce_admin_role_limit();

create or replace function public.admin_roles_ready()
returns boolean
language sql
stable
set search_path = ''
as $$ select true $$;
revoke all on function public.admin_roles_ready() from public, anon, authenticated;
grant execute on function public.admin_roles_ready() to service_role;

commit;
