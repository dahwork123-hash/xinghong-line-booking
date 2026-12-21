const encoder = new TextEncoder();

function bytesToB64(buf) {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
}

function timingEqual(a, b) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

async function verifyLineSignature(raw, header, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = bytesToB64(await crypto.subtle.sign("HMAC", key, encoder.encode(raw)));
  return timingEqual(sig, header);
}

function taipeiToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function taipeiNowHm() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date())
    .slice(0, 5);
}

function directorFor(schedule, officeId, isoDay, start, parseSlotTime, branchId = "") {
  const wanted = String(officeId || "taichung").replace(/-extra-.*$/, "");
  const rule =
    (schedule?.rules || []).find((r) => r.officeId === wanted) ||
    (schedule?.rules || []).find((r) => r.officeId === "taichung") ||
    schedule?.rules?.[0] ||
    {};
  const directors = (schedule?.directors || []).filter((d) => d.officeId === (rule.officeId || wanted));
  const assignments = schedule?.assignments || {};
  const times = rule.isoWeekdays?.[isoDay] || rule.isoWeekdays?.[String(isoDay)] || [];
  const time = times.find((t) => parseSlotTime(t)?.start === start);
  const resolvedOffice = rule.officeId || officeId || "taichung";
  const pool = rule.pool || "general";
  const key = resolvedOffice + "|" + pool + "|" + isoDay + "|" + start;
  // 同一縣市有多個面試地點時，依面試者選的地點去找排班（key 後面加 |地點代號）。
  const branch = String(branchId || "");
  let id = branch ? assignments[key + "|" + branch] || "" : "";
  if (!id && branch) {
    const generic = (schedule?.directors || []).find((x) => x.id === assignments[key]);
    if (generic && (generic.branchId || "") === branch) id = generic.id;
    else id = directors.find((x) => (x.branchId || "") === branch)?.id || "";
  }
  if (!id) id = assignments[key] || directors[0]?.id || "";
  const d = (schedule?.directors || []).find((x) => x.id === id) || directors[0];
  return {
    id: d?.id || "",
    label: d ? [d.unit, d.name].filter(Boolean).join(" ") : "",
    capacity: Number(rule.capacity) || 5,
    end: parseSlotTime(time)?.end,
  };
}

function lineTextMessage(message) {
  const text = typeof message === "string" ? message : message?.text;
  if (!text) return null;
  const msg = { type: "text", text: String(text).slice(0, 4900) };
  const items = (typeof message === "string" ? [] : message.quickReplies || []).slice(0, 13).map((item) => ({
    type: "action",
    action: {
      type: "postback",
      label: String(item.label).slice(0, 20),
      data: String(item.data).slice(0, 300),
      displayText: String(item.displayText || item.label).slice(0, 300),
    },
  }));
  if (items.length) msg.quickReply = { items };
  return msg;
}

async function lineReply(token, replyToken, message) {
  const msg = lineTextMessage(message);
  if (!replyToken || !msg) return;
  await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify({ replyToken, messages: [msg] }),
  });
}

let richMenuReady = false;
async function ensureRichMenu(token) {
  if (richMenuReady || !token) return;
  const headers = { Authorization: "Bearer " + token };
  const listRes = await fetch("https://api.line.me/v2/bot/richmenu/list", { headers });
  if (!listRes.ok) return;
  const list = await listRes.json();
  let menu = (list.richmenus || []).find((item) => item.name === "xinghong-interview-v1");
  if (!menu) {
    const created = await fetch("https://api.line.me/v2/bot/richmenu", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        size: { width: 2500, height: 843 },
        selected: false,
        name: "xinghong-interview-v1",
        chatBarText: "點選功能",
        areas: [
          { bounds: { x: 0, y: 0, width: 833, height: 843 }, action: { type: "postback", data: "m:menu", displayText: "預約／取消" } },
          { bounds: { x: 833, y: 0, width: 834, height: 843 }, action: { type: "postback", data: "m:mine", displayText: "我的面試" } },
          { bounds: { x: 1667, y: 0, width: 833, height: 843 }, action: { type: "postback", data: "m:human", displayText: "人工服務" } },
        ],
      }),
    });
    if (!created.ok) return;
    menu = await created.json();
    const png = await Deno.readFile(new URL("./rich-menu.png", import.meta.url));
    const uploaded = await fetch("https://api-data.line.me/v2/bot/richmenu/" + menu.richMenuId + "/content", {
      method: "POST",
      headers: { ...headers, "Content-Type": "image/png" },
      body: png,
    });
    if (!uploaded.ok) return;
  }
  const bound = await fetch("https://api.line.me/v2/bot/user/all/richmenu/" + menu.richMenuId, { method: "POST", headers });
  if (bound.ok) richMenuReady = true;
}

async function linePush(token, userId, text) {
  if (!userId || !text) return false;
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

async function lineName(token, userId) {
  const res = await fetch("https://api.line.me/v2/bot/profile/" + userId, {
    headers: { Authorization: "Bearer " + token },
  });
  if (!res.ok) return "";
  const data = await res.json();
  return String(data.displayName || "");
}

const lastCityByUser = new Map();
const lastInterviewByUser = new Map();

async function applyActions(sb, schedule, userId, displayName, result, parseSlotTime, chat) {
  let booked = null;
  for (const action of result.actions || []) {
    if (action.type === "human" || action.type === "auto") {
      await sb.rpc("xinghong_set_line_mode", {
        p_line_user_id: userId,
        p_mode: action.type,
        p_line_name: displayName,
      });
    }
    if (action.type === "cancel") {
      await sb.rpc("xinghong_cancel_by_line", { p_line_user_id: userId });
    }
    if (action.type === "touch") {
      if (action.city) lastCityByUser.set(userId, action.city);
      if (action.interviewCity !== undefined) lastInterviewByUser.set(userId, action.interviewCity);
      const payload = {
        p_line_user_id: userId,
        p_line_name: displayName,
      };
      if (action.job) payload.p_job = action.job;
      if (action.city) payload.p_apply_city = action.city;
      if (action.interviewCity !== undefined) payload.p_interview_city = action.interviewCity;
      if (action.officeId !== undefined) payload.p_interview_office_id = action.officeId;
      if (action.phone) payload.p_phone = action.phone;
      if (action.name) payload.p_name = action.name;
      if (action.jobPicked) payload.p_job_picked = true;
      const { error } = await sb.rpc("xinghong_touch_line", payload);
      if (error) console.error("xinghong_touch_line", action, error);
    }
    if (action.type === "pending") {
      const { error } = await sb.rpc("xinghong_touch_line", {
        p_line_user_id: userId,
        p_line_name: displayName,
        p_pending: action.picked,
      });
      if (error) console.error("xinghong_touch_line pending", error);
    }
    if (action.type === "clear_pending") {
      await sb.rpc("xinghong_touch_line", {
        p_line_user_id: userId,
        p_line_name: displayName,
        p_clear_pending: true,
      });
    }
    if (action.type === "book") {
      const picked = action.picked;
      // 面試者選的地點（轉成後台排班的代號）。同縣市只有一間辦公室時不用分地點找面試官。
      const pickedCity = picked.city || "";
      const placeOffice = chat?.findOffice(pickedCity, schedule, picked.branchId || "") || null;
      const multi = (chat?.officesForCity(pickedCity, schedule) || []).length > 1;
      const meta = directorFor(
        schedule,
        picked.officeId || "taichung",
        picked.isoDay,
        picked.start,
        parseSlotTime,
        multi ? placeOffice?.id || "" : "",
      );
      const { data, error } = await sb.rpc("xinghong_line_book", {
        p_line_user_id: userId,
        p_line_name: displayName,
        p_date: picked.date,
        p_start: picked.start,
        p_end: picked.end || meta.end,
        p_director_id: meta.id,
        p_director_label: meta.label,
        p_capacity: meta.capacity,
        p_office_id: placeOffice?.id || "",
      });
      if (error) {
        const msg = String(error.message || error);
        if (msg.includes("SLOT_FULL")) {
          result.text = "這個時段的線上預約名額已滿，請選其他方便的時段，謝謝您！";
        } else {
          result.text = "這個時段現在無法預約，請改選其他時間，或回「聯絡同仁」。";
        }
      } else {
        booked = { id: data?.id, picked, meta };
      }
    }
  }
  return booked;
}

async function loadBoard(sb, userId, isActiveBooking, today, nowHm) {
  const { data: board } = await sb.rpc("xinghong_board");
  const schedule = board?.schedule || {};
  const candidate = (board?.candidates || []).find((c) => c.line_user_id === userId);
  const current =
    (board?.bookings || []).find(
      (b) => b.candidate_id === candidate?.id && isActiveBooking(b, today, nowHm),
    ) || null;
  return { schedule, candidate, current, board };
}

async function rememberCity(sb, userId, displayName, city) {
  if (!city) return;
  lastCityByUser.set(userId, city);
  const { error } = await sb.rpc("xinghong_touch_line", {
    p_line_user_id: userId,
    p_line_name: displayName || "",
    p_apply_city: city,
  });
  if (error) console.error("xinghong_touch_line city", city, error);
}

async function notifyDirectorBooked(token, sb, chat, schedule, booked, candidate) {
  if (!booked?.meta?.id) return;
  const director = chat.directorById(schedule, booked.meta.id);
  if (!director?.notifyLine) return;
  const city = candidate?.interview_city || booked.picked?.city || candidate?.apply_city || "台中";
  const office = chat.officeForSlot(
    city,
    schedule,
    booked.picked?.date,
    booked.picked?.start,
    booked.meta.id,
  );
  const text = chat.composeDirectorNotice(
    "booked",
    {
      name: candidate?.name,
      phone: candidate?.phone,
      job: candidate?.job,
      apply_city: city,
      interview_date: booked.picked.date,
      start_time: booked.picked.start,
      director_label: director.unit ? [director.unit, director.name].filter(Boolean).join(" ") : director.name,
    },
    office,
  );
  const ok = await linePush(token, director.notifyLine, text);
  if (ok && booked.id) {
    await sb.rpc("xinghong_mark_director_notice", { p_booking_id: booked.id, p_kind: "booked" });
  }
}

async function notifyHuman(token, chat, schedule, candidate, displayName, text, paused) {
  const director = chat.directorById(schedule, schedule?.humanNotifyId);
  if (!director?.notifyLine) return;
  const person = { ...(candidate || {}), line_name: candidate?.line_name || displayName };
  await linePush(token, director.notifyLine, chat.composeHumanNotice(person, text, { paused }));
}

async function handleBind(sb, token, replyToken, userId, displayName, bind) {
  if (bind.kind === "unbind") {
    await sb.rpc("xinghong_unbind_director", { p_line_user_id: userId });
    await lineReply(token, replyToken, "已解除主管 LINE 綁定。之後新的面試預約不會再通知這個帳號。");
    return;
  }
  const { data, error } = await sb.rpc("xinghong_bind_director", {
    p_code: bind.code,
    p_line_user_id: userId,
    p_line_name: displayName || "",
  });
  if (error) {
    const msg = String(error.message || error);
    const text = msg.includes("CODE_NOT_FOUND")
      ? "找不到這個綁定碼。請向招募同仁確認六碼，或請他們重新產生。"
      : "綁定沒有成功，請稍後再試，或回「聯絡同仁」。";
    await lineReply(token, replyToken, text);
    return;
  }
  const label = data?.label ? "「" + data.label + "」" : "這位主管";
  await lineReply(
    token,
    replyToken,
    "已綁定為" + label + "。之後有面試者約到您的時段，會立刻通知您；面試前一天與前兩小時也會再提醒一次。",
  );
}

async function handleEvents(token, events) {
  const [{ createClient }, chat] = await Promise.all([
    import("npm:@supabase/supabase-js@2"),
    import("./chat-offer.js"),
  ]);
    const {
    buildLineReply,
    parseSlotTime,
    classifyLineText,
    classifyBindText,
    isActiveBooking,
  } = chat;
    ensureRichMenu(token).catch((err) => console.error("richmenu", err));
  const sb = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );

  for (const event of events) {
    const userId = event.source?.userId;
    const replyToken = event.replyToken;
    if (!userId) continue;
    if (event.type === "follow") {
      const { candidate } = await loadBoard(sb, userId, isActiveBooking, taipeiToday(), taipeiNowHm());
      if (candidate?.line_mode === "human") {
        await sb.rpc("xinghong_set_line_mode", {
          p_line_user_id: userId,
          p_mode: "auto",
          p_line_name: candidate.line_name || (await lineName(token, userId)),
        });
      }
      ensureRichMenu(token).catch((err) => console.error("richmenu", err));
      const welcome = chat.buildLineReply({ text: "m:hello", today: taipeiToday(), nowHm: taipeiNowHm() });
      await lineReply(token, replyToken, welcome);
      continue;
    }
    const text = event.type === "postback" ? event.postback?.data || "" : event.type === "message" && event.message?.type === "text" ? event.message.text || "" : "";
    if (!text) continue;
    const displayName = await lineName(token, userId);
    const bind = classifyBindText(text);
    if (bind) {
      await handleBind(sb, token, replyToken, userId, displayName, bind);
      continue;
    }
    const intent = classifyLineText(text);
    let { schedule, candidate, current } = await loadBoard(
      sb,
      userId,
      isActiveBooking,
      taipeiToday(),
      taipeiNowHm(),
    );
    const applyingNantou = candidate?.apply_city === "南投" && !candidate?.interview_city;
    if (intent.kind === "city" && !(applyingNantou && (intent.value === "台中" || intent.value === "彰化"))) {
      await rememberCity(sb, userId, displayName, intent.value);
    }
    if (intent.kind === "chat" && !text.startsWith("m:") && !lastCityByUser.get(userId)) {
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        ({ schedule, candidate, current } = await loadBoard(
          sb,
          userId,
          isActiveBooking,
          taipeiToday(),
          taipeiNowHm(),
        ));
        if (candidate?.apply_city) break;
      }
    }
    const applyCity = lastCityByUser.get(userId) || candidate?.apply_city || "";
    const interviewCity = lastInterviewByUser.has(userId)
      ? lastInterviewByUser.get(userId)
      : candidate?.interview_city || "";
    const result = buildLineReply({
      text,
      today: taipeiToday(),
      nowHm: taipeiNowHm(),
      schedule,
      applyCity,
      interviewCity,
      candidateSource: candidate?.source || "",
      booking: current || null,
      humanMode: candidate?.line_mode === "human",
      profile: {
        name: candidate?.name,
        phone: candidate?.phone,
        job: candidate?.job,
        namePicked: Boolean(candidate?.line_name_picked),
        jobPicked: Boolean(candidate?.line_job_picked),
        profileOk: Boolean(candidate?.line_profile_ok),
        officeId: candidate?.interview_office_id || "",
      },
      pending: candidate?.line_pending || null,
    });
    if (result.silent) continue;
    const booked = await applyActions(sb, schedule, userId, displayName, result, parseSlotTime, chat);
    if (booked) {
      const fresh = await loadBoard(sb, userId, isActiveBooking, taipeiToday(), taipeiNowHm());
      await notifyDirectorBooked(token, sb, chat, fresh.schedule || schedule, booked, fresh.candidate || candidate);
    }
    const notice = (result.actions || []).find((a) => a.type === "human" || a.type === "notify_human");
    if (notice) {
      const { error } = await sb.rpc("xinghong_request_human", {
        p_line_user_id: userId,
        p_line_name: displayName,
        p_message: text,
        p_kind: notice.type === "human" ? "question" : "contact",
      });
      if (error) console.error("xinghong_request_human", error);
      await notifyHuman(token, chat, schedule, candidate, displayName, text, notice.type === "human");
    }
    await lineReply(token, replyToken, result);
  }
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("LINE_CHANNEL_SECRET") || "";
  const token = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN") || "";
  if (req.method === "GET") {
    const ready = Boolean(secret && token);
    return new Response(ready ? "xinghong line webhook ready" : "xinghong line webhook (secrets missing)", {
      status: ready ? 200 : 503,
    });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (!secret || !token) return new Response("LINE secrets missing", { status: 503 });

  const raw = await req.text();
  const header = req.headers.get("x-line-signature") || "";
  if (!(await verifyLineSignature(raw, header, secret))) {
    return new Response("unauthorized", { status: 401 });
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("bad request", { status: 400 });
  }

  const events = body.events || [];
  if (events.length) EdgeRuntime.waitUntil(handleEvents(token, events));
  return new Response("ok");
});
