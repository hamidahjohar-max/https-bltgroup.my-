begin;

create table public.catalog_payers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index catalog_payers_name_unique on public.catalog_payers (lower(name));
insert into public.catalog_payers (name) values
  ('RBO / TA'),
  ('VVIP'),
  ('RBO'),
  ('BILLION');

create table public.catalog_plans (
  id uuid primary key default gen_random_uuid(),
  payer_id uuid not null references public.catalog_payers(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 150),
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, payer_id),
  check (starts_on is null or ends_on is null or ends_on >= starts_on)
);
create unique index catalog_plans_name_unique on public.catalog_plans (payer_id, lower(name));

create table public.reward_plans (
  id uuid primary key default gen_random_uuid(),
  payer_id uuid not null references public.catalog_payers(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 150),
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, payer_id),
  check (starts_on is null or ends_on is null or ends_on >= starts_on)
);
create unique index reward_plans_name_unique on public.reward_plans (payer_id, lower(name));

create table public.reward_plan_catalog_plans (
  reward_plan_id uuid not null,
  catalog_plan_id uuid not null,
  payer_id uuid not null,
  primary key (reward_plan_id, catalog_plan_id),
  foreign key (reward_plan_id, payer_id)
    references public.reward_plans(id, payer_id) on delete cascade,
  foreign key (catalog_plan_id, payer_id)
    references public.catalog_plans(id, payer_id) on delete restrict
);

create table public.admin_catalog_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('create', 'update')),
  entity text not null check (entity in ('payer', 'catalog_plan', 'reward_plan')),
  entity_id uuid not null,
  record_name text not null,
  created_at timestamptz not null default now()
);

alter table public.catalog_payers enable row level security;
alter table public.catalog_plans enable row level security;
alter table public.reward_plans enable row level security;
alter table public.reward_plan_catalog_plans enable row level security;
alter table public.admin_catalog_audit enable row level security;
revoke all on public.catalog_payers, public.catalog_plans, public.reward_plans,
  public.reward_plan_catalog_plans, public.admin_catalog_audit from public, anon, authenticated;
grant all on public.catalog_payers, public.catalog_plans, public.reward_plans,
  public.reward_plan_catalog_plans, public.admin_catalog_audit to service_role;

create or replace function public.admin_catalog_ready()
returns boolean
language sql
stable
set search_path = ''
as $$ select true $$;
revoke all on function public.admin_catalog_ready() from public, anon, authenticated;
grant execute on function public.admin_catalog_ready() to service_role;

create or replace function public.manage_catalog_record(p_action text, p_payload jsonb, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_payer_id uuid;
  v_name text;
  v_starts_on date;
  v_ends_on date;
  v_link_count integer;
  v_unique_link_count integer;
  v_entity text;
  v_operation text;
begin
  v_name := nullif(btrim(p_payload->>'name'), '');
  if v_name is null or length(v_name) > 150 then
    raise exception using errcode = '22023', message = 'INVALID_NAME';
  end if;

  if p_action = 'save-payer' then
    v_entity := 'payer';
    if length(v_name) > 100 then
      raise exception using errcode = '22023', message = 'INVALID_NAME';
    end if;
    if nullif(p_payload->>'id', '') is null then
      v_operation := 'create';
      insert into public.catalog_payers (name) values (v_name) returning id into v_id;
    else
      v_operation := 'update';
      update public.catalog_payers set name = v_name, updated_at = now()
        where id = (p_payload->>'id')::uuid returning id into v_id;
      if not found then raise exception using errcode = 'P0002', message = 'RECORD_NOT_FOUND'; end if;
    end if;
    insert into public.admin_catalog_audit (actor_id, action, entity, entity_id, record_name)
      values (p_actor_id, v_operation, v_entity, v_id, v_name);
    return jsonb_build_object('id', v_id);
  end if;

  if p_action not in ('save-catalog-plan', 'save-reward-plan') then
    raise exception using errcode = '22023', message = 'UNKNOWN_ACTION';
  end if;
  v_payer_id := (p_payload->>'payerId')::uuid;
  v_starts_on := nullif(p_payload->>'startsOn', '')::date;
  v_ends_on := nullif(p_payload->>'endsOn', '')::date;
  if v_starts_on is not null and v_ends_on is not null and v_ends_on < v_starts_on then
    raise exception using errcode = '22023', message = 'INVALID_DATE_RANGE';
  end if;

  if p_action = 'save-catalog-plan' then
    v_entity := 'catalog_plan';
    if nullif(p_payload->>'id', '') is null then
      v_operation := 'create';
      insert into public.catalog_plans (payer_id, name, starts_on, ends_on)
        values (v_payer_id, v_name, v_starts_on, v_ends_on) returning id into v_id;
    else
      v_operation := 'update';
      update public.catalog_plans set payer_id = v_payer_id, name = v_name,
        starts_on = v_starts_on, ends_on = v_ends_on, updated_at = now()
        where id = (p_payload->>'id')::uuid returning id into v_id;
      if not found then raise exception using errcode = 'P0002', message = 'RECORD_NOT_FOUND'; end if;
    end if;
    insert into public.admin_catalog_audit (actor_id, action, entity, entity_id, record_name)
      values (p_actor_id, v_operation, v_entity, v_id, v_name);
    return jsonb_build_object('id', v_id);
  end if;

  if jsonb_typeof(coalesce(p_payload->'catalogPlanIds', '[]'::jsonb)) <> 'array' then
    raise exception using errcode = '22023', message = 'INVALID_CATALOG_PLANS';
  end if;
  select count(*), count(distinct value)
    into v_link_count, v_unique_link_count
    from jsonb_array_elements_text(coalesce(p_payload->'catalogPlanIds', '[]'::jsonb)) as ids(value);
  if v_link_count > 100 or v_link_count <> v_unique_link_count then
    raise exception using errcode = '22023', message = 'INVALID_CATALOG_PLANS';
  end if;

  v_entity := 'reward_plan';
  if nullif(p_payload->>'id', '') is null then
    v_operation := 'create';
    insert into public.reward_plans (payer_id, name, starts_on, ends_on)
      values (v_payer_id, v_name, v_starts_on, v_ends_on) returning id into v_id;
  else
    v_operation := 'update';
    v_id := (p_payload->>'id')::uuid;
    delete from public.reward_plan_catalog_plans where reward_plan_id = v_id;
    update public.reward_plans set payer_id = v_payer_id, name = v_name,
      starts_on = v_starts_on, ends_on = v_ends_on, updated_at = now()
      where id = v_id returning id into v_id;
    if not found then raise exception using errcode = 'P0002', message = 'RECORD_NOT_FOUND'; end if;
  end if;
  delete from public.reward_plan_catalog_plans where reward_plan_id = v_id;
  insert into public.reward_plan_catalog_plans (reward_plan_id, catalog_plan_id, payer_id)
    select v_id, value::uuid, v_payer_id
      from jsonb_array_elements_text(coalesce(p_payload->'catalogPlanIds', '[]'::jsonb)) as ids(value);
  insert into public.admin_catalog_audit (actor_id, action, entity, entity_id, record_name)
    values (p_actor_id, v_operation, v_entity, v_id, v_name);
  return jsonb_build_object('id', v_id);
end;
$$;
revoke all on function public.manage_catalog_record(text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.manage_catalog_record(text, jsonb, uuid) to service_role;

commit;
