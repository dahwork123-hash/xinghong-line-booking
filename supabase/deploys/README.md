# line-webhook 部署紀錄

- v42（2026-10-15 前後部署，對應 commit 28bfbff）：`line-webhook-v42-backup/`，部署前下載的原始碼。
- v44（2026-11-30 18:27 台北）：`line-webhook-v44-tap-test/` = v42 原樣 + 只給白名單測試者的點選測試模式。
  一般使用者行為與 v42 完全相同（已用模擬比對）。

## 回滾到 v42
```
mkdir -p /tmp/rb/supabase/functions && cp -r line-webhook-v42-backup /tmp/rb/supabase/functions/line-webhook
cd /tmp/rb && npx supabase functions deploy line-webhook --project-ref xpbownhiedurytlyqszu --no-verify-jwt --use-api --yes
```
回滾後若為倢的手機還留著測試選單，用 LINE API `DELETE /v2/bot/user/<userId>/richmenu` 移除即可（只影響他本人）。
