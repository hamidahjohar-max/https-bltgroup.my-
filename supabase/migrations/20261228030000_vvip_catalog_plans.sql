begin;

do $$
begin
  if (select count(*) from public.catalog_payers where name = 'VVIP') <> 1 then
    raise exception 'Expected exactly one VVIP payer';
  end if;
end;
$$;

insert into public.catalog_plans (payer_id, name)
select payer.id, plans.name
from public.catalog_payers as payer
cross join (values ('TA'), ('TS'), ('TJ'), ('LBO'), ('TZ')) as plans(name)
where payer.name = 'VVIP'
on conflict do nothing;

commit;
