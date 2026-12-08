# 待核准：面試後台登入（工具箱帳號）＋收回 xinghong_* 匿名權限

狀態：**尚未套用**（需要為倢核准「可以套用」）。共用 Supabase `xpbownhiedurytlyqszu`。

## 為什麼

`board.js` 用 publishable（anon）key 直接呼叫 20 多個 `xinghong_*` SECURITY DEFINER 函式，後台沒有登入：
任何拿到網址的人都能讀候選人姓名、電話，刪候選人、改排程、解除處長 LINE 綁定。
LINE 專用函式（`xinghong_touch_line`、`xinghong_line_book`、`xinghong_bind_director`…）也開放 anon，
任何人都能冒用 LINE userId 預約／取消、綁定處長。

## 檔案

- `apply.sql`：`begin; … commit;`，可重複執行。
  1. 新表 `public.xinghong_board_staff(user_id → toolbox_accounts.id)`：可以用面試後台的人。RLS 開、public/anon/authenticated 全收回。初始名單只有工具箱帳號 `name='簡為倢' and status='active'`。
  2. `xinghong_staff_ok(p_token) → boolean`：token 在 `toolbox_sessions` 有效（`expires_at >= now()`）、帳號 `status='active'`、且在名單內。只有 service_role／函式擁有者能呼叫。
  3. `xinghong_staff_check(p_token) → json`：回 `{ok:true, name}` 或 `{ok:false, error:'沒有面試後台權限'}`。anon 可呼叫（前端登入後用）。
  4. 後台用到的 14 支函式各加一個帶 token 的多載（同名、第一個參數 `p_token text`、其餘參數與預設值完全相同、回傳同型別 json）。token 不合格回 `{"ok":false,"error":"請先登入面試後台","code":"auth"}`；合格就用**具名參數**呼叫原函式。anon 可呼叫。
  5. 原本（不帶 token）的 28 支 `xinghong_*` 全部收回 public／anon／authenticated，只給 service_role。最後跑一段檢查，若還有 anon 可執行的 `xinghong_*`（排除帶 token 多載與 `xinghong_staff_check`）會 `raise warning` 列出。
- `rollback.sql`：drop 14 個帶 token 多載、`xinghong_staff_check`、`xinghong_staff_ok`、`xinghong_board_staff`；把原本 anon=true 的 22 支 grant 回 anon/authenticated；原本就沒有 anon 的 6 支（claim_candidate_notices、director_office、mark_candidate_notice、office_id_canon、release_candidate_notice、request_human）只確保 service_role，不多給。

不改任何原函式本體；不改 Edge Function（它們用 `SUPABASE_SERVICE_ROLE_KEY`，不受影響）。

## 前端相容

前端（board.js `?v=auth20261208`）一律帶 `p_token` 呼叫：

- SQL **未套用**：帶 token 的多載不存在 → PostgREST 回 `PGRST202`／404 → 前端改用舊呼叫重試並記住（本次載入都走舊呼叫）；`xinghong_staff_check` 不存在時，只要 `toolbox_enter` 成功就視同有權限（console.info 會寫「相容模式」）。
- SQL **已套用**：帶 token → 新多載；回 `code='auth'` 時清 session、回登入畫面。
- 執行 rollback 後：前端自動回到相容模式，照常可用（但又不需權限）。

所以**可以先上前端、再套 SQL**；順序反過來（先套 SQL、舊前端還在快取）會讓舊前端全部失敗（permission denied），請先上前端。

## PostgREST 多載檢查

PostgREST 依「request body 裡的參數名稱」挑函式：候選函式必須「所有沒預設值的參數都有給」且「給的每個名稱都是它的參數」。

- 新多載的 `p_token` **沒有預設值**。所以：
  - 不帶 `p_token`（Edge Function、相容模式）→ 新多載缺必填參數，不會被選中，只對到原多載。
  - 帶 `p_token` → 原多載沒有 `p_token` 這個參數，不會被選中，只對到新多載。
- 有預設值的 4 支逐一檢查「只給部分具名參數」的情況：
  | 函式 | 原多載預設參數 | 新多載預設參數 | 只給部分參數時會不會兩個都符合 |
  |---|---|---|---|
  | xinghong_assign | p_office_id | p_office_id | 不會：是否含 p_token 決定唯一 |
  | xinghong_set_line_mode | p_line_name | p_line_name | 不會（同上） |
  | xinghong_save_candidate | p_line_user_id, p_line_name | 同左 | 不會（同上） |
  | xinghong_set_booking_outcome | p_no_show, p_result, p_note | 同左 | 不會（同上） |
- 新多載內部呼叫原函式一律具名（`p_xxx => p_xxx`，不含 p_token），SQL 端也只會對到原多載。
- **SQL 層的位置參數呼叫**（不是 PostgREST）：`xinghong_set_line_mode('a','b','c')` 這種三個 text 的位置呼叫在 SQL 裡會同時符合 `(text,text,text)` 與 `(text,text,text,text default)` → `function is not unique`。repo 內 migrations／pending SQL 沒有任何函式以位置參數呼叫這 14 支（已 rg 確認），Edge Function 都走 PostgREST 具名參數，所以沒有影響；之後若在 SQL Editor 手動測試請用具名參數。

## 誰在呼叫（套用後）

前端呼叫者已用 `rg 'rpc\("xinghong_' board.js` 確認；Edge Function 呼叫者已用 `rg xinghong_ supabase/functions` 確認，三支 Edge Function 都用 `SUPABASE_SERVICE_ROLE_KEY` 建 client。repo 內除 board.js 與 supabase/functions 之外沒有其他 `xinghong_*` 呼叫者。**沒有發現非 service_role 的 LINE 函式呼叫者。**

| 函式 | 誰在呼叫 | 套用後仍可匿名呼叫？ | 理由 |
|---|---|---|---|
| xinghong_board() | 後台、LINE webhook、line-remind、line-notify | 否 | 後台改走帶 token 多載；Edge Function 是 service_role |
| xinghong_assign(…) | 後台 | 否 | 後台改走帶 token 多載 |
| xinghong_cancel(uuid) | 後台 | 否 | 同上 |
| xinghong_save_schedule(json) | 後台 | 否 | 同上 |
| xinghong_reschedule_bookings(…) | 後台 | 否 | 同上 |
| xinghong_due_reminders() | 後台、line-remind（排程） | 否 | 後台帶 token；排程是 service_role |
| xinghong_interview_stats(date,date) | 後台 | 否 | 後台帶 token |
| xinghong_unbind_director_by_id(text) | 後台 | 否 | 同上 |
| xinghong_resolve_human(uuid) | 後台 | 否 | 同上 |
| xinghong_set_line_mode(…) | 後台、LINE webhook | 否 | 後台帶 token；webhook 是 service_role |
| xinghong_queue_candidate_notice(uuid) | 後台 | 否 | 後台帶 token |
| xinghong_delete_candidate(uuid) | 後台 | 否 | 同上 |
| xinghong_save_candidate(…) | 後台 | 否 | 同上 |
| xinghong_set_booking_outcome(…) | 後台 | 否 | 同上 |
| xinghong_touch_line(…) | LINE webhook | 否 | 只有 service_role 呼叫 |
| xinghong_line_book(…) | LINE webhook | 否 | 同上 |
| xinghong_cancel_by_line(text) | LINE webhook | 否 | 同上 |
| xinghong_bind_director(…) | LINE webhook | 否 | 同上 |
| xinghong_unbind_director(text) | LINE webhook | 否 | 同上 |
| xinghong_request_human(…) | LINE webhook | 否（原本就沒有） | 同上 |
| xinghong_mark_director_notice(uuid,text) | LINE webhook、line-remind | 否 | 同上 |
| xinghong_mark_reminded(uuid) | line-remind（排程） | 否 | 同上 |
| xinghong_due_director_notices() | line-remind（排程） | 否 | 同上 |
| xinghong_claim_candidate_notices() | line-notify、line-remind | 否（原本就沒有） | 同上 |
| xinghong_mark_candidate_notice(uuid) | line-notify、line-remind | 否（原本就沒有） | 同上 |
| xinghong_release_candidate_notice(uuid) | line-notify、line-remind | 否（原本就沒有） | 同上 |
| xinghong_director_office(text) | 資料庫內部 helper（repo 內無呼叫者） | 否（原本就沒有） | 只給 service_role |
| xinghong_office_id_canon(text) | 資料庫內部 helper（repo 內無呼叫者） | 否（原本就沒有） | 只給 service_role |
| xinghong_staff_ok(text) | 帶 token 多載內部 | 否 | 只給 service_role |
| **14 個帶 token 多載** | 後台 | **是** | 函式內先檢查 `xinghong_staff_ok`，不合格回 `code='auth'` |
| **xinghong_staff_check(text)** | 後台登入 | **是** | 只回 ok／姓名，不含其他資料 |

**結論：沒有任何 xinghong 函式保留匿名執行，除了 14 個帶 token 多載與 `xinghong_staff_check`。**

## 加人／移除（處長決定後）

用工具箱姓名查 id（不要用身分證）：

```sql
-- 先確認只有一個符合的帳號
select id, name, team, status from public.toolbox_accounts where name = '王小明';

-- 加入
insert into public.xinghong_board_staff (user_id, note)
select id, '處長核准 YYYY-MM-DD'
from public.toolbox_accounts
where name = '王小明' and status = 'active'
on conflict (user_id) do nothing;

-- 移除
delete from public.xinghong_board_staff
where user_id in (select id from public.toolbox_accounts where name = '王小明');

-- 目前名單
select a.name, a.team, a.status, s.note, s.created_at
from public.xinghong_board_staff s join public.toolbox_accounts a on a.id = s.user_id
order by s.created_at;
```

同名多人時，第一行查詢會看到多筆，請改用 `where id = '<uuid>'`。

## 套用後確認

```sql
-- 應只列出 14 個帶 token 多載＋xinghong_staff_check
select p.oid::regprocedure
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname like 'xinghong\_%'
  and has_function_privilege('anon', p.oid, 'execute')
order by 1;

-- 初始名單應有簡為倢
select a.name from public.xinghong_board_staff s join public.toolbox_accounts a on a.id = s.user_id;
```

並在 LINE 實測一次：預約、取消、轉人工、處長綁定、提醒排程（Edge Function 走 service_role，應不受影響）。

## 已知限制

- `toolbox_enter` 登入時會刪除該帳號所有舊 session（單一登入）。所以在面試後台登入會把同帳號的工具箱登出，反之亦然（被踢掉的一方下次操作會回登入畫面）。
- token 放在 sessionStorage：關分頁就要重登。處長個人頁（`?dir=`）連結改為 `rel="opener"`，從後台點開會帶著 session；直接開網址或另開新視窗需要登入（也會踢掉原分頁的 session）。
- `line-notify` Edge Function `verify_jwt = false`，任何人仍可觸發「把已排隊的面試者通知寄出」（不能新增內容，只會寄已排隊的），本次不改 Edge Function。
