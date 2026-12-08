# 預約記錄面試地點（pending-booking-office）

狀態：**已於 2026-12-08 上線（處長核准）**。分支：`preview/remind-office`（尚未併入 main；functions 不是從 main 自動部署）。
- line-remind v30 → **v31**；line-webhook v49 → **v50**（verify_jwt 皆維持 false；`LINE_CANDIDATE_NOTICES` 未設＝關閉）
- migration `booking_office_20261208`（= apply.sql）、`east_directors_20261208`（= apply-directors-optional.sql）已套用
- `apply-delete-log.sql` **未套用**（待處長決定）
- 部署前備份：分支 `backup/deployed-functions-20261208`（supabase/deploys/）

## 問題
預約沒有存「面試者選的地點」，前一天提醒是從面試官反推地點；LINE 預約又一律排給北屯的面試官，
所以選東區台中路的人，提醒變成北屯文心路。

## 修法
1. `xinghong_bookings.office_id`：LINE 預約（TAP 按鈕）與後台人工排預約時寫入。
2. LINE 預約依所選地點的排班找面試官（`directorFor` 加入 branch）。
3. `xinghong_due_reminders` 多回傳 `office_id / director_id / director_label / interview_city / interview_office_id`。
4. `line-remind` 與回覆訊息的地點優先序：預約地點 → 面試者選的地點（`interview_office_id`）→ 原本由面試官反推。
5. 地點代號對照（`taichung-road` ↔ `taichung-extra-…`）：比對地址到「號」為止。

## 檔案
- `apply.sql` / `rollback.sql`：主要變更（加欄位、2 個輔助函式、line_book / assign / reschedule / due_reminders、回填未來預約）。
- `apply-directors-optional.sql` / `rollback-directors-optional.sql`：選用，4 筆東區預約改排東區面試官（會觸發一則通知給新面試官）。
- `apply-delete-log.sql` / `rollback-delete-log.sql`：選用，取消預約前先留底（取消仍是直接刪除；改成標記已取消為第二步，牽涉後台/統計/名額，未做）。
- `dryrun/`：乾跑腳本（不連網、不發訊息）。資料用環境變數 `DRYRUN_INPUT` 指定，不放進 repo（含面試者姓名）。

## 上線順序
- **line-remind 單獨先部署就能修好提醒地點**：沒有 `office_id` 時會退回「面試者選的地點」，不需要 SQL。
- 完整順序：① 套用 `apply.sql` → ② 部署 `line-webhook` → ③ 部署 `line-remind`（`line-remind` 也可先、不必等 SQL）。
- 不可只部署 `line-webhook` 而不先套 SQL（會呼叫不存在的 `p_office_id` 參數，預約會失敗）。
- 還原：先把兩個 function 重新部署成舊版 → 再執行 `rollback.sql`。
- `line-remind` 新增環境變數 `LINE_CANDIDATE_NOTICES`（預設關）；repo 版比線上 v30 新，
  不設為 `1` 就不會啟用「已為您安排面試」的面試者通知，行為與現行一致。

## 沒改的
- 名額仍以「城市＋日期＋時段」計算，不分地點。
- TAP 流程「查看我的預約」仍用面試者目前的 `interview_office_id`。
- 東區提醒地址取自排班設定「台中市東區台中路77號」，沒有「R樓（7樓）」；要的話請在後台補。
