-- 人工服務通知對象改用後台名單（xinghong_board_staff）
-- 1) 後台名單成員在「星小鴻」的 LINE：優先用手動對照表，其次用排班 directors[] 裡姓名＋單位相同且已綁定的 notifyLine。
--    工具箱的 line_bindings 屬於另一個 LINE 官方帳號（provider 不同，userId 不同），不能拿來從星小鴻推播。

create table if not exists public.xinghong_staff_line (
  user_id uuid primary key references public.toolbox_accounts(id) on delete cascade,
  line_user_id text not null,
  line_name text not null default '',
  note text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.xinghong_staff_line enable row level security;
revoke all on public.xinghong_staff_line from anon, authenticated;

-- 林敬國：星小鴻上的測試帳號（+[James 林敬國]），不在處長名單裡。
insert into public.xinghong_staff_line(user_id, line_user_id, line_name, note)
select a.id, c.line_user_id, coalesce(c.line_name, ''), '星小鴻測試帳號'
from public.toolbox_accounts a
join public.xinghong_candidates c on c.line_user_id = 'U9ffd2295a183fba02777f388ee3b3a05'
where a.id = '4ed93db3-3f09-4a46-824b-5d7abdc3fd27' and a.name = '林敬國'
on conflict (user_id) do nothing;

create or replace function public.xinghong_staff_line_of(p_user_id uuid)
returns text
language sql
stable security definer
set search_path to 'public'
as $function$
  select coalesce(
    (select nullif(btrim(l.line_user_id), '') from public.xinghong_staff_line l where l.user_id = p_user_id),
    (select nullif(btrim(d->>'notifyLine'), '')
       from public.xinghong_settings s
       cross join jsonb_array_elements(case when jsonb_typeof((s.value::jsonb)->'directors') = 'array' then (s.value::jsonb)->'directors' else '[]'::jsonb end) d
       join public.toolbox_accounts a on a.id = p_user_id
      where s.key = 'schedule'
        and btrim(coalesce(d->>'name', '')) = btrim(coalesce(a.name, ''))
        and btrim(coalesce(d->>'unit', '')) = btrim(coalesce(a.team, ''))
        and nullif(btrim(d->>'notifyLine'), '') is not null
      limit 1)
  );
$function$;
revoke all on function public.xinghong_staff_line_of(uuid) from public, anon, authenticated;

-- 舊值（處長 id，例如 zhong-5）換成後台名單的 user_id；已經是名單 user_id 或空值就不動。
create or replace function public.xinghong_human_notify_normalize(p_id text)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v text := btrim(coalesce(p_id, ''));
  v_staff text;
begin
  if v = '' then return ''; end if;
  if exists (select 1 from public.xinghong_board_staff st where st.user_id::text = v) then
    return v;
  end if;
  select st.user_id::text into v_staff
    from public.xinghong_settings s
    cross join jsonb_array_elements(case when jsonb_typeof((s.value::jsonb)->'directors') = 'array' then (s.value::jsonb)->'directors' else '[]'::jsonb end) d
    join public.toolbox_accounts a
      on btrim(coalesce(a.name, '')) = btrim(coalesce(d->>'name', ''))
     and btrim(coalesce(a.team, '')) = btrim(coalesce(d->>'unit', ''))
    join public.xinghong_board_staff st on st.user_id = a.id
   where s.key = 'schedule' and d->>'id' = v
   limit 1;
  return coalesce(v_staff, v);
end;
$function$;
revoke all on function public.xinghong_human_notify_normalize(text) from public, anon, authenticated;

-- 設定頁下拉選單：任何已登入的後台名單成員都能讀。只回 id／姓名／單位／是否有星小鴻 LINE，不回 LINE id。
create or replace function public.xinghong_human_notify_options(p_token text)
returns json
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_rows json;
  v_sel text;
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  select coalesce(json_agg(json_build_object(
           'id', x.user_id,
           'name', x.name,
           'team', x.team,
           'hasLine', x.line is not null
         ) order by x.region, x.team, x.name), '[]'::json)
    into v_rows
    from (
      select st.user_id, a.name, a.team, public.xinghong_staff_line_of(st.user_id) line,
             case
               when a.team like '基隆%' then 1
               when a.team like '雙北%' or a.team like '台北%' or a.team like '臺北%' or a.team like '北%' then 2
               when a.team like '宜%' then 3
               when a.team like '桃%' then 4
               when a.team like '竹%' or a.team like '新竹%' then 5
               when a.team like '中%' or a.team like '台中%' then 6
               when a.team like '彰%' then 7
               when a.team like '投%' or a.team like '南投%' then 8
               when a.team like '嘉%' then 9
               when a.team like '南%' or a.team like '台南%' then 10
               when a.team like '高%' then 11
               else 12
             end region
        from public.xinghong_board_staff st
        join public.toolbox_accounts a on a.id = st.user_id
       where a.status = 'active'
    ) x;
  select public.xinghong_human_notify_normalize((value::jsonb)->>'humanNotifyId') into v_sel
    from public.xinghong_settings where key = 'schedule';
  return json_build_object('ok', true, 'selected', coalesce(v_sel, ''), 'rows', v_rows);
end;
$function$;
revoke all on function public.xinghong_human_notify_options(text) from public;
grant execute on function public.xinghong_human_notify_options(text) to anon, authenticated, service_role;

-- 實際收通知的人：只給 service_role（line-inbox）呼叫。
create or replace function public.xinghong_human_notify_recipient()
returns json
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_sel text;
  v_line text;
  v_name text;
  v_team text;
  v_dir jsonb;
begin
  select (value::jsonb)->>'humanNotifyId' into v_sel from public.xinghong_settings where key = 'schedule';
  v_sel := btrim(coalesce(v_sel, ''));
  if v_sel = '' then
    return json_build_object('line_user_id', '', 'reason', 'none');
  end if;

  -- 後台名單成員（含舊的處長 id 對應到的成員）
  select st.user_id::text, a.name, a.team into v_sel, v_name, v_team
    from public.xinghong_board_staff st
    join public.toolbox_accounts a on a.id = st.user_id
   where st.user_id::text = public.xinghong_human_notify_normalize(v_sel)
     and a.status = 'active'
   limit 1;
  if v_name is not null then
    v_line := public.xinghong_staff_line_of(v_sel::uuid);
    return json_build_object('line_user_id', coalesce(v_line, ''), 'name', v_name, 'team', v_team, 'staff_id', v_sel,
                             'reason', case when v_line is null then 'no_line' else 'ok' end);
  end if;

  -- 舊的處長 id，但那位處長不在後台名單：照舊用處長綁定的 LINE。
  select d into v_dir
    from public.xinghong_settings s
    cross join jsonb_array_elements(case when jsonb_typeof((s.value::jsonb)->'directors') = 'array' then (s.value::jsonb)->'directors' else '[]'::jsonb end) d
   where s.key = 'schedule' and d->>'id' = v_sel
   limit 1;
  if v_dir is not null then
    return json_build_object('line_user_id', coalesce(v_dir->>'notifyLine', ''), 'name', coalesce(v_dir->>'name', ''),
                             'team', coalesce(v_dir->>'unit', ''), 'director_id', v_sel, 'reason', 'legacy_director');
  end if;
  return json_build_object('line_user_id', '', 'reason', 'not_found');
end;
$function$;
revoke all on function public.xinghong_human_notify_recipient() from public, anon, authenticated;
grant execute on function public.xinghong_human_notify_recipient() to service_role;

-- 舊版後台若把處長 id 存回來，存檔時自動換成名單 user_id。
CREATE OR REPLACE FUNCTION public.xinghong_save_schedule(p_value json)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  incoming jsonb := coalesce(p_value::jsonb, '{}'::jsonb);
  stored jsonb;
  next_dirs jsonb := '[]'::jsonb;
  item jsonb;
  prev jsonb;
begin
  select value::jsonb into stored from public.xinghong_settings where key = 'schedule';

  if jsonb_typeof(incoming->'directors') = 'array' then
    for item in select value from jsonb_array_elements(incoming->'directors')
    loop
      prev := null;
      if stored is not null and jsonb_typeof(stored->'directors') = 'array' then
        select d into prev
        from jsonb_array_elements(stored->'directors') d
        where d->>'id' = item->>'id'
        limit 1;
      end if;
      if prev is not null then
        item := item || jsonb_build_object(
          'notifyLine', coalesce(prev->>'notifyLine', ''),
          'notifyLineName', coalesce(prev->>'notifyLineName', ''),
          'bindCode', coalesce(nullif(prev->>'bindCode', ''), item->>'bindCode', '')
        );
        if not (item ? 'branchId') and prev ? 'branchId' then
          item := item || jsonb_build_object('branchId', prev->'branchId');
        end if;
      end if;
      next_dirs := next_dirs || jsonb_build_array(item);
    end loop;
    incoming := jsonb_set(incoming, '{directors}', next_dirs);
  end if;

  if not (incoming ? 'humanNotifyId') and stored ? 'humanNotifyId' then
    incoming := incoming || jsonb_build_object('humanNotifyId', stored->'humanNotifyId');
  end if;

  if incoming ? 'humanNotifyId' then
    incoming := jsonb_set(incoming, '{humanNotifyId}', to_jsonb(public.xinghong_human_notify_normalize(incoming->>'humanNotifyId')));
  end if;

  insert into public.xinghong_settings(key, value)
  values ('schedule', incoming::text)
  on conflict (key) do update set value = excluded.value;

  return json_build_object(
    'ok', true,
    'directors', coalesce(incoming->'directors', '[]'::jsonb)
  );
end;
$function$;

-- 目前的選擇 zhong-5（童翊桓）換成他的後台名單 user_id。
update public.xinghong_settings
   set value = jsonb_set(value::jsonb, '{humanNotifyId}', to_jsonb(public.xinghong_human_notify_normalize(value::jsonb->>'humanNotifyId')))::text
 where key = 'schedule'
   and (value::jsonb) ? 'humanNotifyId';

notify pgrst, 'reload schema';
