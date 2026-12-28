-- The admin_users table and the first master admin are created in the dashboard.
alter table public.admin_users enable row level security;

alter table public.admin_users
  alter column name set not null,
  alter column role set not null,
  add constraint admin_users_role_check check (role in ('admin', 'master_admin')),
  add constraint admin_users_auth_user_fk foreign key (id) references auth.users(id) on delete cascade;

create policy "Admins can read their own role"
  on public.admin_users for select to authenticated
  using ((select auth.uid()) = id);

-- No client-side insert, update or delete policy: changes go through the Edge Function.
