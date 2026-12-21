-- T189 待核准：LINE 新建候選人不再預設 apply_city = '台中'
-- 狀態：尚未套用。
--
-- 為什麼：面試者第一次傳訊息（還沒選縣市）時，xinghong_touch_line 會建立候選人，
-- 原本把 apply_city 塞成 '台中'。之後回「竹北」等地名沒被辨識時，聊天機器人就把這個預設值
-- 當成面試者選的縣市，直接吐台中時段（Ada Chiu 個案）。
--
-- 改了什麼：
--   1. xinghong_candidates_apply_city_check 允許空字串 ''（未選縣市）。原約束只允許 6 縣市，
--      不放寬的話新 LINE 候選人 insert 會直接失敗。
--   2. xinghong_touch_line 新建候選人時 coalesce(nullif(p_apply_city, ''), '台中')
--      改為 coalesce(nullif(p_apply_city, ''), '')。函式其餘內容與線上版（20261007101600）相同。
--
-- 不改既有資料；不改函式簽章，所以既有 grant／revoke（含 pending-interview-admin-auth-20261208）都保留。

begin;

alter table public.xinghong_candidates
  drop constraint if exists xinghong_candidates_apply_city_check;

alter table public.xinghong_candidates
  add constraint xinghong_candidates_apply_city_check
  check (apply_city = any (array[''::text, '新竹'::text, '桃園'::text, '台中'::text, '彰化'::text, '嘉義'::text, '南投'::text]));

create or replace function public.xinghong_touch_line(
  p_line_user_id text,
  p_line_name text,
  p_job text default null,
  p_apply_city text default null,
  p_phone text default null,
  p_name text default null,
  p_job_picked boolean default null,
  p_pending json default null,
  p_clear_pending boolean default false,
  p_interview_city text default null,
  p_interview_office_id text default null
)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  cid uuid;
  display_name text;
begin
  if nullif(btrim(coalesce(p_line_user_id, '')), '') is null then
    raise exception 'MISSING_LINE_USER';
  end if;
  display_name := coalesce(nullif(btrim(p_line_name), ''), 'LINE面試者');

  select id into cid
  from public.xinghong_candidates
  where line_user_id = btrim(p_line_user_id)
  limit 1;

  if cid is null then
    insert into public.xinghong_candidates(
      name, phone, job, apply_city, source, notes, line_user_id, line_name,
      line_name_picked, line_job_picked, line_pending, interview_city, interview_office_id
    )
    values (
      coalesce(nullif(btrim(p_name), ''), display_name),
      coalesce(nullif(btrim(p_phone), ''), ''),
      coalesce(nullif(p_job, ''), '社宅顧問'),
      coalesce(nullif(p_apply_city, ''), ''),
      '其他',
      '',
      btrim(p_line_user_id),
      display_name,
      nullif(btrim(p_name), '') is not null,
      coalesce(p_job_picked, false),
      case when p_clear_pending then null else p_pending::jsonb end,
      coalesce(nullif(btrim(coalesce(p_interview_city, '')), ''), ''),
      coalesce(nullif(btrim(coalesce(p_interview_office_id, '')), ''), '')
    )
    returning id into cid;
  else
    update public.xinghong_candidates
    set line_name = display_name,
        name = case
          when nullif(btrim(p_name), '') is not null then btrim(p_name)
          when name in ('', 'LINE面試者') then display_name
          else name
        end,
        line_name_picked = case
          when nullif(btrim(p_name), '') is not null then true
          else line_name_picked
        end,
        job = coalesce(nullif(p_job, ''), job),
        line_job_picked = case
          when p_job_picked is true then true
          else line_job_picked
        end,
        apply_city = coalesce(nullif(p_apply_city, ''), apply_city),
        interview_city = case
          when p_interview_city is null then interview_city
          else btrim(p_interview_city)
        end,
        interview_office_id = case
          when p_interview_office_id is null then interview_office_id
          else btrim(p_interview_office_id)
        end,
        phone = case
          when nullif(btrim(coalesce(p_phone, '')), '') is null then phone
          else btrim(p_phone)
        end,
        line_pending = case
          when p_clear_pending then null
          when p_pending is not null then p_pending::jsonb
          else line_pending
        end,
        updated_at = now()
    where id = cid;
  end if;

  update public.xinghong_candidates
  set line_profile_ok = (
        line_name_picked
        and phone ~ '^09[0-9]{8}$'
        and line_job_picked
      )
  where id = cid;

  return json_build_object('id', cid);
end;
$$;

commit;
