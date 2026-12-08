# 部署前備份（2026-12-08）
線上 edge function 在「預約記錄面試地點」上線前的原始碼，供回滾用。
- `line-remind-v30-backup/`：line-remind v30（verify_jwt=false；入口 index.ts，另有 chat-offer.js）
- `line-webhook-v49-backup/`：line-webhook v49（verify_jwt=false；入口 index.ts，另有 chat-offer.js，內容與 main 7a5074b 相同）
回滾：用這兩個資料夾的檔案重新部署（維持 verify_jwt=false），再執行 supabase/pending-booking-office/rollback.sql。
