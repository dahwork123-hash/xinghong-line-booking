# 待核准：面試未到／面試結果

狀態：**尚未套用**（需要為倢核准「可以套用」）。

- `apply.sql`：bookings 加 `no_show_at`、`result`、`result_note`、`result_at`；新增 `xinghong_set_booking_outcome`；統計 rows 多回傳這四欄。
- `rollback.sql` / `stats-before.sql`：還原用。
- 不動預約邏輯（assign / line_book / cancel / reschedule）。
- 前端已上線但這兩個功能先顯示「待資料庫開通」，套用後自動啟用。
