import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-board-token",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
}

function admin() {
  return createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false },
  });
}

async function staffName(sb: ReturnType<typeof admin>, token: string) {
  const { data } = await sb.rpc("xinghong_staff_check", { p_token: token });
  if (!data?.ok) return "";
  return String(data.name || "同仁");
}

async function linePost(token: string, url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
  return res.ok;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const sb = admin();
  const lineToken = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN") || "";

  if (req.method === "GET") {
    const url = new URL(req.url);
    const token = req.headers.get("x-board-token") || "";
    const path = url.searchParams.get("path") || "";
    if (!(await staffName(sb, token))) return json({ ok: false, error: "請先登入面試後台" }, 401);
    if (!path || path.includes("..")) return json({ ok: false, error: "找不到這個檔案" }, 404);
    const file = await sb.storage.from("xinghong-line-chat").download(path);
    if (file.error || !file.data) return json({ ok: false, error: "找不到這個檔案" }, 404);
    return new Response(file.data, {
      status: 200,
      headers: { ...cors, "Content-Type": file.data.type || "application/octet-stream", "Cache-Control": "private, no-store" },
    });
  }

  if (req.method !== "POST") return json({ ok: false, error: "不支援的方法" }, 405);
  let body: { p_token?: string; line_user_id?: string; text?: string };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "資料格式不正確" }, 400);
  }
  const token = String(body.p_token || "");
  const userId = String(body.line_user_id || "").trim();
  const text = String(body.text || "").trim().slice(0, 4900);
  const name = await staffName(sb, token);
  if (!name) return json({ ok: false, error: "請先登入面試後台" }, 401);
  if (!userId || !text) return json({ ok: false, error: "請輸入要回覆的內容" }, 400);
  if (!lineToken) return json({ ok: false, error: "尚未設定 LINE 權杖" }, 503);

  const { data: person } = await sb.from("xinghong_candidates").select("line_mode").eq("line_user_id", userId).maybeSingle();
  if (person?.line_mode !== "human") {
    const taken = await sb.rpc("xinghong_chat_takeover", { p_token: token, p_line_user_id: userId });
    if (taken.error || taken.data?.ok === false) return json({ ok: false, error: taken.data?.error || "接手失敗" }, 400);
  }
  const claimed = await sb.rpc("xinghong_chat_take_reply_token", { p_line_user_id: userId });
  const replyToken = String(claimed.data?.reply_token || "");
  let mode = "push";
  let sent = false;
  if (replyToken) {
    sent = await linePost(lineToken, "https://api.line.me/v2/bot/message/reply", {
      replyToken,
      messages: [{ type: "text", text }],
    });
    if (sent) mode = "reply";
  }
  if (!sent) {
    sent = await linePost(lineToken, "https://api.line.me/v2/bot/message/push", {
      to: userId,
      messages: [{ type: "text", text }],
    });
  }
  if (!sent) return json({ ok: false, error: "LINE 沒有送出這則回覆" }, 502);
  const logged = await sb.rpc("xinghong_chat_log_staff", { p_line_user_id: userId, p_sender: name, p_text: text });
  if (logged.error) return json({ ok: false, error: "訊息已送出，但沒有寫進聊天紀錄" }, 500);
  return json({ ok: true, mode });
});
