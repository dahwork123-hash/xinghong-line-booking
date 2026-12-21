-- 還原（T192）：把 2026-12-24 放回「全部縣市停面」，並從 closedDatesByCity['嘉義'] 移除
-- 可重複執行。單一交易。
--   1. 全域 closedDates 加回 '2026-12-24'（去重排序）
--   2. closedDatesByCity['嘉義'] 移除 '2026-12-24'；嘉義變空陣列就刪掉 '嘉義' key；
--      closedDatesByCity 變空物件就整個刪掉該欄位（回到舊格式）。
-- 其他縣市的分縣市停面日期保留。

begin;

do $$
declare
  col_type text;
  sched jsonb;
  global_dates jsonb;
  by_city jsonb;
  chiayi jsonb;
  next_sched jsonb;
begin
  select data_type into col_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'xinghong_settings' and column_name = 'value';
  if col_type is null then
    raise exception 'T192 rollback: 找不到 public.xinghong_settings.value 欄位';
  end if;

  select value::jsonb into sched
  from public.xinghong_settings
  where key = 'schedule'
  for update;
  if sched is null then
    raise exception 'T192 rollback: xinghong_settings 沒有 key = schedule 的資料，未做任何變更';
  end if;

  raise notice 'T192 rollback before: closedDates=% closedDatesByCity=%', sched->'closedDates', sched->'closedDatesByCity';

  -- 1. 全域 closedDates 加回 2026-12-24（去重排序）
  select coalesce(jsonb_agg(d order by d), '[]'::jsonb) into global_dates
  from (
    select distinct d
    from (
      select jsonb_array_elements_text(
        case when jsonb_typeof(sched->'closedDates') = 'array' then sched->'closedDates' else '[]'::jsonb end
      ) as d
      union all
      select '2026-12-24'
    ) u
  ) s;

  -- 2. 嘉義移除 2026-12-24
  by_city := case when jsonb_typeof(sched->'closedDatesByCity') = 'object' then sched->'closedDatesByCity' else '{}'::jsonb end;
  select coalesce(jsonb_agg(d order by d), '[]'::jsonb) into chiayi
  from (
    select distinct d
    from jsonb_array_elements_text(
      case when jsonb_typeof(by_city->'嘉義') = 'array' then by_city->'嘉義' else '[]'::jsonb end
    ) as t(d)
    where d <> '2026-12-24'
  ) s;
  if jsonb_array_length(chiayi) = 0 then
    by_city := by_city - '嘉義';
  else
    by_city := by_city || jsonb_build_object('嘉義', chiayi);
  end if;

  next_sched := sched || jsonb_build_object('closedDates', global_dates);
  if by_city = '{}'::jsonb then
    next_sched := next_sched - 'closedDatesByCity';
  else
    next_sched := next_sched || jsonb_build_object('closedDatesByCity', by_city);
  end if;

  execute format('update public.xinghong_settings set value = ($1)::%s where key = %L', col_type, 'schedule')
    using next_sched::text;

  raise notice 'T192 rollback after:  closedDates=% closedDatesByCity=%', global_dates, next_sched->'closedDatesByCity';
end;
$$;

select value::jsonb->'closedDates' as closed_dates,
       value::jsonb->'closedDatesByCity' as closed_dates_by_city
from public.xinghong_settings
where key = 'schedule';

commit;
