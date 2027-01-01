begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'member-purchase-receipts',
  'member-purchase-receipts',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
) on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table public.member_purchases (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete restrict,
  catalog_plan_id uuid not null,
  reference_no text not null check (length(btrim(reference_no)) between 1 and 80),
  amount numeric(20,2) not null check (amount > 0),
  purchase_date date not null,
  note text not null default '' check (length(note) <= 500),
  status text not null default 'AKTIF'
    check (status in ('AKTIF', 'BATAL', 'DIPERIKSA')),
  receipt_path text,
  receipt_name text not null default '',
  no_receipt boolean not null default false,
  actor_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint member_purchase_receipt_choice_check
    check ((no_receipt and receipt_path is null) or (not no_receipt and receipt_path is not null)),
  foreign key (catalog_plan_id)
    references public.catalog_plans(id) on delete restrict
);
create unique index member_purchases_reference_unique
  on public.member_purchases (lower(btrim(reference_no)));
create index member_purchases_member_idx on public.member_purchases(member_id, purchase_date desc);
create index member_purchases_plan_idx on public.member_purchases(catalog_plan_id, purchase_date desc);

create table public.member_purchase_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('create', 'update', 'status', 'view', 'list')),
  purchase_id uuid,
  reference_no text,
  created_at timestamptz not null default now()
);

alter table public.member_purchases enable row level security;
alter table public.member_purchase_audit enable row level security;
revoke all on public.member_purchases, public.member_purchase_audit
  from public, anon, authenticated;

create function public.admin_member_purchases_ready()
returns boolean language sql stable set search_path = '' as $$ select true $$;
revoke all on function public.admin_member_purchases_ready() from public, anon, authenticated;
grant execute on function public.admin_member_purchases_ready() to service_role;

create function public.manage_member_purchase(
  p_action text,
  p_actor_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_id uuid;
  v_result jsonb;
  v_member_id uuid;
  v_plan_id uuid;
begin
  select role into v_role from public.admin_users where id = p_actor_id;
  if v_role is null or v_role not in
    ('master_admin', 'super_admin', 'campaign_admin', 'data_admin', 'finance_controller') then
    raise exception using errcode = '42501', message = 'PURCHASE_ACCESS_REQUIRED';
  end if;

  if p_action = 'list' then
    if v_role not in ('master_admin', 'super_admin') then
      raise exception using errcode = '42501', message = 'PURCHASE_CHECK_ROLE_REQUIRED';
    end if;
    select coalesce(jsonb_agg(to_jsonb(p) order by p.purchase_date desc, p.created_at desc), '[]'::jsonb)
      into v_result
    from (
      select mp.id, mp.member_id, m.member_no, m.name as member_name,
        mp.catalog_plan_id, cp.name as plan_name, mp.reference_no, mp.amount,
        mp.purchase_date, mp.note, mp.status, mp.receipt_path, mp.receipt_name,
        mp.no_receipt, mp.created_at
      from public.member_purchases mp
      join public.members m on m.id = mp.member_id
      join public.catalog_plans cp on cp.id = mp.catalog_plan_id
      where (
        mp.reference_no ilike '%' || coalesce(p_payload->>'reference', '') || '%'
        or coalesce(p_payload->>'reference', '') = ''
      )
      order by mp.purchase_date desc, mp.created_at desc
      limit 51
    ) p;
    insert into public.member_purchase_audit(actor_id, action, reference_no)
      values (p_actor_id, 'list', nullif(p_payload->>'reference', ''));
    return v_result;
  end if;

  if p_action = 'get' then
    if v_role not in ('master_admin', 'super_admin') then
      raise exception using errcode = '42501', message = 'PURCHASE_CHECK_ROLE_REQUIRED';
    end if;
    v_id := nullif(p_payload->>'id', '')::uuid;
    select to_jsonb(p) into v_result
    from (
      select mp.id, mp.member_id, m.member_no, m.name as member_name,
        mp.catalog_plan_id, cp.name as plan_name, mp.reference_no, mp.amount,
        mp.purchase_date, mp.note, mp.status, mp.receipt_path, mp.receipt_name,
        mp.no_receipt, mp.created_at
      from public.member_purchases mp
      join public.members m on m.id = mp.member_id
      join public.catalog_plans cp on cp.id = mp.catalog_plan_id
      where mp.id = v_id
    ) p;
    if v_result is null then raise exception using errcode = 'P0002', message = 'PURCHASE_NOT_FOUND'; end if;
    insert into public.member_purchase_audit(actor_id, action, purchase_id, reference_no)
      select p_actor_id, 'view', mp.id, mp.reference_no
      from public.member_purchases mp where mp.id = v_id;
    return v_result;
  end if;

  if p_action = 'set-status' then
    if v_role not in ('master_admin', 'super_admin') then
      raise exception using errcode = '42501', message = 'PURCHASE_STATUS_ROLE_REQUIRED';
    end if;
    if p_payload->>'status' not in ('AKTIF', 'BATAL', 'DIPERIKSA') then
      raise exception using errcode = '22023', message = 'INVALID_PURCHASE_STATUS';
    end if;
    v_id := nullif(p_payload->>'id', '')::uuid;
    update public.member_purchases
      set status = p_payload->>'status', updated_at = now()
      where id = v_id
      returning id into v_id;
    if not found then raise exception using errcode = 'P0002', message = 'PURCHASE_NOT_FOUND'; end if;
    insert into public.member_purchase_audit(actor_id, action, purchase_id, reference_no)
      select p_actor_id, 'status', mp.id, mp.reference_no
      from public.member_purchases mp where mp.id = v_id;
    return jsonb_build_object('id', v_id);
  end if;

  if p_action not in ('create', 'update') then
    raise exception using errcode = '22023', message = 'UNKNOWN_ACTION';
  end if;
  if v_role not in ('master_admin', 'super_admin', 'campaign_admin', 'data_admin') then
    raise exception using errcode = '42501', message = 'PURCHASE_EDIT_ROLE_REQUIRED';
  end if;

  v_member_id := nullif(p_payload->>'member_id', '')::uuid;
  v_plan_id := nullif(p_payload->>'catalog_plan_id', '')::uuid;
  if v_member_id is null or v_plan_id is null or
     nullif(p_payload->>'reference_no', '') is null or
     nullif(p_payload->>'amount', '') is null or
     nullif(p_payload->>'purchase_date', '') is null or
     length(coalesce(p_payload->>'note', '')) > 500 then
    raise exception using errcode = '22023', message = 'INVALID_PURCHASE';
  end if;
  if coalesce(p_payload->>'no_receipt', 'false') = 'true'
     and v_role not in ('master_admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'NO_RECEIPT_ROLE_REQUIRED';
  end if;
  if p_action = 'create'
     and coalesce(p_payload->>'status', 'AKTIF') <> 'AKTIF'
     and v_role not in ('master_admin', 'super_admin') then
    raise exception using errcode = '42501', message = 'PURCHASE_STATUS_ROLE_REQUIRED';
  end if;
  if not exists (select 1 from public.members where id = v_member_id) then
    raise exception using errcode = '23503', message = 'MEMBER_NOT_FOUND';
  end if;
  if not exists (select 1 from public.catalog_plans where id = v_plan_id) then
    raise exception using errcode = '23503', message = 'PLAN_NOT_FOUND';
  end if;

  if p_action = 'create' then
    insert into public.member_purchases (
      member_id, catalog_plan_id, reference_no, amount, purchase_date, note,
      status, receipt_path, receipt_name, no_receipt, actor_id
    ) values (
      v_member_id, v_plan_id, btrim(p_payload->>'reference_no'),
      (p_payload->>'amount')::numeric, (p_payload->>'purchase_date')::date,
      coalesce(p_payload->>'note', ''),
      coalesce(p_payload->>'status', 'AKTIF'),
      nullif(p_payload->>'receipt_path', ''),
      coalesce(p_payload->>'receipt_name', ''),
      coalesce((p_payload->>'no_receipt')::boolean, false),
      p_actor_id
    ) returning id into v_id;
    insert into public.member_purchase_audit(actor_id, action, purchase_id, reference_no)
      values (p_actor_id, 'create', v_id, btrim(p_payload->>'reference_no'));
  else
    v_id := nullif(p_payload->>'id', '')::uuid;
    update public.member_purchases set
      member_id = v_member_id,
      catalog_plan_id = v_plan_id,
      reference_no = btrim(p_payload->>'reference_no'),
      amount = (p_payload->>'amount')::numeric,
      purchase_date = (p_payload->>'purchase_date')::date,
      note = coalesce(p_payload->>'note', ''),
      receipt_path = nullif(p_payload->>'receipt_path', ''),
      receipt_name = coalesce(p_payload->>'receipt_name', ''),
      no_receipt = coalesce((p_payload->>'no_receipt')::boolean, false),
      updated_at = now()
    where id = v_id
    returning id into v_id;
    if not found then raise exception using errcode = 'P0002', message = 'PURCHASE_NOT_FOUND'; end if;
    insert into public.member_purchase_audit(actor_id, action, purchase_id, reference_no)
      values (p_actor_id, 'update', v_id, btrim(p_payload->>'reference_no'));
  end if;
  return jsonb_build_object('id', v_id);
end;
$$;
revoke all on function public.manage_member_purchase(text, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.manage_member_purchase(text, uuid, jsonb)
  to service_role;

commit;
