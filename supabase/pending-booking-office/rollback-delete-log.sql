-- 還原 apply-delete-log.sql（已記下的刪除紀錄會一併刪掉；要留可先匯出）。
begin;
drop trigger if exists xinghong_bookings_log_delete on public.xinghong_bookings;
drop function if exists public.xinghong_bookings_log_delete();
drop table if exists public.xinghong_bookings_deleted;
commit;
