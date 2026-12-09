-- 還原（可重複執行）：拿掉「後台名單」管理功能
--   - drop xinghong_staff_list / _search / _add / _remove 與 helper xinghong_staff_owner_id
--   - 不動 xinghong_board_staff 表與裡面的資料（名單仍由 pending-interview-admin-auth-20261208 管理）
-- 注意：還原後前端「後台名單」頁會顯示「尚未啟用」，其他頁面不受影響。

begin;

drop function if exists public.xinghong_staff_list(text);
drop function if exists public.xinghong_staff_search(text, text);
drop function if exists public.xinghong_staff_add(text, uuid, text);
drop function if exists public.xinghong_staff_remove(text, uuid);
drop function if exists public.xinghong_staff_owner_id(text);

notify pgrst, 'reload schema';

commit;
