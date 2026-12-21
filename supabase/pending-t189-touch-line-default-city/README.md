# 待核准（T189）：LINE 新建候選人不再預設 apply_city = 台中

狀態：**尚未套用**。

## 為什麼

`xinghong_touch_line` 在面試者第一次傳 LINE（還沒選縣市）時建立候選人，`apply_city` 被塞成 `'台中'`。
聊天機器人把這個預設值當成面試者選的縣市，收完姓名手機就直接吐台中時段（Ada Chiu 回「竹北」的個案）。

## 檔案

- `apply.sql`
  1. `xinghong_candidates_apply_city_check` 多允許 `''`（未選縣市）。**必要**：原約束只允許 6 縣市，
     不放寬的話新 LINE 候選人的 insert 會失敗。
  2. `xinghong_touch_line` 新建分支 `coalesce(nullif(p_apply_city, ''), '台中')` → `''`。
     其餘內容與 `migrations/20261007101600_interview_office_and_city.sql` 相同；簽章不變，grant／revoke 保留。
  - 不改既有資料。
- `rollback.sql`：函式還原為 `'台中'` 預設。約束刻意不還原（理由見檔頭註解）。

## 與程式的關係

`chat-offer.js` 的 `replyFor` 已經會忽略「`source='其他'` 且 `interview_city=''` 且 `apply_city='台中'`」的預設值，
所以程式可先上線，不依賴本 SQL。套用本 SQL 後，新 LINE 候選人在選縣市前的 `apply_city` 會是 `''`；
後台列表／統計對這些人會顯示空白縣市（通知主管時 index.ts 仍 fallback 台中）。
