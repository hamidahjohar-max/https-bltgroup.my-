\set ON_ERROR_STOP on

insert into auth.users(id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
insert into public.admin_users(id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'master_admin'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'finance_controller'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'admin');

do $$
declare
  v_result jsonb;
  v_id uuid;
begin
  v_result := public.manage_members('save', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    '{"member_no":"BLJ-0001","name":"First","identity_no":"000-123","status":"AKTIF"}');
  v_result := public.manage_members('save', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    '{"member_no":"","name":"Second","identity_no":"000-456","account_no":"000010","status":"ARWAH"}');
  if v_result->>'member_no' <> 'BLJ-0002' then raise exception 'Automatic ID failed'; end if;
  v_id := (v_result->>'id')::uuid;
  v_result := public.manage_members('get', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    jsonb_build_object('id', v_id));
  if v_result->>'account_no' <> '000010' or v_result->>'status' <> 'ARWAH' then
    raise exception 'Member details not preserved';
  end if;
  v_result := public.manage_members('list', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    '{"search":"Second","offset":0}');
  if jsonb_array_length(v_result) <> 1 or v_result->0 ? 'account_no' then
    raise exception 'List search or data minimization failed';
  end if;
  perform public.manage_members('save', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    jsonb_build_object('id', v_id, 'member_no', 'BLJ-0002', 'name', 'Updated',
      'identity_no', '000-456', 'account_no', '000099', 'status', 'ARWAH'));
  v_result := public.manage_members('get', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    jsonb_build_object('id', v_id));
  if v_result->>'account_no' <> '000099' or v_result->>'name' <> 'Updated' then
    raise exception 'Member update failed';
  end if;
  begin
    perform public.manage_members('save', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      '{"name":"Denied","identity_no":"300","status":"AKTIF"}');
    raise exception 'Finance was able to save';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.manage_members('list', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      '{"search":"","offset":0}');
    raise exception 'Legacy role was able to list';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.manage_members('save', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '{"name":"Duplicate","identity_no":"000123","status":"AKTIF"}');
    raise exception 'Duplicate identity was accepted';
  exception when unique_violation then null;
  end;
  if (select count(*) from public.member_audit) <> 6 then
    raise exception 'Audit count incorrect';
  end if;
end;
$$;

set role authenticated;
do $$
begin
  begin
    perform * from public.members;
    raise exception 'Authenticated user was able to read table';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.manage_members('list', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '{"search":"","offset":0}');
    raise exception 'Authenticated user was able to call privileged RPC';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
