-- 還原：拿掉雙北、基隆、宜蘭、台南、高雄的資料庫允許清單
-- 若已有面試者使用新區域，約束還原會失敗，需先人工處理那些列。
-- 已排過時段的新區域規則會保留，避免刪掉業主後來加上的排班。

begin;

alter table public.xinghong_candidates
  drop constraint if exists xinghong_candidates_interview_city_check;

alter table public.xinghong_candidates
  drop constraint if exists xinghong_candidates_apply_city_check;

alter table public.xinghong_candidates
  add constraint xinghong_candidates_apply_city_check
  check (apply_city = any (array[
    ''::text,
    '新竹'::text, '桃園'::text, '台中'::text, '彰化'::text, '嘉義'::text, '南投'::text
  ]));

do $$
declare
  sched jsonb;
  rules jsonb;
  kept jsonb := '[]'::jsonb;
  item jsonb;
  office text;
  offices text[] := array['shuangbei', 'keelung', 'yilan', 'tainan', 'kaohsiung'];
  week jsonb;
  has_slot boolean;
begin
  select value::jsonb into sched
  from public.xinghong_settings
  where key = 'schedule'
  for update;

  if sched is null then
    return;
  end if;

  rules := coalesce(sched->'rules', '[]'::jsonb);
  if jsonb_typeof(rules) <> 'array' then
    return;
  end if;

  for item in select value from jsonb_array_elements(rules)
  loop
    office := item->>'officeId';
    if office = any (offices) then
      week := coalesce(item->'isoWeekdays', '{}'::jsonb);
      has_slot := exists (
        select 1
        from jsonb_each(week) e
        where jsonb_typeof(e.value) = 'array'
          and jsonb_array_length(e.value) > 0
      );
      if has_slot or coalesce((item->>'capacity')::int, 5) <> 5 then
        kept := kept || jsonb_build_array(item);
      end if;
    else
      kept := kept || jsonb_build_array(item);
    end if;
  end loop;

  update public.xinghong_settings
  set value = jsonb_set(sched, '{rules}', kept)::text
  where key = 'schedule';
end $$;

commit;
