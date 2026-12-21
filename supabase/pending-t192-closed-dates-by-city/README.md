# 待核准（T192）：暫停面試日期改成可分縣市

狀態：**尚未套用**。

## 為什麼

同仁在後台「嘉義」排班表按「停面這天」（2026-12-24），舊程式把日期寫進全域 `schedule.closedDates`，
害六個縣市 12/24 全部不能預約。

## 資料格式（向後相容）

- `schedule.closedDates: string[]`：全部縣市停面（颱風假／國定假），舊資料照舊有效。
- `schedule.closedDatesByCity: { [縣市]: string[] }`：只停該縣市（key：桃園、新竹、台中、彰化、嘉義、南投）。
- 某縣市某日停面 ＝ 在 `closedDates` **或** 在 `closedDatesByCity[縣市]`（`臺`→`台` 正規化）。

## 檔案

- `apply.sql`：全域 `closedDates` 移除 `2026-12-24`（保留 `2026-11-13` 等），`closedDatesByCity.嘉義` 加 `2026-12-24`。
- `rollback.sql`：反向；嘉義清單空了就刪 key，`closedDatesByCity` 空了就刪整個欄位。
- 兩檔都是單一交易、可重複執行，只改 `xinghong_settings` 的 `key = 'schedule'`，並依 `value` 欄位實際型別轉型。

## 套用順序

1. 先部署新版 `line-webhook`（`chat-offer.js` 認得 `closedDatesByCity`）與後台 `board.js`。
2. 再執行 `apply.sql`。順序反過來的話，舊版機器人會看不到嘉義的停面，嘉義 12/24 會變成可預約。
3. 套用後用 apply.sql 最後的 select 確認：`closed_dates` 不含 12/24、`closed_dates_by_city` 有 `{"嘉義": ["2026-12-24"]}`。
   （舊版「停面這天」只會取消當前分頁縣市＝嘉義的預約，其他縣市原本就沒有被取消的預約。）
