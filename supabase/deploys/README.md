# line-webhook 部署紀錄

- v42（2026-10-15 前後部署，對應 commit 28bfbff）：`line-webhook-v42-backup/`，部署前下載的原始碼。
- v44／實際版本號 v45（2026-11-30 18:27 台北）：`line-webhook-v45-backup/`（與 `line-webhook-v44-tap-test/` 相同）。v42 原樣 + 只給白名單測試者的點選測試模式。一般使用者行為與 v42 完全相同。
- v46（2026-11-30 20:50 台北，commit `83b2c31`，分支 `tap-go-live`）：全體使用者預設走點選流程並寫入正式預約；舊文字關鍵字（預約面試、取消預約、聯絡同仁等）仍可當備用。
  圖文選單名稱 `xinghong-interview-v1`，已設成面試 OA「星小鴻AI (星鴻社會住宅徵才專區)」`@200wxnyg` 的全體預設。
  選單 ID：`richmenu-064af6e418b2aecf1bcad6f4cea2030c`（上線前沒有全體預設選單）。

## 回滾到 v45（測試模式，一般使用者恢復舊文字流程）

先拿掉全體預設圖文選單，再部署 v45：

```
# 1) 刪除全體預設選單（需面試 OA 的 channel access token，不要印出）
# DELETE https://api.line.me/v2/bot/user/all/richmenu

mkdir -p /tmp/rb45/supabase/functions
cp -r line-webhook-v45-backup /tmp/rb45/supabase/functions/line-webhook
# 若備份資料夾裡沒有 supabase 設定，從本 repo 複製 config.toml
cp ../config.toml /tmp/rb45/supabase/config.toml
cd /tmp/rb45 && npx supabase functions deploy line-webhook --remote=xpbownhiedurytlyqszu --no-verify-jwt --use-api --yes
```

測試者若還留著個人選單，用 `DELETE /v2/bot/user/<userId>/richmenu` 移除（只影響該人）。

## 回滾到 v42（完全舊文字流程）

同樣先 `DELETE /v2/bot/user/all/richmenu`，再：

```
mkdir -p /tmp/rb/supabase/functions && cp -r line-webhook-v42-backup /tmp/rb/supabase/functions/line-webhook
cp ../config.toml /tmp/rb/supabase/config.toml
cd /tmp/rb && npx supabase functions deploy line-webhook --remote=xpbownhiedurytlyqszu --no-verify-jwt --use-api --yes
```
