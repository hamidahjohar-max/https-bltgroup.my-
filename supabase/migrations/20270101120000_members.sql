begin;

create sequence public.member_number_seq;

create table public.members (
  id uuid primary key default gen_random_uuid(),
  member_no text not null check (length(btrim(member_no)) between 1 and 50),
  name text not null check (length(btrim(name)) between 1 and 150),
  identity_no text not null check (length(btrim(identity_no)) between 1 and 50),
  phone text not null default '' check (length(phone) <= 50),
  email text not null default '' check (length(email) <= 254),
  bank text not null default '' check (length(bank) <= 100),
  account_no text not null default '' check (length(account_no) <= 80),
  account_type text not null default '' check (account_type in ('', 'SIMPANAN', 'SEMASA', 'BERSAMA')),
  heir_name text not null default '' check (length(heir_name) <= 150),
  heir_identity_no text not null default '' check (length(heir_identity_no) <= 50),
  heir_phone text not null default '' check (length(heir_phone) <= 50),
  status text not null default 'AKTIF' check (status in ('AKTIF', 'ARWAH')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(regexp_replace(identity_no, '[^a-zA-Z0-9]', '', 'g')) > 0)
);
create unique index members_member_no_unique on public.members (lower(btrim(member_no)));
create unique index members_identity_no_unique on public.members
  (lower(regexp_replace(identity_no, '[^a-zA-Z0-9]', '', 'g')));

create table public.member_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('list', 'view', 'create', 'update')),
  member_id uuid,
  created_at timestamptz not null default now()
);
alter table public.members enable row level security;
alter table public.member_audit enable row level security;
revoke all on public.members, public.member_audit from public, anon, authenticated;
revoke all on sequence public.member_number_seq from public, anon, authenticated;

create function public.admin_members_ready()
returns boolean language sql stable set search_path = '' as $$ select true $$;
revoke all on function public.admin_members_ready() from public, anon, authenticated;
grant execute on function public.admin_members_ready() to service_role;

create function public.manage_members(p_action text, p_actor_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_id uuid;
  v_no text;
  v_next bigint;
  v_result jsonb;
  v_offset integer;
begin
  select role into v_role from public.admin_users where id = p_actor_id;
  if v_role is null or v_role not in
    ('master_admin', 'super_admin', 'campaign_admin', 'data_admin', 'finance_controller') then
    raise exception using errcode = '42501', message = 'MEMBER_ACCESS_REQUIRED';
  end if;
  if p_action = 'list' then
    v_offset := coalesce((p_payload->>'offset')::integer, 0);
    if v_offset < 0 or v_offset > 1000000 or length(coalesce(p_payload->>'search', '')) > 150 then
      raise exception using errcode = '22023', message = 'INVALID_SEARCH';
    end if;
    select coalesce(jsonb_agg(to_jsonb(item) order by lower(item.name), item.id), '[]'::jsonb) into v_result
    from (
      select id, member_no, name, identity_no, phone, bank, status
      from public.members
      where coalesce(p_payload->>'search', '') = ''
        or position(lower(p_payload->>'search') in lower(name)) > 0
        or position(lower(p_payload->>'search') in lower(identity_no)) > 0
        or position(lower(p_payload->>'search') in lower(member_no)) > 0
      order by lower(name), id
      limit 51 offset v_offset
    ) item;
    insert into public.member_audit(actor_id, action) values (p_actor_id, 'list');
    return v_result;
  end if;

  if p_action = 'get' then
    v_id := (p_payload->>'id')::uuid;
    select to_jsonb(m) into v_result from public.members m where id = v_id;
    if not found then raise exception using errcode = 'P0002', message = 'MEMBER_NOT_FOUND'; end if;
    insert into public.member_audit(actor_id, action, member_id) values (p_actor_id, 'view', v_id);
    return v_result;
  end if;

  if p_action <> 'save' then
    raise exception using errcode = '22023', message = 'UNKNOWN_ACTION';
  end if;
  if v_role not in ('master_admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'MEMBER_EDIT_ROLE_REQUIRED';
  end if;
  if p_payload ? 'id' then
    v_id := (p_payload->>'id')::uuid;
    v_no := nullif(btrim(p_payload->>'member_no'), '');
    update public.members set
      member_no = v_no, name = btrim(p_payload->>'name'), identity_no = btrim(p_payload->>'identity_no'),
      phone = coalesce(p_payload->>'phone', ''), email = coalesce(p_payload->>'email', ''),
      bank = coalesce(p_payload->>'bank', ''), account_no = coalesce(p_payload->>'account_no', ''),
      account_type = coalesce(p_payload->>'account_type', ''),
      heir_name = coalesce(p_payload->>'heir_name', ''), heir_identity_no = coalesce(p_payload->>'heir_identity_no', ''),
      heir_phone = coalesce(p_payload->>'heir_phone', ''), status = p_payload->>'status', updated_at = now()
    where id = v_id;
    if not found then raise exception using errcode = 'P0002', message = 'MEMBER_NOT_FOUND'; end if;
    insert into public.member_audit(actor_id, action, member_id) values (p_actor_id, 'update', v_id);
  else
    v_no := nullif(btrim(p_payload->>'member_no'), '');
    if v_no is null then
      loop
        v_next := nextval('public.member_number_seq');
        v_no := 'BLJ-' || lpad(v_next::text, greatest(4, length(v_next::text)), '0');
        exit when not exists (select 1 from public.members where lower(member_no) = lower(v_no));
      end loop;
    end if;
    insert into public.members (
      member_no, name, identity_no, phone, email, bank, account_no, account_type,
      heir_name, heir_identity_no, heir_phone, status
    ) values (
      v_no, btrim(p_payload->>'name'), btrim(p_payload->>'identity_no'),
      coalesce(p_payload->>'phone', ''), coalesce(p_payload->>'email', ''), coalesce(p_payload->>'bank', ''),
      coalesce(p_payload->>'account_no', ''), coalesce(p_payload->>'account_type', ''),
      coalesce(p_payload->>'heir_name', ''), coalesce(p_payload->>'heir_identity_no', ''),
      coalesce(p_payload->>'heir_phone', ''), p_payload->>'status'
    ) returning id into v_id;
    insert into public.member_audit(actor_id, action, member_id) values (p_actor_id, 'create', v_id);
  end if;
  return jsonb_build_object('id', v_id, 'member_no', v_no);
end;
$$;
revoke all on function public.manage_members(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.manage_members(text, uuid, jsonb) to service_role;

commit;
