-- 待核准：面試後台登入（工具箱帳號）＋收回 xinghong_* 匿名執行權限（共用 Supabase xpbownhiedurytlyqszu）
-- 可重複執行。不改任何原函式本體，只：
--   1) 新表 xinghong_board_staff（誰可以用面試後台）
--   2) helper xinghong_staff_ok(p_token)、前端用 xinghong_staff_check(p_token)
--   3) 後台用到的 14 支函式各加一個「第一個參數 p_token」的多載（同名、其餘參數與預設值相同、回傳同型別）
--   4) 收回所有原本 xinghong_* 的 public / anon / authenticated 執行權限，保留 service_role（Edge Function 用）
-- 還原：rollback.sql

begin;

-- ─────────────────────────────────────────────
-- 1. 面試後台名單
-- ─────────────────────────────────────────────
create table if not exists public.xinghong_board_staff (
  user_id uuid primary key references public.toolbox_accounts(id) on delete cascade,
  note text,
  created_at timestamptz default now()
);
alter table public.xinghong_board_staff enable row level security;
revoke all on table public.xinghong_board_staff from public, anon, authenticated;

-- 初始名單：只有簡為倢（其餘由處長決定後再加，見 README）
insert into public.xinghong_board_staff (user_id, note)
select a.id, '初始名單 2026-12-08'
from public.toolbox_accounts a
where a.name = '簡為倢' and a.status = 'active'
on conflict (user_id) do nothing;

-- ─────────────────────────────────────────────
-- 2. helper：token 有效、帳號 active、且在名單內
-- ─────────────────────────────────────────────
create or replace function public.xinghong_staff_ok(p_token text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(trim(p_token), '') <> ''
     and exists (
       select 1
       from public.toolbox_sessions s
       join public.toolbox_accounts a on a.id = s.user_id
       join public.xinghong_board_staff st on st.user_id = s.user_id
       where s.token = trim(p_token)
         and s.expires_at >= now()
         and a.status = 'active'
     );
$$;
revoke all on function public.xinghong_staff_ok(text) from public, anon, authenticated;
grant execute on function public.xinghong_staff_ok(text) to service_role;

-- ─────────────────────────────────────────────
-- 3. 前端登入後確認權限
-- ─────────────────────────────────────────────
create or replace function public.xinghong_staff_check(p_token text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '沒有面試後台權限');
  end if;
  select a.name into v_name
  from public.toolbox_sessions s
  join public.toolbox_accounts a on a.id = s.user_id
  where s.token = trim(p_token);
  return json_build_object('ok', true, 'name', coalesce(v_name, ''));
end;
$$;
revoke all on function public.xinghong_staff_check(text) from public;
grant execute on function public.xinghong_staff_check(text) to anon, authenticated, service_role;

-- ─────────────────────────────────────────────
-- 4. 帶 token 的多載（後台用）
--    p_token 沒有預設值 → 不帶 p_token 的呼叫一定對到原多載；帶 p_token 一定對到這裡。
--    呼叫原函式一律用具名參數，避免多載混淆。
-- ─────────────────────────────────────────────

create or replace function public.xinghong_board(p_token text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_board();
end;
$$;

create or replace function public.xinghong_assign(
  p_token text,
  p_candidate_id uuid,
  p_date date,
  p_start text,
  p_end text,
  p_director_id text,
  p_director_label text,
  p_capacity integer,
  p_office_id text default ''::text
)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_assign(
    p_candidate_id => p_candidate_id,
    p_date => p_date,
    p_start => p_start,
    p_end => p_end,
    p_director_id => p_director_id,
    p_director_label => p_director_label,
    p_capacity => p_capacity,
    p_office_id => p_office_id
  );
end;
$$;

create or replace function public.xinghong_cancel(p_token text, p_booking_id uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_cancel(p_booking_id => p_booking_id);
end;
$$;

create or replace function public.xinghong_save_schedule(p_token text, p_value json)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_save_schedule(p_value => p_value);
end;
$$;

create or replace function public.xinghong_reschedule_bookings(
  p_token text,
  p_ids uuid[],
  p_start text,
  p_end text,
  p_director_id text,
  p_director_label text,
  p_capacity integer
)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_reschedule_bookings(
    p_ids => p_ids,
    p_start => p_start,
    p_end => p_end,
    p_director_id => p_director_id,
    p_director_label => p_director_label,
    p_capacity => p_capacity
  );
end;
$$;

create or replace function public.xinghong_due_reminders(p_token text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_due_reminders();
end;
$$;

create or replace function public.xinghong_interview_stats(p_token text, p_from date, p_to date)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_interview_stats(p_from => p_from, p_to => p_to);
end;
$$;

create or replace function public.xinghong_unbind_director_by_id(p_token text, p_id text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_unbind_director_by_id(p_id => p_id);
end;
$$;

create or replace function public.xinghong_resolve_human(p_token text, p_id uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_resolve_human(p_id => p_id);
end;
$$;

create or replace function public.xinghong_set_line_mode(
  p_token text,
  p_line_user_id text,
  p_mode text,
  p_line_name text default ''::text
)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_set_line_mode(
    p_line_user_id => p_line_user_id,
    p_mode => p_mode,
    p_line_name => p_line_name
  );
end;
$$;

create or replace function public.xinghong_queue_candidate_notice(p_token text, p_booking_id uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_queue_candidate_notice(p_booking_id => p_booking_id);
end;
$$;

create or replace function public.xinghong_delete_candidate(p_token text, p_id uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_delete_candidate(p_id => p_id);
end;
$$;

create or replace function public.xinghong_save_candidate(
  p_token text,
  p_id uuid,
  p_name text,
  p_phone text,
  p_job text,
  p_apply_city text,
  p_source text,
  p_notes text,
  p_line_user_id text default null::text,
  p_line_name text default ''::text
)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_save_candidate(
    p_id => p_id,
    p_name => p_name,
    p_phone => p_phone,
    p_job => p_job,
    p_apply_city => p_apply_city,
    p_source => p_source,
    p_notes => p_notes,
    p_line_user_id => p_line_user_id,
    p_line_name => p_line_name
  );
end;
$$;

create or replace function public.xinghong_set_booking_outcome(
  p_token text,
  p_booking_id uuid,
  p_no_show boolean default null::boolean,
  p_result text default null::text,
  p_note text default null::text
)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  return public.xinghong_set_booking_outcome(
    p_booking_id => p_booking_id,
    p_no_show => p_no_show,
    p_result => p_result,
    p_note => p_note
  );
end;
$$;

-- 帶 token 多載：前端（anon）可呼叫
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.xinghong_board(text)',
    'public.xinghong_assign(text, uuid, date, text, text, text, text, integer, text)',
    'public.xinghong_cancel(text, uuid)',
    'public.xinghong_save_schedule(text, json)',
    'public.xinghong_reschedule_bookings(text, uuid[], text, text, text, text, integer)',
    'public.xinghong_due_reminders(text)',
    'public.xinghong_interview_stats(text, date, date)',
    'public.xinghong_unbind_director_by_id(text, text)',
    'public.xinghong_resolve_human(text, uuid)',
    'public.xinghong_set_line_mode(text, text, text, text)',
    'public.xinghong_queue_candidate_notice(text, uuid)',
    'public.xinghong_delete_candidate(text, uuid)',
    'public.xinghong_save_candidate(text, uuid, text, text, text, text, text, text, text, text)',
    'public.xinghong_set_booking_outcome(text, uuid, boolean, text, text)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;

-- ─────────────────────────────────────────────
-- 5. 原本（不帶 token）的 xinghong_* 全部收回匿名，只留 service_role
--    簽名依 12/08 線上查詢（xinghong-functions-live.txt）
-- ─────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array[
    -- 後台用（改走帶 token 多載）
    'public.xinghong_board()',
    'public.xinghong_assign(uuid, date, text, text, text, text, integer, text)',
    'public.xinghong_cancel(uuid)',
    'public.xinghong_save_schedule(json)',
    'public.xinghong_reschedule_bookings(uuid[], text, text, text, text, integer)',
    'public.xinghong_due_reminders()',
    'public.xinghong_interview_stats(date, date)',
    'public.xinghong_unbind_director_by_id(text)',
    'public.xinghong_resolve_human(uuid)',
    'public.xinghong_set_line_mode(text, text, text)',
    'public.xinghong_queue_candidate_notice(uuid)',
    'public.xinghong_delete_candidate(uuid)',
    'public.xinghong_save_candidate(uuid, text, text, text, text, text, text, text, text)',
    'public.xinghong_set_booking_outcome(uuid, boolean, text, text)',
    -- LINE webhook / 排程（Edge Function，service_role）
    'public.xinghong_touch_line(text, text, text, text, text, text, boolean, json, boolean, text, text)',
    'public.xinghong_line_book(text, text, date, text, text, text, text, integer, text)',
    'public.xinghong_cancel_by_line(text)',
    'public.xinghong_bind_director(text, text, text)',
    'public.xinghong_unbind_director(text)',
    'public.xinghong_mark_reminded(uuid)',
    'public.xinghong_mark_director_notice(uuid, text)',
    'public.xinghong_due_director_notices()',
    'public.xinghong_request_human(text, text, text, text)',
    'public.xinghong_claim_candidate_notices()',
    'public.xinghong_mark_candidate_notice(uuid)',
    'public.xinghong_release_candidate_notice(uuid)',
    -- 資料庫內部 helper
    'public.xinghong_director_office(text)',
    'public.xinghong_office_id_canon(text)'
  ] loop
    if to_regprocedure(f) is null then
      raise notice '略過（線上不存在）：%', f;
      continue;
    end if;
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 檢查：除了帶 token 多載與 xinghong_staff_check，不應再有 anon 可執行的 xinghong_*
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'xinghong\_%'
      and has_function_privilege('anon', p.oid, 'execute')
      and p.proname <> 'xinghong_staff_check'
      and coalesce(p.proargnames[1], '') <> 'p_token'
  loop
    raise warning '仍可匿名執行（請檢查）：%', r.sig;
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;
