import { createClient } from "npm:@supabase/supabase-js@2";
import {
  composeReminder,
  composeDirectorNotice,
  composeInterviewNotice,
  officeForBooking,
  officeForSlot,
  reminderTemplateFor,
} from "./chat-offer.js";

function timingEqual(a, b) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

async function push(token, userId, text) {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify({
      to: userId,
      messages: [{ type: "text", text: String(text).slice(0, 4900) }],
    }),
  });
  return res.ok;
}

Deno.serve(async (req) => {
  if (req.method === "GET") return new Response("xinghong line remind");
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  const secret = Deno.env.get("LINE_CRON_SECRET") || "";
  const got = req.headers.get("x-cron-secret") || "";
  if (!secret || !timingEqual(secret, got)) return new Response("unauthorized", { status: 401 });

  const token = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN") || "";
  if (!token) return new Response("LINE token missing", { status: 503 });

  const sb = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );
  const { data, error } = await sb.rpc("xinghong_due_reminders");
  if (error) return new Response(error.message, { status: 500 });
  const { data: directorRows, error: directorError } = await sb.rpc("xinghong_due_director_notices");
  if (directorError) return new Response(directorError.message, { status: 500 });
  const { data: board } = await sb.rpc("xinghong_board");
  const schedule = board?.schedule || {};

  let sent = 0;
  let skipped = 0;
  for (const row of data || []) {
    if (!row.line_user_id || row.reminder_sent_at) {
      skipped += 1;
      continue;
    }
    const person = (board?.candidates || []).find((c) => c.id === row.candidate_id || c.line_user_id === row.line_user_id);
    const booked = (board?.bookings || []).find((b) => b.id === row.id);
    // 地點優先順序：預約上的地點 → 面試者選的地點 → 依面試官推算（舊算法）
    const office = officeForBooking(
      row.interview_city || person?.interview_city || row.apply_city || "台中",
      schedule,
      {
        date: row.interview_date,
        start: row.start_time,
        directorId: row.director_id || booked?.director_id,
        bookingOfficeId: row.office_id || booked?.office_id,
        candidateOfficeId: row.interview_office_id || person?.interview_office_id,
      },
    );
    const text = composeReminder(
      row.interview_date,
      row.start_time,
      office,
      reminderTemplateFor(schedule, office?.id || office?.parentId || "taichung"),
    );
    const ok = await push(token, row.line_user_id, text);
    if (ok) {
      await sb.rpc("xinghong_mark_reminded", { p_booking_id: row.id });
      sent += 1;
    } else skipped += 1;
  }

  let directors = 0;
  for (const row of directorRows || []) {
    if (!row.notify_line) {
      skipped += 1;
      continue;
    }
    const person = (board?.candidates || []).find((c) => c.id === row.candidate_id);
    const booked = (board?.bookings || []).find((b) => b.id === row.id);
    const office = officeForBooking(
      person?.interview_city || row.apply_city || "台中",
      schedule,
      {
        date: row.interview_date,
        start: row.start_time,
        directorId: row.director_id,
        bookingOfficeId: booked?.office_id,
        candidateOfficeId: person?.interview_office_id,
      },
    );
    const text = composeDirectorNotice(row.kind, row, office);
    const ok = await push(token, row.notify_line, text);
    if (ok) {
      await sb.rpc("xinghong_mark_director_notice", { p_booking_id: row.id, p_kind: row.kind });
      directors += 1;
    } else skipped += 1;
  }

  let candidateNotices = 0;
  // 「已為您安排面試」通知：目前線上版沒有這段，保持關閉；要開請在 Supabase 設 LINE_CANDIDATE_NOTICES=1。
  const sendCandidateNotices = Deno.env.get("LINE_CANDIDATE_NOTICES") === "1";
  const { data: noticeRows, error: noticeError } = sendCandidateNotices
    ? await sb.rpc("xinghong_claim_candidate_notices")
    : { data: [], error: null };
  if (noticeError) {
    console.error("xinghong_claim_candidate_notices", noticeError.message);
  } else {
    for (const row of noticeRows || []) {
      const city = row.interview_city || row.apply_city || "台中";
      const office = officeForSlot(city, schedule, row.interview_date, row.start_time, row.director_id);
      const text = composeInterviewNotice({
        date: row.interview_date,
        start: row.start_time,
        end: row.end_time,
        office,
        directorLabel: row.director_label || "",
      });
      const ok = await push(token, row.line_user_id, text);
      if (ok) {
        await sb.rpc("xinghong_mark_candidate_notice", { p_booking_id: row.id });
        candidateNotices += 1;
      } else {
        await sb.rpc("xinghong_release_candidate_notice", { p_booking_id: row.id });
        skipped += 1;
      }
    }
  }
  return Response.json({ ok: true, sent, directors, candidateNotices, skipped });
});
