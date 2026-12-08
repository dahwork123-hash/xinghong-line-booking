-- 還原 apply-directors-optional.sql：4 筆改回 中五處 童翊桓（發送紀錄不還原）。
begin;
update public.xinghong_bookings
set director_id = 'zhong-5',
    director_label = '中五處 童翊桓',
    updated_at = now()
where id in (
    '98388026-f061-4bcf-b538-8c790f0ea3da',
    'bdf7dacf-d78d-4e8f-8702-9e1c10178aa6',
    '11a153a4-a4ef-4ba7-85fd-8b32003417e5',
    '56a78a3f-1bb1-4d2d-b9d5-19948bab3d8c'
  )
  and director_id = 'zhong-3';
commit;
