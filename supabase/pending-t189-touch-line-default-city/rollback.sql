-- T189 還原：xinghong_touch_line 新建候選人恢復 coalesce(nullif(p_apply_city, ''), '台中')。
--
-- 注意：apply.sql 放寬的 apply_city 約束（允許 ''）這裡「刻意不還原」。
-- 套用期間新建、還沒選縣市的 LINE 候選人 apply_city 會是 ''；若把約束改回只允許 6 縣市，
-- 即使用 NOT VALID，之後對這些列的任何 UPDATE（xinghong_touch_line 每次都會 update）都會失敗。
-- 本還原不改資料。若確定要完整還原約束，請先人工處理 apply_city = '' 的列，再手動執行：
--   alter table public.xinghong_candidates drop constraint if exists xinghong_candidates_apply_city_check;
--   alter table public.xinghong_candidates add constraint xinghong_candidates_apply_city_check
--     check (apply_city = any (array['新竹'::text, '桃園'::text, '台中'::text, '彰化'::text, '嘉義'::text, '南投'::text]));

begin;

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
      coalesce(nullif(p_apply_city, ''), '台中'),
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
