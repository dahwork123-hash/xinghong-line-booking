-- 選用，待核准（需要處長說「套用」）。須在 apply.sql 之後執行。
-- 目的：4 筆選東區台中路的預約，當初被排給北屯的處長（中五處 童翊桓）；
--       依排班表改成東區的處長（週三 11:00、14:00 ＝ 中三處 吳震）。
-- 副作用：把 director_booked_notified_at 清空 → 下一次 line-remind 會把「新面試預約」
--         LINE 通知發給吳震（若他有綁定 LINE）。不想發就刪掉最後那行。
-- 不改時間、地點、發送紀錄。每筆都有條件保護（只改仍是 zhong-5 且地點是東區的）。
begin;

update public.xinghong_bookings b
set director_id = 'zhong-3',
    director_label = '中三處 吳震',
    director_booked_notified_at = null,
    updated_at = now()
where b.id in (
    '98388026-f061-4bcf-b538-8c790f0ea3da', -- 12/9 11:00
    'bdf7dacf-d78d-4e8f-8702-9e1c10178aa6', -- 12/9 14:00
    '11a153a4-a4ef-4ba7-85fd-8b32003417e5', -- 12/16 11:00
    '56a78a3f-1bb1-4d2d-b9d5-19948bab3d8c'  -- 12/16 14:00
  )
  and b.status = 'confirmed'
  and b.director_id = 'zhong-5'
  and b.office_id like 'taichung-extra-%';

commit;
