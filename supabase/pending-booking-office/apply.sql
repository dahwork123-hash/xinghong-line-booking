-- 待核准，尚未套用（需要處長說「套用」）。
-- 目的：預約記下面試者選的面試地點（bookings.office_id），提醒／通知依預約地點發。
-- 專案：xpbownhiedurytlyqszu（測試與正式共用）。
-- 影響：xinghong_bookings 加 1 欄；新增 2 個內部函式；
--       xinghong_line_book、xinghong_assign 多一個有預設值的參數（舊呼叫照常運作）；
--       xinghong_reschedule_bookings、xinghong_due_reminders 同簽名改內容。
-- 不改名額計算（仍是縣市＋日期＋時間），不改取消（仍是刪除），不刪任何資料。
-- 先套用本檔，再部署 line-webhook / line-remind（順序見 README.md）。

begin;

-- 1. 新欄位：預約的面試地點，存「後台排班用的地點代號」
--    （例：taichung、taichung-extra-1791516281796、hsinchu…）。空字串＝舊資料／沒記，程式會退回舊算法。
alter table public.xinghong_bookings add column if not exists office_id text not null default '';

-- 2. 地點代號對照：LINE 按鈕的 taichung-road ＝ 後台排班的「東區台中路」（台中 extras 裡地址含 台中路77號 那一筆）。
--    其他地點兩邊代號相同（taichung、hsinchu、taoyuan、changhua、chiayi）。找不到就原樣回傳。
create or replace function public.xinghong_office_id_canon(p_id text)
returns text
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(
    (
      select e->>'id'
      from public.xinghong_settings s,
           jsonb_array_elements(coalesce(s.value::jsonb->'officeDetails'->'taichung'->'extras', '[]'::jsonb)) e
      where s.key = 'schedule'
        and btrim(coalesce(p_id, '')) = 'taichung-road'
        and (e->>'address') like '%台中路77號%'
      limit 1
    ),
    btrim(coalesce(p_id, ''))
  );
$function$;

-- 3. 某位面試官所屬的地點（排班裡的 branchId；沒有就用他的縣市辦公室 officeId）。
create or replace function public.xinghong_director_office(p_director_id text)
returns text
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce((
    select coalesce(nullif(d->>'branchId', ''), nullif(d->>'officeId', ''), '')
    from public.xinghong_settings s,
         jsonb_array_elements(coalesce(s.value::jsonb->'directors', '[]'::jsonb)) d
    where s.key = 'schedule'
      and d->>'id' = btrim(coalesce(p_director_id, ''))
    limit 1
  ), '');
$function$;

revoke all on function public.xinghong_office_id_canon(text) from public, anon, authenticated;
revoke all on function public.xinghong_director_office(text) from public, anon, authenticated;
grant execute on function public.xinghong_office_id_canon(text) to service_role;
grant execute on function public.xinghong_director_office(text) to service_role;

-- 4. LINE 預約：多收 p_office_id（舊呼叫不帶也行，會用面試官所屬地點補）。
drop function if exists public.xinghong_line_book(text, text, date, text, text, text, text, integer);
create function public.xinghong_line_book(
  p_line_user_id text,
  p_line_name text,
  p_date date,
  p_start text,
  p_end text,
  p_director_id text,
  p_director_label text,
  p_capacity integer,
  p_office_id text default ''
)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  cid uuid;
  cap integer;
  taken integer;
  bid uuid;
  display_name text;
  city text;
  office text;
begin
  if nullif(btrim(coalesce(p_line_user_id, '')), '') is null then
    raise exception 'MISSING_LINE_USER';
  end if;
  if p_end <= p_start then
    raise exception 'INVALID_TIME';
  end if;
  cap := greatest(1, least(coalesce(p_capacity, 5), 99));
  display_name := coalesce(nullif(btrim(p_line_name), ''), 'LINE面試者');
  office := coalesce(
    nullif(public.xinghong_office_id_canon(p_office_id), ''),
    nullif(public.xinghong_director_office(p_director_id), ''),
    ''
  );

  select id into cid
  from public.xinghong_candidates
  where line_user_id = btrim(p_line_user_id)
  limit 1;

  if cid is null then
    insert into public.xinghong_candidates(name, phone, job, apply_city, source, notes, line_user_id, line_name)
    values (display_name, '', '社宅顧問', '台中', '其他', '', btrim(p_line_user_id), display_name)
    returning id into cid;
  else
    update public.xinghong_candidates
    set line_name = display_name,
        name = case when name in ('', 'LINE面試者') then display_name else name end,
        updated_at = now()
    where id = cid;
  end if;

  delete from public.xinghong_bookings
  where candidate_id = cid
    and status = 'confirmed'
    and interview_date >= (timezone('Asia/Taipei', now()))::date
    and not (interview_date = p_date and start_time = p_start);

  select id into bid
  from public.xinghong_bookings
  where candidate_id = cid
    and status = 'confirmed'
    and interview_date = p_date
    and start_time = p_start
  limit 1;

  if bid is not null then
    -- 同一時段改選另一個地點：更新地點與面試官
    if office <> '' then
      update public.xinghong_bookings
      set office_id = office,
          director_id = case when office_id is distinct from office and coalesce(p_director_id, '') <> '' then p_director_id else director_id end,
          director_label = case when office_id is distinct from office and coalesce(p_director_id, '') <> '' then coalesce(p_director_label, '') else director_label end,
          updated_at = now()
      where id = bid and office_id is distinct from office;
    end if;
    return json_build_object('id', bid, 'candidate_id', cid, 'changed', false);
  end if;

  select coalesce(nullif(interview_city, ''), apply_city) into city
  from public.xinghong_candidates where id = cid;
  select count(*) into taken
  from public.xinghong_bookings b
  join public.xinghong_candidates c on c.id = b.candidate_id
  where b.status = 'confirmed'
    and b.interview_date = p_date
    and b.start_time = p_start
    and coalesce(nullif(c.interview_city, ''), c.apply_city) = city;
  if taken >= cap then
    raise exception 'SLOT_FULL';
  end if;

  insert into public.xinghong_bookings(
    candidate_id, interview_date, start_time, end_time, director_id, director_label, status, booked_via, office_id
  ) values (
    cid, p_date, p_start, p_end, coalesce(p_director_id, ''), coalesce(p_director_label, ''), 'confirmed', 'line', office
  ) returning id into bid;

  return json_build_object('id', bid, 'candidate_id', cid, 'changed', true);
end;
$function$;

grant execute on function public.xinghong_line_book(text, text, date, text, text, text, text, integer, text)
  to public, anon, authenticated, service_role;

-- 5. 後台人工排預約：多收 p_office_id；沒帶就用所選面試官所屬地點。
drop function if exists public.xinghong_assign(uuid, date, text, text, text, text, integer);
create function public.xinghong_assign(
  p_candidate_id uuid,
  p_date date,
  p_start text,
  p_end text,
  p_director_id text,
  p_director_label text,
  p_capacity integer,
  p_office_id text default ''
)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  taken integer;
  cap integer;
  bid uuid;
  city text;
  office text;
begin
  if not exists (select 1 from public.xinghong_candidates where id = p_candidate_id) then
    raise exception 'NOT_FOUND';
  end if;
  cap := greatest(1, least(coalesce(p_capacity, 5), 99));
  if p_end <= p_start then
    raise exception 'INVALID_TIME';
  end if;
  if exists (
    select 1 from public.xinghong_bookings
    where candidate_id = p_candidate_id
      and status = 'confirmed'
      and interview_date >= (timezone('Asia/Taipei', now()))::date
  ) then
    raise exception 'ALREADY_BOOKED';
  end if;
  select apply_city into city from public.xinghong_candidates where id = p_candidate_id;
  select count(*) into taken
  from public.xinghong_bookings b
  join public.xinghong_candidates c on c.id = b.candidate_id
  where b.status = 'confirmed'
    and b.interview_date = p_date
    and b.start_time = p_start
    and c.apply_city = city;
  if taken >= cap then
    raise exception 'SLOT_FULL';
  end if;
  office := coalesce(
    nullif(public.xinghong_office_id_canon(p_office_id), ''),
    nullif(public.xinghong_director_office(p_director_id), ''),
    ''
  );
  insert into public.xinghong_bookings(
    candidate_id, interview_date, start_time, end_time, director_id, director_label, status, office_id
  ) values (
    p_candidate_id, p_date, p_start, p_end, coalesce(p_director_id, ''), coalesce(p_director_label, ''), 'confirmed', office
  ) returning id into bid;
  return json_build_object('id', bid);
end;
$function$;

revoke all on function public.xinghong_assign(uuid, date, text, text, text, text, integer, text) from public;
grant execute on function public.xinghong_assign(uuid, date, text, text, text, text, integer, text)
  to anon, authenticated, service_role;

-- 6. 後台改時段／換面試官：只有「換了面試官」時才跟著面試官的地點更新，其餘保留預約原本的地點。
create or replace function public.xinghong_reschedule_bookings(p_ids uuid[], p_start text, p_end text, p_director_id text, p_director_label text, p_capacity integer)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  cap integer;
  rec record;
  others integer;
  moving integer;
  n integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return json_build_object('ok', true, 'moved', 0);
  end if;
  if p_end <= p_start then
    raise exception 'INVALID_TIME';
  end if;
  cap := greatest(1, least(coalesce(p_capacity, 5), 99));

  for rec in
    select
      b.interview_date,
      coalesce(nullif(c.interview_city, ''), c.apply_city) as city,
      count(*)::integer as moving
    from public.xinghong_bookings b
    join public.xinghong_candidates c on c.id = b.candidate_id
    where b.id = any(p_ids)
      and b.status = 'confirmed'
      and b.interview_date >= (timezone('Asia/Taipei', now()))::date
    group by b.interview_date, coalesce(nullif(c.interview_city, ''), c.apply_city)
  loop
    if rec.interview_date is null then
      continue;
    end if;
    if p_start is not null then
      select count(*) into others
      from public.xinghong_bookings b
      join public.xinghong_candidates c on c.id = b.candidate_id
      where b.status = 'confirmed'
        and b.interview_date = rec.interview_date
        and b.start_time = p_start
        and not (b.id = any(p_ids))
        and coalesce(nullif(c.interview_city, ''), c.apply_city) = rec.city;
      moving := rec.moving;
      if coalesce(others, 0) + moving > cap then
        raise exception 'SLOT_FULL';
      end if;
    end if;
  end loop;

  update public.xinghong_bookings
  set start_time = p_start,
      end_time = p_end,
      office_id = case
        when coalesce(p_director_id, '') <> coalesce(director_id, '')
          then coalesce(nullif(public.xinghong_director_office(p_director_id), ''), office_id)
        else office_id
      end,
      director_id = coalesce(p_director_id, ''),
      director_label = coalesce(p_director_label, ''),
      updated_at = now()
  where id = any(p_ids)
    and status = 'confirmed'
    and interview_date >= (timezone('Asia/Taipei', now()))::date;
  get diagnostics n = row_count;
  return json_build_object('ok', true, 'moved', n);
end;
$function$;

-- 7. 前一天提醒用的清單：多回傳預約地點與面試者選的地點／縣市。
create or replace function public.xinghong_due_reminders()
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  tomorrow date := (timezone('Asia/Taipei', now()))::date + 1;
begin
  return coalesce((
    select json_agg(row_to_json(x) order by x.start_time, x.line_name)
    from (
      select
        b.id,
        b.candidate_id,
        b.interview_date,
        b.start_time,
        b.end_time,
        b.director_id,
        b.director_label,
        b.office_id,
        b.reminder_sent_at,
        c.name,
        c.line_name,
        c.line_user_id,
        c.phone,
        c.apply_city,
        c.interview_city,
        c.interview_office_id
      from public.xinghong_bookings b
      join public.xinghong_candidates c on c.id = b.candidate_id
      where b.status = 'confirmed'
        and b.interview_date = tomorrow
    ) x
  ), '[]'::json);
end;
$function$;

-- 8. 回填：未來（含昨天起）的有效預約，地點 ＝ 面試者選的地點（對照成排班代號）；
--    面試者沒選就用預約面試官所屬地點。不動面試官、時間、發送紀錄。
update public.xinghong_bookings b
set office_id = coalesce(
      nullif(public.xinghong_office_id_canon(c.interview_office_id), ''),
      nullif(public.xinghong_director_office(b.director_id), ''),
      ''
    )
from public.xinghong_candidates c
where c.id = b.candidate_id
  and b.status = 'confirmed'
  and b.office_id = ''
  and b.interview_date >= (timezone('Asia/Taipei', now()))::date - 1;

commit;
