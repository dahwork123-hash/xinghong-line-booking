# 面試 LINE@ 點選式預約：測試模式

只對白名單 LINE userId 開啟（環境變數 `XINGHONG_TAP_TEST_USERS`，逗號分隔；沒設時預設為為倢的 userId）。
其他人完全走原本的文字對話流程（`buildLineReply({ tapMenu: false })`），也不會收到新的圖文選單。

## 測試者怎麼用
1. 在面試 LINE@ 輸入「測試面試」→ 下方圖文選單只對自己換成：預約／取消、我的面試、人工服務。
2. 預約／取消 → 我要預約 → 輸入姓名 → 輸入手機 → 點縣市 → 點日期 → 點時段 → 點地點 → 核對 → 確認（或「修改日期」從日期重選）。
3. 南投：先問要到台中或彰化，點選後繼續。
4. 每則回覆最後都有「結束測試」；點了就移除自己的測試選單、清掉測試狀態。30 分鐘沒動作會自動結束。

## 測試模式不會做的事
- 不寫入正式預約（xinghong_line_book）、不取消正式預約、不改面試者資料、不轉人工、不推播給處長或同仁。
- 測試狀態只存一列 `xinghong_settings`，key = `tap_test:<userId>`；結束測試時刪除。

## 部署（需有 Supabase 專案權限）
```
supabase functions deploy line-webhook --project-ref xpbownhiedurytlyqszu --no-verify-jwt
supabase secrets set XINGHONG_TAP_TEST_USERS=<面試 OA 上的 userId> --project-ref xpbownhiedurytlyqszu   # 選用
```
注意：LINE userId 是「每個提供者（provider）」不同。若面試 OA 與其他 OA 不在同一個 provider，
預設 userId 會對不上；這時在面試 OA 輸入「測試面試」，到函式 log 找
`tap_test start requested by non-whitelisted user U...`，把那個 userId 設進 `XINGHONG_TAP_TEST_USERS`。

## 正式上線要改的地方（尚未做）
- `index.ts`：一般使用者改用 `tapMenu: true`（或移除 `tapMenu: false`），接受 postback。
- 圖文選單改設成全體預設（`POST /v2/bot/user/all/richmenu/{id}`），或在 LINE 官方帳號後台設定。
- 人工服務按鈕要決定：是轉現有人工接手（xinghong_request_human + 通知同仁），還是開 @064lhzfu 連結。
