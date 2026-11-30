# 圖文選單 v2（已寫進分支，尚未設成正式預設）

完整圖檔、手機預覽與上線步驟在 `/workspace/interview-richmenu/README.md`。
這份程式已支援「預約面試／取消面試」與宣傳區 postback，但 `ensureRichMenu` 不會自動把新選單設到官方帳號。

- 選單名稱：`xinghong-interview-v2`
- 尺寸：2500×1686
- 圖檔：`rich-menu-v2.png`（也有 `rich-menu-v2-png.js` 備援）
- 目前正式預設仍是 v1：`xinghong-interview-v1` / `richmenu-064af6e418b2aecf1bcad6f4cea2030c`

## 上正式版（需再次確認）

1. 只部署本分支的 `line-webhook`：  
   `npx supabase functions deploy line-webhook --remote=xpbownhiedurytlyqszu --no-verify-jwt --use-api --yes`
2. 用 Supabase 裡的面試 OA token（不要印出來）建立選單：`POST /v2/bot/richmenu`，body 用 `index.ts` 的 `RICH_MENU_V2`。
3. 上傳 `rich-menu-v2.png`：`POST /v2/bot/richmenu/{newId}/content`。
4. 設全體預設：`POST /v2/bot/user/all/richmenu/{newId}`。
5. 確認後再刪 v1：`DELETE /v2/bot/richmenu/richmenu-064af6e418b2aecf1bcad6f4cea2030c`。

## 回滾

1. `POST /v2/bot/user/all/richmenu/richmenu-064af6e418b2aecf1bcad6f4cea2030c`（若 v1 已刪，用 `rich-menu.png` 重建）。
2. 從分支 `tap-go-live`（commit `ff2bd48`）重新部署 `line-webhook` 回到 v46。
