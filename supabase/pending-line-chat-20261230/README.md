# 待核准：面試後台 LINE 聊天室

狀態：**尚未套用**。不要對正式庫直接執行，除非業主同意。

## 會新增什麼

- `xinghong_chat_threads`：每位 LINE userId 一條對話，連到 `xinghong_candidates`
- `xinghong_chat_messages`：面試者／AI／同仁／系統訊息
- `xinghong_chat_events`：用 LINE `webhookEventId` 去重
- 私人 storage bucket `xinghong-line-chat`：保存面試者傳來的圖片與檔案
- 後台用、帶 `p_token` 的函式：列表、讀訊息、已讀、接手、交回
- 只給 service_role 的函式：寫入來訊、記錄 AI／同仁送出、領取 reply token、30 分鐘未回覆自動交回

不修改既有預約、排班、登入函式。

`line-inbox` 會立刻回覆加入好友、`m:promo`、預約選單這幾種固定內容，並用 `xinghong_chat_log_ai` 寫進聊天紀錄。這些事件不轉給 AI；回覆失敗才改轉。人工模式只記錄、不自動回覆。

## AI 助理要怎麼記錄自己送出的訊息

LINE 回覆成功後，用 **service role** 呼叫：

```sql
select public.xinghong_chat_log_ai(
  p_line_user_id := '<LINE userId>',
  p_text := '<送給面試者的文字>',
  p_kind := 'text',
  p_line_message_id := ''
);
```

若只能直接寫資料表，依序執行：

```sql
insert into public.xinghong_chat_threads (line_user_id, candidate_id, display_name)
select c.line_user_id, c.id, coalesce(c.line_name, '')
from public.xinghong_candidates c
where c.line_user_id = '<LINE userId>'
on conflict (line_user_id) do nothing;

insert into public.xinghong_chat_messages (line_user_id, role, sender, body, kind, line_message_id)
values ('<LINE userId>', 'ai', 'AI', '<送給面試者的文字>', 'text', '');

update public.xinghong_chat_threads
set last_text = '<送給面試者的文字>',
    last_role = 'ai',
    last_at = now(),
    updated_at = now()
where line_user_id = '<LINE userId>';
```

`role` 只能是 `candidate`、`ai`、`staff`、`system`。`kind` 只能是 `text`、`image`、`file`。

不要把 LINE channel token 或 service role 寫進前端或這個公開 repo。

## 還原

`rollback.sql` 會刪除聊天紀錄、函式與 bucket。面試者與預約資料不動。
