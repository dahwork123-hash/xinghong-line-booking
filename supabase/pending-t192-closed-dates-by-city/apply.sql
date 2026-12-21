-- 待核准（T192）：2026-12-24 從「全部縣市停面」改為只有「嘉義」停面
-- 狀態：尚未套用。可重複執行（idempotent）。單一交易。
--
-- 做的事（只動 public.xinghong_settings key='schedule' 的 JSON）：
--   1. 全域 closedDates 移除 '2026-12-24'（其餘全域日期，例如 '2026-11-13'，原樣保留）
--   2. closedDatesByCity['嘉義'] 加入 '2026-12-24'（去重排序；其他縣市既有設定保留）
-- 其他欄位（directors / rules / assignments …）完全不動。
-- 注意：先上線新版 chat-offer.js（認得 closedDatesByCity）再套本 SQL，
--       否則舊版機器人會看不到嘉義的停面，嘉義 12/24 會變成可預約。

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
    raise exception 'T192: 找不到 public.xinghong_settings.value 欄位';
  end if;

  select value::jsonb into sched
  from public.xinghong_settings
  where key = 'schedule'
  for update;
  if sched is null then
    raise exception 'T192: xinghong_settings 沒有 key = schedule 的資料，未做任何變更';
  end if;

  raise notice 'T192 before: closedDates=% closedDatesByCity=%', sched->'closedDates', sched->'closedDatesByCity';

  -- 1. 全域 closedDates 去掉 2026-12-24（去重排序）
  select coalesce(jsonb_agg(d order by d), '[]'::jsonb) into global_dates
  from (
    select distinct d
    from jsonb_array_elements_text(
      case when jsonb_typeof(sched->'closedDates') = 'array' then sched->'closedDates' else '[]'::jsonb end
    ) as t(d)
    where d <> '2026-12-24'
  ) s;

  -- 2. closedDatesByCity['嘉義'] 加 2026-12-24（去重排序）
  by_city := case when jsonb_typeof(sched->'closedDatesByCity') = 'object' then sched->'closedDatesByCity' else '{}'::jsonb end;
  select coalesce(jsonb_agg(d order by d), '[]'::jsonb) into chiayi
  from (
    select distinct d
    from (
      select jsonb_array_elements_text(
        case when jsonb_typeof(by_city->'嘉義') = 'array' then by_city->'嘉義' else '[]'::jsonb end
      ) as d
      union all
      select '2026-12-24'
    ) u
  ) s;
  by_city := by_city || jsonb_build_object('嘉義', chiayi);

  next_sched := sched || jsonb_build_object('closedDates', global_dates, 'closedDatesByCity', by_city);

  execute format('update public.xinghong_settings set value = ($1)::%s where key = %L', col_type, 'schedule')
    using next_sched::text;

  raise notice 'T192 after:  closedDates=% closedDatesByCity=%', global_dates, by_city;
end;
$$;

-- 檢查結果
select value::jsonb->'closedDates' as closed_dates,
       value::jsonb->'closedDatesByCity' as closed_dates_by_city
from public.xinghong_settings
where key = 'schedule';

commit;
