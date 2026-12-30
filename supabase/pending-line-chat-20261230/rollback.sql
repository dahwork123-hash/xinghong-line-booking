-- 還原 LINE 聊天室資料表與函式。會刪除已保存的對話紀錄。
-- 不刪 storage 物件以外的面試資料。bucket 內檔案會一併刪除。

begin;

drop function if exists public.xinghong_chat_release(text, text);
drop function if exists public.xinghong_chat_takeover(text, text);
drop function if exists public.xinghong_chat_mark_read(text, text);
drop function if exists public.xinghong_chat_thread(text, text);
drop function if exists public.xinghong_chat_list(text);
drop function if exists public.xinghong_chat_take_reply_token(text);
drop function if exists public.xinghong_chat_log_staff(text, text, text);
drop function if exists public.xinghong_chat_log_ai(text, text, text, text);
drop function if exists public.xinghong_chat_ingest(text, text, text, text, text, text, text, text, text, text);
drop function if exists public.xinghong_chat_release_idle();

drop table if exists public.xinghong_chat_messages;
drop table if exists public.xinghong_chat_threads;
drop table if exists public.xinghong_chat_events;

delete from storage.objects where bucket_id = 'xinghong-line-chat';
delete from storage.buckets where id = 'xinghong-line-chat';

commit;
