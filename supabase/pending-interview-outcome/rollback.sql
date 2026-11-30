-- 還原：拿掉函式與欄位；統計函式請用 apply 前的定義（見 stats-before.sql）重建
begin;
drop function if exists public.xinghong_set_booking_outcome(uuid, boolean, text, text);
alter table public.xinghong_bookings drop constraint if exists xinghong_bookings_result_check;
alter table public.xinghong_bookings drop column if exists no_show_at, drop column if exists result, drop column if exists result_note, drop column if exists result_at;
\i stats-before.sql
commit;
