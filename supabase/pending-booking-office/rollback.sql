-- 還原 apply.sql（函式回到套用前的內容，並移除 office_id 欄位與兩個輔助函式）。
-- 注意：移除欄位會丟掉已記下的預約地點；舊版程式不會用到它。
begin;

drop function if exists public.xinghong_line_book(text, text, date, text, text, text, text, integer, text);
create function public.xinghong_line_book(p_line_user_id text, p_line_name text, p_date date, p_start text, p_end text, p_director_id text, p_director_label text, p_capacity integer)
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
begin
  if nullif(btrim(coalesce(p_line_user_id, '')), '') is null then
    raise exception 'MISSING_LINE_USER';
  end if;
  if p_end <= p_start then
    raise exception 'INVALID_TIME';
  end if;
  cap := greatest(1, least(coalesce(p_capacity, 5), 99));
  display_name := coalesce(nullif(btrim(p_line_name), ''), 'LINE面試者');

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
    candidate_id, interview_date, start_time, end_time, director_id, director_label, status, booked_via
  ) values (
    cid, p_date, p_start, p_end, coalesce(p_director_id, ''), coalesce(p_director_label, ''), 'confirmed', 'line'
  ) returning id into bid;

  return json_build_object('id', bid, 'candidate_id', cid, 'changed', true);
end;
$function$;
grant execute on function public.xinghong_line_book(text, text, date, text, text, text, text, integer)
  to public, anon, authenticated, service_role;

drop function if exists public.xinghong_assign(uuid, date, text, text, text, text, integer, text);
create function public.xinghong_assign(p_candidate_id uuid, p_date date, p_start text, p_end text, p_director_id text, p_director_label text, p_capacity integer)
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
  insert into public.xinghong_bookings(
    candidate_id, interview_date, start_time, end_time, director_id, director_label, status
  ) values (
    p_candidate_id, p_date, p_start, p_end, coalesce(p_director_id, ''), coalesce(p_director_label, ''), 'confirmed'
  ) returning id into bid;
  return json_build_object('id', bid);
end;
$function$;
revoke all on function public.xinghong_assign(uuid, date, text, text, text, text, integer) from public;
grant execute on function public.xinghong_assign(uuid, date, text, text, text, text, integer)
  to anon, authenticated, service_role;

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
        b.director_label,
        b.reminder_sent_at,
        c.name,
        c.line_name,
        c.line_user_id,
        c.phone,
        c.apply_city
      from public.xinghong_bookings b
      join public.xinghong_candidates c on c.id = b.candidate_id
      where b.status = 'confirmed'
        and b.interview_date = tomorrow
    ) x
  ), '[]'::json);
end;
$function$;

drop function if exists public.xinghong_office_id_canon(text);
drop function if exists public.xinghong_director_office(text);
alter table public.xinghong_bookings drop column if exists office_id;

commit;
