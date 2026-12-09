# 待核准：面試後台「後台名單」管理（處長自己加人／移除）

狀態：**尚未套用**（需要為倢核准「可以套用」）。共用 Supabase `xpbownhiedurytlyqszu`。

## 為什麼

`pending-interview-admin-auth-20261208` 之後，誰能登入面試後台由 `xinghong_board_staff` 決定，
但加人／移除只能請人到 SQL Editor 手動下指令。這包讓處長（簡為倢）直接在後台「後台名單」頁管理，
其他人（即使在名單內）看不到也呼叫不了。

## 前提與套用順序

1. **必須先套用** `pending-interview-admin-auth-20261208`（需要 `xinghong_board_staff` 表與 `xinghong_staff_ok`）。
   `apply.sql` 開頭會檢查，缺了就 `raise exception`，整包不會套用。
2. 前端（`index.html` 的 `?v=staff20261209`）**可以先上線**：
   - SQL 未套用時，「後台名單」頁呼叫 `xinghong_staff_list` 會得到 `PGRST202`／404，頁面顯示
     「尚未啟用：資料庫尚未套用後台名單功能」，不報錯、不影響其他頁。
   - 這幾支呼叫**不走** `rpc()` 的相容模式（不會因為找不到函式就把整個後台切回舊呼叫）。
3. 再套用本包 `apply.sql`。

## 檔案

- `apply.sql`：`begin; … commit;`，可重複執行，不改任何既有函式本體。
- `rollback.sql`：drop 本包 5 支函式；**不動** `xinghong_board_staff` 表與資料。

## 函式清單

| 函式 | 誰可執行 | 說明 |
|---|---|---|
| `xinghong_staff_owner_id(p_token) → uuid` | 只有 service_role（函式擁有者） | token 在 `toolbox_sessions` 有效（`expires_at >= now()`），session 對到的 **那一個** `toolbox_accounts.id` 其 `name='簡為倢'` 且 `status='active'`，且該 id 在 `xinghong_board_staff` 內 → 回 user_id，否則 null。同名但停用的帳號一定被擋（判斷的是 session 那一列，不是用名字另外查）。 |
| `xinghong_staff_list(p_token) → json` | anon, authenticated, service_role | `{ok:true, rows:[{user_id, name, team, job_title, status, note, created_at, is_self}]}`，依 `created_at` 排序。 |
| `xinghong_staff_search(p_token, p_q) → json` | 同上 | 只搜 `status='active'`；姓名或處別 `ilike`（`\ % _` 先逸出）；關鍵字去頭尾空白後少於 2 個字回空陣列；最多 40 字、20 筆。**已在名單的人直接排除（不回傳）**，不使用 `already` 標記。回 `{ok:true, rows:[{id, name, team, job_title}]}`。 |
| `xinghong_staff_add(p_token, p_user_id, p_note default null) → json` | 同上 | 目標帳號必須存在且 `status='active'`，否則 `code:'not_found'`。`on conflict do nothing`；已在名單回 `{ok:true, already:true}`，新加入回 `{ok:true, already:false}`。備註去頭尾空白、截到 200 字、空字串存 null。 |
| `xinghong_staff_remove(p_token, p_user_id) → json` | 同上 | 不能移除自己（`code:'self'`）；不在名單回 `{ok:true, removed:false}`。 |

### 權限檢查方式（四支 RPC 共通）

每支第一步都呼叫 `xinghong_staff_owner_id(p_token)`：

- 回 null 且 `xinghong_staff_ok(p_token)` 也是 false（token 無效、過期、帳號停用、不在名單）→
  `{ok:false, error:'請先登入面試後台', code:'auth'}`，前端沿用既有流程回登入畫面。
- 回 null 但 `xinghong_staff_ok(p_token)` 是 true（已登入後台、但不是處長）→
  `{ok:false, error:'只有處長可以管理後台名單', code:'forbidden'}`，前端隱藏入口並導回預設頁。
- 錯誤訊息不透露是哪一項條件不符。

其他錯誤碼：`invalid`（沒給 user_id）、`not_found`（目標帳號不存在或停用）、`self`（移除自己）。

### 前端只是 UI

前端只有在 `xinghong_staff_check` 回 `name === '簡為倢'` 時才顯示入口，進 `#staff` 時再呼叫
`xinghong_staff_list` 確認；**真正的權限判斷全部在 SQL**，改前端或直接呼叫 RPC 都繞不過。

## 安全注意事項

- **絕不回傳 `toolbox_accounts.username`（身分證字號）**、密碼雜湊或其他欄位；四支 RPC 都只用
  `json_build_object` 明列欄位，沒有 `row_to_json(a.*)`／`select *`。前端也不顯示、不存放 username。
- `xinghong_board_staff` 仍是 RLS 開、public/anon/authenticated 全收回，只能透過上述函式改。
- helper `xinghong_staff_owner_id` 只給 service_role，anon 不能直接拿來探測 token。
- 管理者姓名 `'簡為倢'` 寫死在 helper。若日後要換人或加第二位管理者，改 helper 即可（或改成另一張表），前端
  `board.js` 的 `STAFF_OWNER_NAME` 也一併改（前端只影響入口顯示）。
- 處長不能把自己移出名單，避免鎖死；但仍可在 SQL Editor 手動處理（見前一包 README）。

## 套用後驗證

`apply.sql` 結尾有註解形式的驗證查詢（不需要任何資料）：

```sql
-- anon / authenticated 對名單表應全部 false
select r.role,
       has_table_privilege(r.role, 'public.xinghong_board_staff', 'select') as can_select,
       has_table_privilege(r.role, 'public.xinghong_board_staff', 'insert') as can_insert,
       has_table_privilege(r.role, 'public.xinghong_board_staff', 'update') as can_update,
       has_table_privilege(r.role, 'public.xinghong_board_staff', 'delete') as can_delete
from (values ('anon'), ('authenticated')) as r(role);

-- 五支函式都存在；owner_id 的 anon_exec 應為 false，其餘四支為 true
select f.sig, to_regprocedure(f.sig) is not null as exists,
       case when to_regprocedure(f.sig) is not null
            then has_function_privilege('anon', to_regprocedure(f.sig), 'execute') end as anon_exec
from (values ('public.xinghong_staff_owner_id(text)'), ('public.xinghong_staff_list(text)'),
             ('public.xinghong_staff_search(text, text)'), ('public.xinghong_staff_add(text, uuid, text)'),
             ('public.xinghong_staff_remove(text, uuid)')) as f(sig);

-- 無效 token 應回 code 'auth'
select public.xinghong_staff_list('not-a-real-token');
```

前端實測：

1. 簡為倢登入 → 左側與底部出現「後台名單」→ 可看到名單、本人那列標「本人」、無移除鈕。
2. 搜尋姓名或處別（至少 2 個字）→ 加入 → 名單更新；再搜同一人不會出現。
3. 移除一位 → 確認對話顯示姓名 → 名單更新。
4. 其他名單內的人登入 → 看不到入口；手動輸入 `#staff` 會被導回預設頁。
5. 打開瀏覽器開發者工具看回應，確認沒有 `username` 欄位。

## 回復

執行 `rollback.sql`。只 drop 本包 5 支函式，名單表與資料保留；前端「後台名單」頁會顯示「尚未啟用」，其他頁照常。
