-- 待核准：星鴻面試後台 LINE 聊天室
-- 尚未套用。不改既有 xinghong_* 函式本體。
-- 新表只給 security definer 函式與 service_role 使用；匿名不能直接讀寫。

begin;

create table if not exists public.xinghong_chat_events (
  webhook_event_id text primary key,
  line_user_id text not null default '',
  received_at timestamptz not null default now()
);

create table if not exists public.xinghong_chat_threads (
  line_user_id text primary key,
  candidate_id uuid references public.xinghong_candidates(id) on delete set null,
  display_name text not null default '',
  last_text text not null default '',
  last_role text not null default '',
  last_at timestamptz,
  unread integer not null default 0,
  reply_token text,
  reply_token_at timestamptz,
  human_idle_at timestamptz,
  waiting_notice_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.xinghong_chat_messages (
  id uuid primary key default gen_random_uuid(),
  line_user_id text not null references public.xinghong_chat_threads(line_user_id) on delete cascade,
  role text not null check (role in ('candidate', 'ai', 'staff', 'system')),
  sender text not null default '',
  body text not null default '',
  kind text not null default 'text' check (kind in ('text', 'image', 'file')),
  line_message_id text not null default '',
  storage_path text not null default '',
  content_type text not null default '',
  filename text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists xinghong_chat_messages_thread_idx
  on public.xinghong_chat_messages (line_user_id, created_at);

create index if not exists xinghong_chat_threads_last_idx
  on public.xinghong_chat_threads (last_at desc nulls last);

alter table public.xinghong_chat_events enable row level security;
alter table public.xinghong_chat_threads enable row level security;
alter table public.xinghong_chat_messages enable row level security;
revoke all on table public.xinghong_chat_events from public, anon, authenticated;
revoke all on table public.xinghong_chat_threads from public, anon, authenticated;
revoke all on table public.xinghong_chat_messages from public, anon, authenticated;

insert into storage.buckets (id, name, public)
values ('xinghong-line-chat', 'xinghong-line-chat', false)
on conflict (id) do update set public = false;

-- 人工超過 30 分鐘沒有同仁回覆，交回自動。
create or replace function public.xinghong_chat_release_idle()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer := 0;
  rec record;
begin
  for rec in
    select t.line_user_id
    from public.xinghong_chat_threads t
    join public.xinghong_candidates c on c.line_user_id = t.line_user_id
    where c.line_mode = 'human'
      and t.human_idle_at is not null
      and t.human_idle_at <= now()
  loop
    update public.xinghong_candidates
    set line_mode = 'auto', updated_at = now()
    where line_user_id = rec.line_user_id;
    update public.xinghong_chat_threads
    set human_idle_at = null, updated_at = now()
    where line_user_id = rec.line_user_id;
    insert into public.xinghong_chat_messages(line_user_id, role, sender, body, kind)
    values (rec.line_user_id, 'system', '', '同仁超過 30 分鐘未回覆，已自動交回 AI。', 'text');
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function public.xinghong_chat_ingest(
  p_line_user_id text,
  p_display_name text,
  p_event_id text,
  p_reply_token text,
  p_text text,
  p_kind text,
  p_line_message_id text,
  p_storage_path text default '',
  p_content_type text default '',
  p_filename text default ''
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  uid text := btrim(coalesce(p_line_user_id, ''));
  cid uuid;
  mode text;
  preview text := left(coalesce(p_text, ''), 4900);
  kind text := case when p_kind in ('text', 'image', 'file') then p_kind else 'text' end;
  notify boolean := false;
  inserted integer := 0;
begin
  if uid = '' then
    raise exception 'MISSING_LINE_USER';
  end if;
  if nullif(btrim(coalesce(p_event_id, '')), '') is not null then
    insert into public.xinghong_chat_events(webhook_event_id, line_user_id)
    values (btrim(p_event_id), uid)
    on conflict (webhook_event_id) do nothing;
    get diagnostics inserted = row_count;
    if inserted = 0 then
      return json_build_object('duplicate', true, 'forward', false, 'notify', false);
    end if;
  end if;

  perform public.xinghong_chat_release_idle();
  perform public.xinghong_touch_line(uid, coalesce(p_display_name, ''), null, null, null);

  select id, line_mode into cid, mode
  from public.xinghong_candidates
  where line_user_id = uid
  limit 1;

  insert into public.xinghong_chat_threads(line_user_id, candidate_id, display_name)
  values (uid, cid, coalesce(nullif(btrim(p_display_name), ''), ''))
  on conflict (line_user_id) do update
    set candidate_id = coalesce(excluded.candidate_id, public.xinghong_chat_threads.candidate_id),
        display_name = case
          when nullif(btrim(excluded.display_name), '') is null then public.xinghong_chat_threads.display_name
          else excluded.display_name
        end,
        updated_at = now();

  insert into public.xinghong_chat_messages(
    line_user_id, role, sender, body, kind, line_message_id, storage_path, content_type, filename
  ) values (
    uid, 'candidate', coalesce(p_display_name, ''), preview, kind,
    coalesce(p_line_message_id, ''), coalesce(p_storage_path, ''), coalesce(p_content_type, ''), coalesce(p_filename, '')
  );

  update public.xinghong_chat_threads
  set last_text = preview,
      last_role = 'candidate',
      last_at = now(),
      unread = unread + 1,
      reply_token = nullif(btrim(coalesce(p_reply_token, '')), ''),
      reply_token_at = case when nullif(btrim(coalesce(p_reply_token, '')), '') is null then reply_token_at else now() end,
      updated_at = now()
  where line_user_id = uid;

  if mode = 'human' then
    update public.xinghong_chat_threads
    set waiting_notice_at = now()
    where line_user_id = uid
      and (waiting_notice_at is null or waiting_notice_at <= now() - interval '2 minutes');
    get diagnostics inserted = row_count;
    notify := inserted > 0;
  end if;

  return json_build_object(
    'duplicate', false,
    'forward', coalesce(mode, 'auto') <> 'human',
    'notify', notify,
    'line_mode', coalesce(mode, 'auto'),
    'candidate_id', cid,
    'text', preview
  );
end;
$$;

-- AI 送出回覆後呼叫這支，或用同等 INSERT（見 README）。
create or replace function public.xinghong_chat_log_ai(
  p_line_user_id text,
  p_text text,
  p_kind text default 'text',
  p_line_message_id text default ''
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  uid text := btrim(coalesce(p_line_user_id, ''));
  preview text := left(coalesce(p_text, ''), 4900);
  kind text := case when p_kind in ('text', 'image', 'file') then p_kind else 'text' end;
  cid uuid;
begin
  if uid = '' or preview = '' then
    raise exception 'MISSING_MESSAGE';
  end if;
  select id into cid from public.xinghong_candidates where line_user_id = uid limit 1;
  insert into public.xinghong_chat_threads(line_user_id, candidate_id, display_name)
  values (uid, cid, '')
  on conflict (line_user_id) do nothing;
  insert into public.xinghong_chat_messages(line_user_id, role, sender, body, kind, line_message_id)
  values (uid, 'ai', 'AI', preview, kind, coalesce(p_line_message_id, ''));
  update public.xinghong_chat_threads
  set last_text = preview, last_role = 'ai', last_at = now(), updated_at = now()
  where line_user_id = uid;
  return json_build_object('ok', true);
end;
$$;

create or replace function public.xinghong_chat_log_staff(
  p_line_user_id text,
  p_sender text,
  p_text text
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  uid text := btrim(coalesce(p_line_user_id, ''));
  preview text := left(btrim(coalesce(p_text, '')), 4900);
begin
  if uid = '' or preview = '' then
    raise exception 'MISSING_MESSAGE';
  end if;
  insert into public.xinghong_chat_threads(line_user_id, display_name)
  values (uid, '')
  on conflict (line_user_id) do nothing;
  insert into public.xinghong_chat_messages(line_user_id, role, sender, body, kind)
  values (uid, 'staff', left(coalesce(p_sender, ''), 40), preview, 'text');
  update public.xinghong_chat_threads
  set last_text = preview,
      last_role = 'staff',
      last_at = now(),
      unread = 0,
      reply_token = null,
      reply_token_at = null,
      human_idle_at = now() + interval '30 minutes',
      updated_at = now()
  where line_user_id = uid;
  return json_build_object('ok', true);
end;
$$;

create or replace function public.xinghong_chat_take_reply_token(p_line_user_id text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  tok text;
  at timestamptz;
begin
  select reply_token, reply_token_at into tok, at
  from public.xinghong_chat_threads
  where line_user_id = btrim(p_line_user_id)
  for update;
  update public.xinghong_chat_threads
  set reply_token = null, reply_token_at = null
  where line_user_id = btrim(p_line_user_id);
  if tok is null or at is null or at < now() - interval '45 seconds' then
    return json_build_object('reply_token', '');
  end if;
  return json_build_object('reply_token', tok);
end;
$$;

create or replace function public.xinghong_chat_list(p_token text)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  perform public.xinghong_chat_release_idle();
  return json_build_object(
    'ok', true,
    'threads', coalesce((
      select json_agg(row_to_json(x) order by x.last_at desc nulls last)
      from (
        select
          t.line_user_id,
          t.candidate_id,
          coalesce(nullif(c.name, ''), nullif(t.display_name, ''), c.line_name, 'LINE 好友') as name,
          coalesce(c.line_name, t.display_name, '') as line_name,
          coalesce(c.phone, '') as phone,
          coalesce(nullif(c.interview_city, ''), c.apply_city, '') as city,
          coalesce(c.line_mode, 'auto') as line_mode,
          c.human_requested_at,
          t.last_text,
          t.last_role,
          t.last_at,
          t.unread
        from public.xinghong_chat_threads t
        left join public.xinghong_candidates c on c.id = t.candidate_id or c.line_user_id = t.line_user_id
      ) x
    ), '[]'::json)
  );
end;
$$;

create or replace function public.xinghong_chat_thread(p_token text, p_line_user_id text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  uid text := btrim(coalesce(p_line_user_id, ''));
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  perform public.xinghong_chat_release_idle();
  return json_build_object(
    'ok', true,
    'messages', coalesce((
      select json_agg(row_to_json(m) order by m.created_at, m.id)
      from (
        select id, role, sender, body, kind, storage_path, filename, created_at
        from public.xinghong_chat_messages
        where line_user_id = uid
        order by created_at, id
        limit 300
      ) m
    ), '[]'::json)
  );
end;
$$;

create or replace function public.xinghong_chat_mark_read(p_token text, p_line_user_id text)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  update public.xinghong_chat_threads
  set unread = 0, updated_at = now()
  where line_user_id = btrim(p_line_user_id);
  return json_build_object('ok', true);
end;
$$;

create or replace function public.xinghong_chat_takeover(p_token text, p_line_user_id text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  uid text := btrim(coalesce(p_line_user_id, ''));
  staff text := '';
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  select a.name into staff
  from public.toolbox_sessions s
  join public.toolbox_accounts a on a.id = s.user_id
  where s.token = trim(p_token);
  perform public.xinghong_set_line_mode(uid, 'human', '');
  insert into public.xinghong_chat_threads(line_user_id, display_name, human_idle_at)
  values (uid, '', now() + interval '30 minutes')
  on conflict (line_user_id) do update
    set human_idle_at = now() + interval '30 minutes', updated_at = now();
  insert into public.xinghong_chat_messages(line_user_id, role, sender, body, kind)
  values (uid, 'system', coalesce(staff, ''), coalesce(nullif(staff, ''), '同仁') || ' 已接手，AI 停止自動回覆。', 'text');
  return json_build_object('ok', true, 'line_mode', 'human');
end;
$$;

create or replace function public.xinghong_chat_release(p_token text, p_line_user_id text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  uid text := btrim(coalesce(p_line_user_id, ''));
begin
  if not public.xinghong_staff_ok(p_token) then
    return json_build_object('ok', false, 'error', '請先登入面試後台', 'code', 'auth');
  end if;
  perform public.xinghong_set_line_mode(uid, 'auto', '');
  update public.xinghong_chat_threads
  set human_idle_at = null, updated_at = now()
  where line_user_id = uid;
  insert into public.xinghong_chat_messages(line_user_id, role, sender, body, kind)
  values (uid, 'system', '', '已交回 AI。下一則訊息會再請 AI 回覆。', 'text');
  return json_build_object('ok', true, 'line_mode', 'auto');
end;
$$;

revoke all on function public.xinghong_chat_release_idle() from public, anon, authenticated;
revoke all on function public.xinghong_chat_ingest(text, text, text, text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.xinghong_chat_log_ai(text, text, text, text) from public, anon, authenticated;
revoke all on function public.xinghong_chat_log_staff(text, text, text) from public, anon, authenticated;
revoke all on function public.xinghong_chat_take_reply_token(text) from public, anon, authenticated;
grant execute on function public.xinghong_chat_release_idle() to service_role;
grant execute on function public.xinghong_chat_ingest(text, text, text, text, text, text, text, text, text, text) to service_role;
grant execute on function public.xinghong_chat_log_ai(text, text, text, text) to service_role;
grant execute on function public.xinghong_chat_log_staff(text, text, text) to service_role;
grant execute on function public.xinghong_chat_take_reply_token(text) to service_role;

revoke all on function public.xinghong_chat_list(text) from public;
revoke all on function public.xinghong_chat_thread(text, text) from public;
revoke all on function public.xinghong_chat_mark_read(text, text) from public;
revoke all on function public.xinghong_chat_takeover(text, text) from public;
revoke all on function public.xinghong_chat_release(text, text) from public;
grant execute on function public.xinghong_chat_list(text) to anon, authenticated, service_role;
grant execute on function public.xinghong_chat_thread(text, text) to anon, authenticated, service_role;
grant execute on function public.xinghong_chat_mark_read(text, text) to anon, authenticated, service_role;
grant execute on function public.xinghong_chat_takeover(text, text) to anon, authenticated, service_role;
grant execute on function public.xinghong_chat_release(text, text) to anon, authenticated, service_role;

commit;
