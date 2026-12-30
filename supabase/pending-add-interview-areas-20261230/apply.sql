-- 待核准：新增面試區域 雙北、基隆、宜蘭、台南、高雄
-- 尚未套用。不要對正式庫重跑歷史 migrations。
-- 不改寫任何 xinghong_* 函式。

begin;

alter table public.xinghong_candidates
  drop constraint if exists xinghong_candidates_apply_city_check;

alter table public.xinghong_candidates
  add constraint xinghong_candidates_apply_city_check
  check (apply_city = any (array[
    ''::text,
    '新竹'::text, '桃園'::text, '台中'::text, '彰化'::text, '嘉義'::text, '南投'::text,
    '雙北'::text, '基隆'::text, '宜蘭'::text, '台南'::text, '高雄'::text
  ]));

alter table public.xinghong_candidates
  drop constraint if exists xinghong_candidates_interview_city_check;

alter table public.xinghong_candidates
  add constraint xinghong_candidates_interview_city_check
  check (interview_city = any (array[
    ''::text,
    '新竹'::text, '桃園'::text, '台中'::text, '彰化'::text, '嘉義'::text, '南投'::text,
    '雙北'::text, '基隆'::text, '宜蘭'::text, '台南'::text, '高雄'::text
  ]));

-- 只在缺少時補空白規則；既有六區與其他 schedule 欄位不動。
do $$
declare
  sched jsonb;
  rules jsonb;
  office text;
  offices text[] := array['shuangbei', 'keelung', 'yilan', 'tainan', 'kaohsiung'];
begin
  select value::jsonb into sched
  from public.xinghong_settings
  where key = 'schedule'
  for update;

  if sched is null then
    raise exception 'SCHEDULE_MISSING';
  end if;

  rules := coalesce(sched->'rules', '[]'::jsonb);
  if jsonb_typeof(rules) <> 'array' then
    raise exception 'SCHEDULE_RULES_INVALID';
  end if;

  foreach office in array offices
  loop
    if not exists (
      select 1
      from jsonb_array_elements(rules) r
      where r->>'officeId' = office
    ) then
      rules := rules || jsonb_build_array(jsonb_build_object(
        'officeId', office,
        'pool', 'general',
        'capacity', 5,
        'isoWeekdays', '{}'::jsonb
      ));
    end if;
  end loop;

  update public.xinghong_settings
  set value = jsonb_set(sched, '{rules}', rules)::text
  where key = 'schedule';
end $$;

commit;
