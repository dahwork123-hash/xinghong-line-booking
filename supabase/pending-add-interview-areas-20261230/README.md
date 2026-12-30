# 待核准：新增面試區域 雙北、基隆、宜蘭、台南、高雄

狀態：**尚未套用**。請先取得業主同意再對正式庫執行 `apply.sql`。本資料夾不會自動套用。

對照時間：2026-12-30。已讀線上定義：

- `xinghong_candidates_apply_city_check` 目前允許 `''`、新竹、桃園、台中、彰化、嘉義、南投
- `interview_city` 目前沒有 check constraint
- `xinghong_save_schedule` 不驗證縣市，只保存 JSON
- `xinghong_save_candidate`／`xinghong_touch_line` 不另列縣市白名單，寫入時靠 `apply_city` 約束
- `xinghong_line_book`、`xinghong_assign`、`xinghong_reschedule_bookings` 依面試者身上的縣市字串計名額，沒有寫死六縣市
- `xinghong_office_id_canon` 只處理台中路舊代號，不必為新區域改寫

因此這次**只改約束，並在排班 JSON 缺少時補上五個空白規則**。不重寫任何既有函式，避免覆蓋線上較新的邏輯。

## 為什麼要套

後台若先上線、資料庫約束還沒放寬，同仁把面試者存成「雙北」等新區域時，`xinghong_save_candidate` 會因 check constraint 失敗。

雙北是一個區域，涵蓋台北與新北；資料庫存的是「雙北」，不是拆成兩個縣市。

## 檔案

- `apply.sql`
  1. 放寬 `xinghong_candidates_apply_city_check`，加入雙北、基隆、宜蘭、台南、高雄。仍允許 `''`。
  2. 新增 `xinghong_candidates_interview_city_check`：允許 `''` 與同一組區域。線上目前沒有這個約束；套用前請確認既有 `interview_city` 都在允許清單內（2026-12-30 查核為 `''` 與原本六區）。
  3. 若 `schedule.rules` 還沒有 `shuangbei`／`keelung`／`yilan`／`tainan`／`kaohsiung`，各補一筆：`capacity` 5、`isoWeekdays` 空物件。不改既有六區的時段、容量、地址、停面日。
- `rollback.sql`
  - 約束還原成套用前的 `apply_city` 清單，並移除這次新增的 `interview_city` 約束。
  - 若已有面試者的 `apply_city` 或 `interview_city` 是新區域，還原約束會失敗；需先改那些資料。
  - 只有在該新區域規則仍是「容量 5 且沒有任何時段」時，才從 `rules` 拿掉。若業主已排班，規則會留著。

## 與程式的關係

後台 `board.js` 載入排班時，若缺少新區域規則，會用程式預設補上並自動存回雲端。即使還沒套這份 SQL，排班表仍可能出現新分頁；但在約束放寬前，不能把面試者存成新區域。

請先套 SQL，再合併會自動部署 GitHub Pages 的 main。

不要重跑 `migrations/` 或舊的 `pending-*`。那些資料夾的「尚未套用」標記已過時。
