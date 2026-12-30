import { createClient } from "npm:@supabase/supabase-js@2";
import {
  eventsForAi,
  inboundLog,
  instantReplyKind,
  instantReplyMessage,
  shouldForwardToAi,
  shouldHandleEvent,
} from "./logic.mjs";

const encoder = new TextEncoder();

function bytesToB64(buf: ArrayBuffer) {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
}

function timingEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

async function verifyLineSignature(raw: string, header: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = bytesToB64(await crypto.subtle.sign("HMAC", key, encoder.encode(raw)));
  return timingEqual(sig, header);
}

function admin() {
  return createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false },
  });
}

async function lineProfile(token: string, userId: string) {
  if (!token) return "";
  try {
    const res = await fetch("https://api.line.me/v2/bot/profile/" + encodeURIComponent(userId), {
      headers: { Authorization: "Bearer " + token },
    });
    if (!res.ok) return "";
    const data = await res.json();
    return String(data.displayName || "");
  } catch {
    return "";
  }
}

async function storeContent(sb: ReturnType<typeof admin>, token: string, userId: string, message: { id?: string; type?: string; fileName?: string }) {
  if (!token || !message?.id || (message.type !== "image" && message.type !== "file")) {
    return { path: "", contentType: "", filename: "" };
  }
  const res = await fetch("https://api-data.line.me/v2/bot/message/" + encodeURIComponent(message.id) + "/content", {
    headers: { Authorization: "Bearer " + token },
  });
  if (!res.ok) return { path: "", contentType: "", filename: message.fileName || "" };
  const contentType = (res.headers.get("content-type") || "application/octet-stream").split(";")[0];
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.byteLength || bytes.byteLength > 8_000_000) return { path: "", contentType: "", filename: message.fileName || "" };
  const ext = contentType.includes("png") ? "png" : contentType.includes("jpeg") || contentType.includes("jpg") ? "jpg" : "bin";
  const filename = String(message.fileName || (message.type === "image" ? "image." + ext : "file")).replace(/[^\w.\u4e00-\u9fff-]+/g, "_").slice(0, 80);
  const path = userId + "/" + message.id + "-" + filename;
  const uploaded = await sb.storage.from("xinghong-line-chat").upload(path, bytes, { contentType, upsert: true });
  if (uploaded.error) return { path: "", contentType: "", filename };
  return { path, contentType, filename };
}

async function notifyWaiting(sb: ReturnType<typeof admin>, token: string, name: string, text: string) {
  if (!token) return;
  const { data: board } = await sb.rpc("xinghong_board");
  const schedule = board?.schedule || {};
  const director = (schedule.directors || []).find((d: { id?: string }) => d.id === schedule.humanNotifyId);
  if (!director?.notifyLine) return;
  const body = ["【面試者等待人工時又傳訊息】", "姓名：" + (name || "未填"), "訊息：" + String(text || "").slice(0, 300), "請到面試後台聊天室回覆。"].join("\n");
  await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ to: director.notifyLine, messages: [{ type: "text", text: body }] }),
  });
}

async function replyLine(token: string, replyToken: string, message: unknown) {
  if (!token || !replyToken || !message) return false;
  const res = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ replyToken, messages: [message] }),
  });
  return res.ok;
}

async function forwardAi(rawBody: string, events: unknown[]) {
  const url = Deno.env.get("AI_WEBHOOK_URL") || "";
  const auth = Deno.env.get("AI_WEBHOOK_AUTH") || "";
  if (!url || !events.length) return;
  const payload = JSON.parse(rawBody);
  payload.events = events;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) headers.Authorization = auth.startsWith("Bearer ") ? auth : "Bearer " + auth;
  await fetch(url, { method: "POST", headers, body: JSON.stringify(payload) });
}

async function handlePayload(raw: string) {
  const payload = JSON.parse(raw);
  const sb = admin();
  const lineToken = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN") || "";
  const forwardEvents: unknown[] = [];
  const humanIds = new Set<string>();

  for (const event of payload.events || []) {
    const userId = event?.source?.userId || "";
    if (!userId || event?.source?.type !== "user") continue;
    if (!shouldHandleEvent(event)) continue;

    const message = event.type === "message" ? event.message : null;
    const logged = inboundLog(event);
    const kind = instantReplyKind(event);
    const reply = instantReplyMessage(kind);
    // 固定回覆要快：先寫入並判斷人工模式，成功送出後再補顯示名稱與附件。
    const displayName = reply ? "" : await lineProfile(lineToken, userId);
    const stored = !reply && message ? await storeContent(sb, lineToken, userId, message) : { path: "", contentType: "", filename: "" };
    const { data, error } = await sb.rpc("xinghong_chat_ingest", {
      p_line_user_id: userId,
      p_display_name: displayName,
      p_event_id: event.webhookEventId || "",
      p_reply_token: event.replyToken || "",
      p_text: logged.text,
      p_kind: logged.kind,
      p_line_message_id: logged.lineMessageId,
      p_storage_path: stored.path,
      p_content_type: stored.contentType,
      p_filename: stored.filename,
    });
    if (error) {
      console.error("xinghong_chat_ingest", error.message);
      continue;
    }
    if (data?.duplicate) continue;

    const human = !shouldForwardToAi(data?.line_mode);
    if (human) {
      humanIds.add(userId);
      if (data?.notify) await notifyWaiting(sb, lineToken, displayName || (await lineProfile(lineToken, userId)), logged.text);
      continue;
    }

    if (reply) {
      const sent = await replyLine(lineToken, event.replyToken || "", reply);
      if (sent) {
        const saved = await sb.rpc("xinghong_chat_log_ai", {
          p_line_user_id: userId,
          p_text: reply.text,
          p_kind: "text",
          p_line_message_id: "",
        });
        if (saved.error) console.error("xinghong_chat_log_ai", saved.error.message);
        const name = await lineProfile(lineToken, userId);
        if (name) {
          await sb.from("xinghong_chat_threads").update({ display_name: name }).eq("line_user_id", userId);
        }
        continue;
      }
    }
    if (data?.notify) await notifyWaiting(sb, lineToken, displayName, logged.text);
    forwardEvents.push(event);
  }

  const aiEvents = eventsForAi(forwardEvents, humanIds);
  if (aiEvents.length) await forwardAi(raw, aiEvents);
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("LINE_CHANNEL_SECRET") || "";
  if (req.method === "GET") {
    return new Response(secret ? "xinghong line inbox ready" : "xinghong line inbox (secrets missing)", { status: secret ? 200 : 503 });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (!secret) return new Response("LINE channel secret is not configured", { status: 503 });
  const raw = await req.text();
  const signature = req.headers.get("x-line-signature") || "";
  if (!(await verifyLineSignature(raw, signature, secret))) return new Response("invalid signature", { status: 401 });
  try {
    JSON.parse(raw);
  } catch {
    return new Response("invalid json", { status: 400 });
  }
  const work = handlePayload(raw).catch((err) => console.error("line-inbox", err));
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(work);
  else await work;
  return new Response("OK");
});
