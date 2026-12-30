import { createClient } from "npm:@supabase/supabase-js@2";
import {
  eventsForAi,
  inboundLog,
  instantReplyKind,
  instantReplyMessage,
  instantReplyMessages,
  shouldForwardToAi,
  shouldHandleEvent,
} from "./logic.mjs";
import {
  SLOT_FAIL_TEXT,
  SLOT_FULL_TEXT,
  activeBookings,
  directorFor,
  lineMessage,
  noticeForWrite,
  planBooking,
  slotTaken,
  taipeiNowHm,
  taipeiToday,
} from "./booking.mjs";
import {
  composeDirectorNotice,
  directorById,
  findOffice,
  officeForSlot,
  officesForCity,
  ruleForCity,
} from "./chat-offer.js";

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
    body: JSON.stringify({ replyToken, messages: Array.isArray(message) ? message : [message] }),
  });
  return res.ok;
}

async function pushLine(token: string, userId: string, message: unknown) {
  if (!token || !userId || !message) return false;
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ to: userId, messages: Array.isArray(message) ? message : [message] }),
  });
  return res.ok;
}

async function sendLine(token: string, userId: string, replyToken: string, message: unknown) {
  if (await replyLine(token, replyToken, message)) return true;
  return pushLine(token, userId, message);
}

function aiHeaders() {
  const auth = Deno.env.get("AI_WEBHOOK_AUTH") || "";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) headers.Authorization = auth.startsWith("Bearer ") ? auth : "Bearer " + auth;
  return headers;
}

async function forwardAi(rawBody: string, events: unknown[]) {
  const url = Deno.env.get("AI_WEBHOOK_URL") || "";
  if (!url || !events.length) return;
  const payload = JSON.parse(rawBody);
  payload.events = events;
  await fetch(url, { method: "POST", headers: aiHeaders(), body: JSON.stringify(payload) });
}

async function forwardNotice(notice: unknown) {
  const url = Deno.env.get("AI_WEBHOOK_URL") || "";
  if (!url || !notice) return;
  await fetch(url, { method: "POST", headers: aiHeaders(), body: JSON.stringify(notice) });
}

async function logAi(sb: ReturnType<typeof admin>, userId: string, text: string) {
  const saved = await sb.rpc("xinghong_chat_log_ai", {
    p_line_user_id: userId,
    p_text: text,
    p_kind: "text",
    p_line_message_id: "",
  });
  if (saved.error) console.error("xinghong_chat_log_ai", saved.error.message);
}

async function loadContext(sb: ReturnType<typeof admin>, userId: string) {
  const { data: board } = await sb.rpc("xinghong_board");
  const schedule = board?.schedule || {};
  const candidates = board?.candidates || [];
  const candidate = candidates.find((row: { line_user_id?: string }) => row.line_user_id === userId) || null;
  return { schedule, candidates, candidate, bookings: board?.bookings || [] };
}

async function applyTouch(sb: ReturnType<typeof admin>, userId: string, displayName: string, action: Record<string, unknown>) {
  const payload: Record<string, unknown> = { p_line_user_id: userId, p_line_name: displayName };
  if (action.job) payload.p_job = action.job;
  if (action.city) payload.p_apply_city = action.city;
  if (action.interviewCity !== undefined) payload.p_interview_city = action.interviewCity;
  if (action.officeId !== undefined) payload.p_interview_office_id = action.officeId;
  if (action.phone) payload.p_phone = action.phone;
  if (action.name) payload.p_name = action.name;
  if (action.jobPicked) payload.p_job_picked = true;
  const { error } = await sb.rpc("xinghong_touch_line", payload);
  if (error) console.error("xinghong_touch_line", error.message);
}

async function notifyDirector(sb: ReturnType<typeof admin>, token: string, schedule: Record<string, unknown>, bookingId: string, candidate: Record<string, unknown> | null, picked: Record<string, string>, directorId: string) {
  const director = directorById(schedule, directorId);
  if (!director?.notifyLine || !bookingId) return;
  const city = picked.city || candidate?.interview_city || candidate?.apply_city || "台中";
  const office = officeForSlot(String(city), schedule, picked.date, picked.start, directorId);
  const text = composeDirectorNotice(
    "booked",
    {
      name: picked.name || candidate?.name,
      phone: picked.phone || candidate?.phone,
      job: picked.job || candidate?.job,
      apply_city: city,
      interview_date: picked.date,
      start_time: picked.start,
      director_label: director.unit ? [director.unit, director.name].filter(Boolean).join(" ") : director.name,
    },
    office,
  );
  const ok = await pushLine(token, director.notifyLine, { type: "text", text });
  if (ok) await sb.rpc("xinghong_mark_director_notice", { p_booking_id: bookingId, p_kind: "booked" });
}

async function writeBooking(sb: ReturnType<typeof admin>, userId: string, displayName: string, schedule: Record<string, unknown>, action: { type: string; bookingId?: string; picked: Record<string, string> }, bookings: Array<Record<string, string>>, candidates: Array<Record<string, string>>) {
  const picked = action.picked;
  const place = findOffice(picked.city, schedule, picked.branchId || "");
  const multi = officesForCity(picked.city, schedule).length > 1;
  const meta = directorFor(schedule, picked.officeId || "taichung", Number(picked.isoDay), picked.start, multi ? place?.id || "" : "");
  const end = picked.end || meta.end || "";
  if (action.type === "change") {
    const capacity = Number(ruleForCity(schedule, picked.city).capacity) || meta.capacity || 5;
    const taken = slotTaken(bookings, candidates, picked.city, picked.date, picked.start, action.bookingId || "");
    if (taken >= capacity) return { ok: false, full: true, id: "" };
    const updated = await sb
      .from("xinghong_bookings")
      .update({
        interview_date: picked.date,
        start_time: picked.start,
        end_time: end,
        director_id: meta.id,
        director_label: meta.label,
        office_id: place?.id || "",
        reminder_sent_at: null,
        director_booked_notified_at: null,
        director_day_notified_at: null,
        director_2h_notified_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", action.bookingId)
      .eq("status", "confirmed")
      .select("id")
      .maybeSingle();
    if (updated.error || !updated.data?.id) return { ok: false, full: false, id: "" };
    return { ok: true, full: false, id: updated.data.id, meta };
  }
  const { data, error } = await sb.rpc("xinghong_line_book", {
    p_line_user_id: userId,
    p_line_name: displayName,
    p_date: picked.date,
    p_start: picked.start,
    p_end: end,
    p_director_id: meta.id,
    p_director_label: meta.label,
    p_capacity: meta.capacity,
    p_office_id: place?.id || "",
  });
  if (error) {
    const msg = String(error.message || error);
    return { ok: false, full: msg.includes("SLOT_FULL"), id: "" };
  }
  if (!data?.id) return { ok: false, full: false, id: "" };
  return { ok: true, full: false, id: data.id, meta };
}

async function handleBind(sb: ReturnType<typeof admin>, token: string, userId: string, displayName: string, replyToken: string, bind: { kind: string; code?: string }) {
  if (bind.kind === "unbind") {
    await sb.rpc("xinghong_unbind_director", { p_line_user_id: userId });
    const text = "已解除主管 LINE 綁定。之後新的面試預約不會再通知這個帳號。";
    if (await sendLine(token, userId, replyToken, { type: "text", text })) await logAi(sb, userId, text);
    return;
  }
  const { data, error } = await sb.rpc("xinghong_bind_director", {
    p_code: bind.code,
    p_line_user_id: userId,
    p_line_name: displayName || "",
  });
  const text = error
    ? String(error.message || error).includes("CODE_NOT_FOUND")
      ? "找不到這個綁定碼。請向招募同仁確認六碼，或請他們重新產生。"
      : "綁定沒有成功，請稍後再試，或回「聯絡同仁」。"
    : "已綁定為" + (data?.label ? "「" + data.label + "」" : "這位主管") + "。之後有面試者約到您的時段，會立刻通知您；面試前一天與前兩小時也會再提醒一次。";
  if (await sendLine(token, userId, replyToken, { type: "text", text })) await logAi(sb, userId, text);
}

async function handleBooking(sb: ReturnType<typeof admin>, token: string, userId: string, displayName: string, event: { replyToken?: string; type?: string; postback?: { data?: string }; message?: { type?: string; text?: string } }) {
  const today = taipeiToday();
  const nowHm = taipeiNowHm();
  let ctx = await loadContext(sb, userId);
  const planned = planBooking(event, { ...ctx, userId, today, nowHm });
  if (planned.bind) {
    await handleBind(sb, token, userId, displayName, event.replyToken || "", planned.bind);
    return { done: true, notices: [] };
  }
  if (!planned.handled) return { done: false, notices: [] };

  const notices: unknown[] = [];
  let text = planned.reply?.text || "";
  let quickReplies = planned.reply?.quickReplies || [];
  let failed = false;
  const write = (planned.actions || []).find((action: { type?: string }) => action.type === "book" || action.type === "change");
  const cancel = (planned.actions || []).some((action: { type?: string }) => action.type === "cancel");

  for (const action of planned.actions || []) {
    if (action.type === "touch") await applyTouch(sb, userId, displayName, action);
    if (action.type === "pending") {
      const { error } = await sb.rpc("xinghong_touch_line", {
        p_line_user_id: userId,
        p_line_name: displayName,
        p_pending: action.picked,
      });
      if (error) console.error("xinghong_touch_line pending", error.message);
    }
    if (action.type === "human") {
      await sb.rpc("xinghong_set_line_mode", { p_line_user_id: userId, p_mode: "human", p_line_name: displayName });
      const { error } = await sb.rpc("xinghong_request_human", {
        p_line_user_id: userId,
        p_line_name: displayName,
        p_message: action.message || "",
        p_kind: action.kind || "question",
      });
      if (error) console.error("xinghong_request_human", error.message);
    }
  }

  if (write) {
    ctx = await loadContext(sb, userId);
    const current = activeBookings(ctx.bookings, ctx.candidate?.id, today, nowHm);
    if (write.type === "book" && current.length) {
      failed = true;
      text = "您目前已有面試預約。若要改時間，請點「修改時間」。";
      quickReplies = [
        { label: "修改時間", data: "m:change" },
        { label: "取消面試", data: "m:cancel" },
      ];
    } else {
      const saved = await writeBooking(sb, userId, displayName, ctx.schedule, write, ctx.bookings, ctx.candidates);
      if (!saved.ok) {
        failed = true;
        text = saved.full ? SLOT_FULL_TEXT : SLOT_FAIL_TEXT;
        quickReplies = [];
      } else {
        text = planned.successText || text;
        notices.push(noticeForWrite(write.type === "change" ? "changed" : "booked", ctx.candidate, write.picked));
        await notifyDirector(sb, token, ctx.schedule, saved.id, ctx.candidate, write.picked, saved.meta?.id || "");
      }
    }
  }

  if (cancel) {
    const before = activeBookings(ctx.bookings, ctx.candidate?.id, today, nowHm);
    const { data, error } = await sb.rpc("xinghong_cancel_by_line", { p_line_user_id: userId });
    if (error || !before.length || !Number(data?.cancelled)) {
      failed = true;
      text = error ? SLOT_FAIL_TEXT : "目前沒有尚未開始的預約。";
      quickReplies = [];
    } else {
      notices.push(...(planned.notices || []));
    }
  } else if (!write) {
    notices.push(...(planned.notices || []));
  }

  for (const action of planned.actions || []) {
    if (action.type === "clear_pending" && !failed) {
      await sb.rpc("xinghong_touch_line", {
        p_line_user_id: userId,
        p_line_name: displayName,
        p_clear_pending: true,
      });
    }
  }

  const message = lineMessage({ text, quickReplies });
  const sent = message ? await sendLine(token, userId, event.replyToken || "", message) : false;
  if (sent && text) await logAi(sb, userId, text);
  const committed = notices.some((notice) => ["booked", "changed", "cancelled"].includes((notice as { xinghong_notice?: string }).xinghong_notice || ""));
  if (!sent && !committed) return { done: false, notices: [] };
  return { done: true, notices };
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
      const welcomeReplies = kind === "welcome" ? instantReplyMessages(kind) : null;
      const sent = await sendLine(lineToken, userId, event.replyToken || "", welcomeReplies || reply);
      if (sent) {
        for (const sentMessage of welcomeReplies || [reply]) await logAi(sb, userId, sentMessage.text);
        const name = await lineProfile(lineToken, userId);
        if (name) {
          await sb.from("xinghong_chat_threads").update({ display_name: name }).eq("line_user_id", userId);
        }
        continue;
      }
    } else {
      const displayNameNow = displayName || (await lineProfile(lineToken, userId));
      const handled = await handleBooking(sb, lineToken, userId, displayNameNow, event);
      if (handled.notices.length) {
        for (const notice of handled.notices) await forwardNotice(notice);
      }
      if (handled.done) continue;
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
