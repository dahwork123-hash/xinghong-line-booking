-- 選用，待核准（需要處長說「套用」）。第二步：取消預約留底。
-- 目前「取消」是直接 delete，事後查不到誰取消、何時取消。
-- 這份先不改取消的做法（改成標記已取消會牽動後台、統計、名額、通知，面比較大），
-- 只在刪除當下把整列存一份到 xinghong_bookings_deleted，之後查得到。
-- 不影響任何現有查詢、名額、提醒。
begin;

create table if not exists public.xinghong_bookings_deleted (
  id bigint generated always as identity primary key,
  deleted_at timestamptz not null default now(),
  row_data jsonb not null
);
alter table public.xinghong_bookings_deleted enable row level security;
revoke all on public.xinghong_bookings_deleted from public, anon, authenticated;

create or replace function public.xinghong_bookings_log_delete()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  insert into public.xinghong_bookings_deleted(row_data) values (to_jsonb(old));
  return old;
end;
$function$;

drop trigger if exists xinghong_bookings_log_delete on public.xinghong_bookings;
create trigger xinghong_bookings_log_delete
  before delete on public.xinghong_bookings
  for each row execute function public.xinghong_bookings_log_delete();

commit;
