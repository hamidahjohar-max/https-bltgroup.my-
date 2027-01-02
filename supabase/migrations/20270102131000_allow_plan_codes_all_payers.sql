begin;

drop trigger if exists catalog_plan_code_requires_rbo_payer on public.catalog_plans;
drop function if exists public.require_rbo_plan_code_payer();

commit;
