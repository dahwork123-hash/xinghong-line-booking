-- 還原（自含版，可重複執行）：拿掉面試後台登入，回到 12/08 線上權限現況
--   - drop 帶 token 的 14 個多載、xinghong_staff_check、xinghong_staff_ok、xinghong_board_staff 表
--   - 原函式的 anon / authenticated 執行權限 grant 回來（只限原本就有 anon 的）
--   - claim_candidate_notices、director_office、mark_candidate_notice、office_id_canon、
--     release_candidate_notice、request_human 原本就沒有 anon，維持只給 service_role
-- 注意：還原後前端會自動走「相容模式」（不帶 token 的舊呼叫），後台照常可用，但又回到不需登入。

begin;

drop function if exists public.xinghong_board(text);
drop function if exists public.xinghong_assign(text, uuid, date, text, text, text, text, integer, text);
drop function if exists public.xinghong_cancel(text, uuid);
drop function if exists public.xinghong_save_schedule(text, json);
drop function if exists public.xinghong_reschedule_bookings(text, uuid[], text, text, text, text, integer);
drop function if exists public.xinghong_due_reminders(text);
drop function if exists public.xinghong_interview_stats(text, date, date);
drop function if exists public.xinghong_unbind_director_by_id(text, text);
drop function if exists public.xinghong_resolve_human(text, uuid);
drop function if exists public.xinghong_set_line_mode(text, text, text, text);
drop function if exists public.xinghong_queue_candidate_notice(text, uuid);
drop function if exists public.xinghong_delete_candidate(text, uuid);
drop function if exists public.xinghong_save_candidate(text, uuid, text, text, text, text, text, text, text, text);
drop function if exists public.xinghong_set_booking_outcome(text, uuid, boolean, text, text);

drop function if exists public.xinghong_staff_check(text);
drop function if exists public.xinghong_staff_ok(text);
drop table if exists public.xinghong_board_staff;

-- 原本 anon=true 的函式：grant 回 anon, authenticated（service_role 一併確保）
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.xinghong_assign(uuid, date, text, text, text, text, integer, text)',
    'public.xinghong_bind_director(text, text, text)',
    'public.xinghong_board()',
    'public.xinghong_cancel(uuid)',
    'public.xinghong_cancel_by_line(text)',
    'public.xinghong_delete_candidate(uuid)',
    'public.xinghong_due_director_notices()',
    'public.xinghong_due_reminders()',
    'public.xinghong_interview_stats(date, date)',
    'public.xinghong_line_book(text, text, date, text, text, text, text, integer, text)',
    'public.xinghong_mark_director_notice(uuid, text)',
    'public.xinghong_mark_reminded(uuid)',
    'public.xinghong_queue_candidate_notice(uuid)',
    'public.xinghong_reschedule_bookings(uuid[], text, text, text, text, integer)',
    'public.xinghong_resolve_human(uuid)',
    'public.xinghong_save_candidate(uuid, text, text, text, text, text, text, text, text)',
    'public.xinghong_save_schedule(json)',
    'public.xinghong_set_booking_outcome(uuid, boolean, text, text)',
    'public.xinghong_set_line_mode(text, text, text)',
    'public.xinghong_touch_line(text, text, text, text, text, text, boolean, json, boolean, text, text)',
    'public.xinghong_unbind_director(text)',
    'public.xinghong_unbind_director_by_id(text)'
  ] loop
    if to_regprocedure(f) is null then
      raise notice '略過（不存在）：%', f;
      continue;
    end if;
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;

-- 原本就沒有 anon 的：只確保 service_role（不多給 anon）
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.xinghong_claim_candidate_notices()',
    'public.xinghong_director_office(text)',
    'public.xinghong_mark_candidate_notice(uuid)',
    'public.xinghong_office_id_canon(text)',
    'public.xinghong_release_candidate_notice(uuid)',
    'public.xinghong_request_human(text, text, text, text)'
  ] loop
    if to_regprocedure(f) is null then
      raise notice '略過（不存在）：%', f;
      continue;
    end if;
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;
