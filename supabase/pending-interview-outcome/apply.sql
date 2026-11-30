-- 待核准：面試「未到」標記與「面試結果」欄位（共用 Supabase xpbownhiedurytlyqszu）
-- 只新增欄位與一支函式，不改任何既有的預約邏輯（xinghong_assign / xinghong_line_book / xinghong_cancel 都不動）。
-- 套用後，後台的「標記未到」「面試結果」按鈕會自動開啟（前端偵測到欄位就啟用）。

begin;

alter table public.xinghong_bookings
  add column if not exists no_show_at timestamptz,
  add column if not exists result text,
  add column if not exists result_note text not null default '',
  add column if not exists result_at timestamptz;

do $$ begin
  alter table public.xinghong_bookings
    add constraint xinghong_bookings_result_check
    check (result is null or result in ('錄取','再約','不錄取'));
exception when duplicate_object then null; end $$;

-- 標記未到／取消未到、填面試結果。p_no_show: true=未到, false=清除未到, null=不動；p_result: '' 清除, null 不動。
create or replace function public.xinghong_set_booking_outcome(
  p_booking_id uuid,
  p_no_show boolean default null,
  p_result text default null,
  p_note text default null
) returns json
language plpgsql security definer set search_path to 'public' as $fn$
declare r public.xinghong_bookings;
begin
  if p_result is not null and p_result <> '' and p_result not in ('錄取','再約','不錄取') then
    raise exception 'INVALID_RESULT';
  end if;
  update public.xinghong_bookings b set
    no_show_at = case when p_no_show is null then b.no_show_at when p_no_show then coalesce(b.no_show_at, now()) else null end,
    result = case when p_result is null then b.result when p_result = '' then null else p_result end,
    result_note = coalesce(left(p_note, 500), b.result_note),
    result_at = case when p_result is null then b.result_at when p_result = '' then null else now() end,
    updated_at = now()
  where b.id = p_booking_id and b.status = 'confirmed'
  returning * into r;
  if r.id is null then raise exception 'NOT_FOUND'; end if;
  return row_to_json(r);
end $fn$;

grant execute on function public.xinghong_set_booking_outcome(uuid, boolean, text, text) to anon, authenticated;

-- 統計 rows 多帶 no_show_at / result（其餘內容與目前正式版相同）
CREATE OR REPLACE FUNCTION public.xinghong_interview_stats(p_from date, p_to date)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  d0 date;
  d1 date;
  tmp date;
begin
  d0 := coalesce(p_from, (timezone('Asia/Taipei', now()))::date - 29);
  d1 := coalesce(p_to, (timezone('Asia/Taipei', now()))::date);
  if d1 < d0 then
    tmp := d0;
    d0 := d1;
    d1 := tmp;
  end if;
  if d1 > d0 + 365 then
    d1 := d0 + 365;
  end if;

  return json_build_object(
    'from', d0,
    'to', d1,
    'people', (
      select count(distinct b.candidate_id)
      from public.xinghong_bookings b
      where b.status = 'confirmed'
        and b.interview_date >= d0
        and b.interview_date <= d1
    ),
    'sessions', (
      select count(*)
      from public.xinghong_bookings b
      where b.status = 'confirmed'
        and b.interview_date >= d0
        and b.interview_date <= d1
    ),
    'days', coalesce((
      select json_agg(json_build_object(
        'date', gs.ts::date,
        'people', coalesce(x.people, 0),
        'sessions', coalesce(x.sessions, 0)
      ) order by gs.ts)
      from generate_series(d0::timestamp, d1::timestamp, interval '1 day') as gs(ts)
      left join (
        select
          b.interview_date,
          count(distinct b.candidate_id)::int as people,
          count(*)::int as sessions
        from public.xinghong_bookings b
        where b.status = 'confirmed'
          and b.interview_date >= d0
          and b.interview_date <= d1
        group by b.interview_date
      ) x on x.interview_date = gs.ts::date
    ), '[]'::json),
    'cities', coalesce((
      select json_agg(json_build_object(
        'city', y.city,
        'people', y.people,
        'sessions', y.sessions
      ) order by y.sessions desc, y.city)
      from (
        select
          coalesce(nullif(btrim(c.interview_city), ''), nullif(btrim(c.apply_city), ''), '未填') as city,
          count(distinct b.candidate_id)::int as people,
          count(*)::int as sessions
        from public.xinghong_bookings b
        join public.xinghong_candidates c on c.id = b.candidate_id
        where b.status = 'confirmed'
          and b.interview_date >= d0
          and b.interview_date <= d1
        group by 1
      ) y
    ), '[]'::json),
    'rows', coalesce((
      select json_agg(json_build_object(
        'id', b.id,
        'candidate_id', c.id,
        'date', b.interview_date,
        'start', b.start_time,
        'end', b.end_time,
        'director_id', b.director_id,
        'director_label', b.director_label,
        'booked_via', b.booked_via,
        'booked_at', b.created_at,
        'name', c.name,
        'line_name', c.line_name,
        'phone', c.phone,
        'job', c.job,
        'source', c.source,
        'city', coalesce(nullif(btrim(c.interview_city), ''), nullif(btrim(c.apply_city), ''), '未填'),
        'apply_city', c.apply_city,
        'no_show_at', b.no_show_at,
        'result', b.result,
        'result_note', b.result_note,
        'result_at', b.result_at
      ) order by b.interview_date, b.start_time, c.name)
      from public.xinghong_bookings b
      join public.xinghong_candidates c on c.id = b.candidate_id
      where b.status = 'confirmed'
        and b.interview_date >= d0
        and b.interview_date <= d1
    ), '[]'::json),
    'joined', coalesce((
      select json_agg(json_build_object(
        'id', c.id,
        'name', c.name,
        'line_name', c.line_name,
        'phone', c.phone,
        'job', c.job,
        'city', coalesce(nullif(btrim(c.interview_city), ''), nullif(btrim(c.apply_city), ''), '未填'),
        'joined_on', (timezone('Asia/Taipei', c.created_at))::date,
        'has_booking', exists (
          select 1 from public.xinghong_bookings b
          where b.candidate_id = c.id and b.status = 'confirmed'
        )
      ) order by c.created_at desc)
      from public.xinghong_candidates c
      where (timezone('Asia/Taipei', c.created_at))::date >= d0
        and (timezone('Asia/Taipei', c.created_at))::date <= d1
    ), '[]'::json)
  );
end;
$function$;

commit;
