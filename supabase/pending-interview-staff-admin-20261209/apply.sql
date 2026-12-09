-- 待核准：面試後台「後台名單」管理（只有處長簡為倢可以加人／移除）（共用 Supabase xpbownhiedurytlyqszu）
-- 前提：已套用 pending-interview-admin-auth-20261208（xinghong_board_staff 表、xinghong_staff_ok 已存在）
-- 可重複執行。不改任何既有函式本體，只新增：
--   1) helper xinghong_staff_owner_id(p_token)：token 有效、帳號為 active 的簡為倢、且在名單內 → 回 user_id，否則 null
--   2) 四支帶 p_token 的 RPC：xinghong_staff_list / _search / _add / _remove
-- 還原：rollback.sql（只 drop 這 5 支函式，不動名單表與資料）

begin;

-- ─────────────────────────────────────────────
-- 0. 前提檢查：前一包（登入權限）必須先套用
-- ─────────────────────────────────────────────
do $$
begin
  if to_regclass('public.xinghong_board_staff') is null then
    raise exception '找不到 public.xinghong_board_staff，請先套用 pending-interview-admin-auth-20261208';
  end if;
  if to_regprocedure('public.xinghong_staff_ok(text)') is null then
    raise exception '找不到 public.xinghong_staff_ok(text)，請先套用 pending-interview-admin-auth-20261208';
  end if;
end $$;

-- ─────────────────────────────────────────────
-- 1. helper：誰是「名單管理者」（處長簡為倢）
--    以 session 對到的 toolbox_accounts.id 那一列判斷 name 與 status，
--    所以同名但 status<>'active' 的帳號（例如 disabled）一定被擋。
--    另外必須本身就在 xinghong_board_staff 名單內。
-- ─────────────────────────────────────────────
create or replace function public.xinghong_staff_owner_id(p_token text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.user_id
  from public.toolbox_sessions s
  join public.toolbox_accounts a on a.id = s.user_id
  join public.xinghong_board_staff st on st.user_id = a.id
  where coalesce(trim(p_token), '') <> ''
    and s.token = trim(p_token)
    and s.expires_at >= now()
    and a.status = 'active'
    and a.name = '簡為倢'
  limit 1;
$$;
revoke all on function public.xinghong_staff_owner_id(text) from public, anon, authenticated;
grant execute on function public.xinghong_staff_owner_id(text) to service_role;

-- ─────────────────────────────────────────────
-- 2. 名單列表
--    失敗：token 無效／不在名單 → code 'auth'；已登入後台但不是處長 → code 'forbidden'
-- ─────────────────────────────────────────────
create or replace function public.xinghong_staff_list(p_token text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_rows json;
begin
  v_owner := public.xinghong_staff_owner_id(p_token);
  if v_owner is null then
    if public.xinghong_staff_ok(p_token) then
      return json_build_object('ok', false, 'error', '只有處長可以管理後台名單', 'code', 'forbidden');
    end if;
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;

  -- 只回必要欄位；絕不回 username（身分證字號）或密碼雜湊
  select coalesce(
           json_agg(
             json_build_object(
               'user_id', st.user_id,
               'name', a.name,
               'team', a.team,
               'job_title', a.job_title,
               'status', a.status,
               'note', st.note,
               'created_at', st.created_at,
               'is_self', st.user_id = v_owner
             )
             order by st.created_at nulls first, a.name
           ),
           '[]'::json
         )
    into v_rows
  from public.xinghong_board_staff st
  join public.toolbox_accounts a on a.id = st.user_id;

  return json_build_object('ok', true, 'rows', v_rows);
end;
$$;

-- ─────────────────────────────────────────────
-- 3. 搜尋可加入的工具箱帳號
--    只搜 status='active'；依姓名或處別 ilike；% _ \ 先逸出；
--    關鍵字去頭尾空白後少於 2 個字回空陣列；最多 20 筆；
--    已在名單內的人直接排除（不回傳）。
--    只回 id、name、team、job_title。
-- ─────────────────────────────────────────────
create or replace function public.xinghong_staff_search(p_token text, p_q text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_q text;
  v_pat text;
  v_rows json;
begin
  v_owner := public.xinghong_staff_owner_id(p_token);
  if v_owner is null then
    if public.xinghong_staff_ok(p_token) then
      return json_build_object('ok', false, 'error', '只有處長可以管理後台名單', 'code', 'forbidden');
    end if;
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;

  v_q := left(trim(coalesce(p_q, '')), 40);
  if char_length(v_q) < 2 then
    return json_build_object('ok', true, 'rows', '[]'::json);
  end if;

  -- 逸出 LIKE 特殊字元（先處理反斜線）
  v_pat := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  select coalesce(json_agg(json_build_object(
           'id', r.id,
           'name', r.name,
           'team', r.team,
           'job_title', r.job_title
         ) order by r.name, r.team), '[]'::json)
    into v_rows
  from (
    select a.id, a.name, a.team, a.job_title
    from public.toolbox_accounts a
    where a.status = 'active'
      and (a.name ilike v_pat escape '\' or a.team ilike v_pat escape '\')
      and not exists (select 1 from public.xinghong_board_staff st where st.user_id = a.id)
    order by a.name, a.team
    limit 20
  ) r;

  return json_build_object('ok', true, 'rows', v_rows);
end;
$$;

-- ─────────────────────────────────────────────
-- 4. 加入名單
--    目標帳號必須存在且 status='active'；已在名單回 ok:true, already:true
--    備註去頭尾空白、最多 200 字，空字串存 null
-- ─────────────────────────────────────────────
create or replace function public.xinghong_staff_add(p_token text, p_user_id uuid, p_note text default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_status text;
  v_note text;
  v_n integer;
begin
  v_owner := public.xinghong_staff_owner_id(p_token);
  if v_owner is null then
    if public.xinghong_staff_ok(p_token) then
      return json_build_object('ok', false, 'error', '只有處長可以管理後台名單', 'code', 'forbidden');
    end if;
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;

  if p_user_id is null then
    return json_build_object('ok', false, 'error', '請選擇要加入的人', 'code', 'invalid');
  end if;

  select a.status into v_status from public.toolbox_accounts a where a.id = p_user_id;
  if not found or v_status is distinct from 'active' then
    return json_build_object('ok', false, 'error', '找不到這個工具箱帳號，或帳號已停用', 'code', 'not_found');
  end if;

  v_note := nullif(left(trim(coalesce(p_note, '')), 200), '');

  insert into public.xinghong_board_staff (user_id, note)
  values (p_user_id, v_note)
  on conflict (user_id) do nothing;
  get diagnostics v_n = row_count;

  return json_build_object('ok', true, 'already', v_n = 0);
end;
$$;

-- ─────────────────────────────────────────────
-- 5. 移出名單
--    不能移除自己；不在名單回 ok:true, removed:false
-- ─────────────────────────────────────────────
create or replace function public.xinghong_staff_remove(p_token text, p_user_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_n integer;
begin
  v_owner := public.xinghong_staff_owner_id(p_token);
  if v_owner is null then
    if public.xinghong_staff_ok(p_token) then
      return json_build_object('ok', false, 'error', '只有處長可以管理後台名單', 'code', 'forbidden');
    end if;
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;

  if p_user_id is null then
    return json_build_object('ok', false, 'error', '請選擇要移除的人', 'code', 'invalid');
  end if;

  if p_user_id = v_owner then
    return json_build_object('ok', false, 'error', '不能把自己移出名單', 'code', 'self');
  end if;

  delete from public.xinghong_board_staff where user_id = p_user_id;
  get diagnostics v_n = row_count;

  return json_build_object('ok', true, 'removed', v_n > 0);
end;
$$;

-- 四支 RPC：前端（anon）帶 token 呼叫，與 xinghong_staff_check 一致
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.xinghong_staff_list(text)',
    'public.xinghong_staff_search(text, text)',
    'public.xinghong_staff_add(text, uuid, text)',
    'public.xinghong_staff_remove(text, uuid)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;

-- ─────────────────────────────────────────────
-- 套用後驗證（手動在 SQL Editor 執行；不需要任何資料）
-- ─────────────────────────────────────────────
-- -- 1) anon / authenticated 對名單表應全部為 false
-- select r.role,
--        has_table_privilege(r.role, 'public.xinghong_board_staff', 'select') as can_select,
--        has_table_privilege(r.role, 'public.xinghong_board_staff', 'insert') as can_insert,
--        has_table_privilege(r.role, 'public.xinghong_board_staff', 'update') as can_update,
--        has_table_privilege(r.role, 'public.xinghong_board_staff', 'delete') as can_delete
-- from (values ('anon'), ('authenticated')) as r(role);
--
-- -- 2) 五支函式都存在；helper 不可被 anon 執行，四支 RPC 可以
-- select f.sig,
--        to_regprocedure(f.sig) is not null as exists,
--        case when to_regprocedure(f.sig) is not null
--             then has_function_privilege('anon', to_regprocedure(f.sig), 'execute') end as anon_exec
-- from (values
--   ('public.xinghong_staff_owner_id(text)'),      -- 預期 anon_exec = false
--   ('public.xinghong_staff_list(text)'),          -- 預期 anon_exec = true
--   ('public.xinghong_staff_search(text, text)'),  -- 預期 anon_exec = true
--   ('public.xinghong_staff_add(text, uuid, text)'),
--   ('public.xinghong_staff_remove(text, uuid)')
-- ) as f(sig);
--
-- -- 3) 無效 token 應回 code 'auth'（不需要資料）
-- select public.xinghong_staff_list('not-a-real-token');
-- select public.xinghong_staff_search('not-a-real-token', '測試');
