/** 星小鴻可確定的預約流程。文字沿用 line-webhook，按鈕與步驟依業主指定。 */

import {
  addDays,
  classifyBindText,
  closedDatesForCity,
  directorById,
  findOffice,
  isActiveBooking,
  isBookable,
  latinPersonName,
  looksLikePersonName,
  normalizePhone,
  officeForBooking,
  officeForCity,
  officesForCity,
  parseCityAlias,
  parseJob,
  parseSlotTime,
  ruleForCity,
  shortDate,
  weekday,
} from "./chat-offer.js";

export const CITY_ORDER = ["基隆", "雙北", "宜蘭", "桃園", "新竹", "台中", "彰化", "南投", "嘉義", "台南", "高雄"];
export const JOBS = ["社宅顧問", "儲備主管"];
const DAY_ZH = ["", "一", "二", "三", "四", "五", "六", "日"];

export const HUMAN_TEXT = "已為您轉接人工服務（@200wxnyg），請稍候同仁回覆。";
export const JOB_TEXT = "請點選應徵職缺。";
export const NAME_TEXT = "請輸入您的姓名。";
export const NAME_BAD_TEXT = "請輸入您的真實姓名。";
export const PHONE_TEXT = "請輸入您的手機號碼，例如：0912345678。";
export const PHONE_BAD_TEXT = "手機號碼請用 09 開頭的 10 碼，例如：0912345678。";
export const CITY_TEXT = "請點選面試縣市。";
export const NANTOU_TEXT = "目前南投的面試會在台中或彰化。請問您方便到台中或彰化面試呢？";
export const PLACE_TEXT = "請點選面試地點。";
export const NO_BOOKING_TEXT = "目前沒有尚未開始的有效預約。\n要預約請回「預約面試」。";
export const CANCEL_NONE_TEXT = "目前沒有尚未開始的預約。";
export const CANCEL_DONE_TEXT = "已幫您取消這次面試。若要再約，請點「預約面試」。";
export const SLOT_FULL_TEXT = "這個時段的線上預約名額已滿，請選其他方便的時段，謝謝您！";
export const SLOT_FAIL_TEXT = "這個時段現在無法預約，請改選其他時間，或回「聯絡同仁」。";

const MAIN_BUTTONS = [
  { label: "預約面試", data: "m:menu" },
  { label: "我的面試", data: "m:mine" },
  { label: "人工服務", data: "m:human" },
];

export function taipeiToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function taipeiNowHm(now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(now)
    .slice(0, 5);
}

export function directorFor(schedule, officeId, isoDay, start, branchId = "") {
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

export function interviewCityOf(candidate) {
  return String(candidate?.interview_city || candidate?.apply_city || "").trim();
}

export function activeBookings(bookings, candidateId, today, nowHm) {
  return (bookings || [])
    .filter((booking) => booking.candidate_id === candidateId && booking.status !== "cancelled" && isActiveBooking(booking, today, nowHm))
    .sort((a, b) => String(a.interview_date).localeCompare(String(b.interview_date)) || String(a.start_time).localeCompare(String(b.start_time)));
}

export function slotTaken(bookings, candidates, city, date, start, exceptId = "") {
  const byId = new Map((candidates || []).map((row) => [row.id, row]));
  return (bookings || []).filter((booking) => {
    if (exceptId && booking.id === exceptId) return false;
    if (booking.status && booking.status !== "confirmed") return false;
    if (String(booking.interview_date).slice(0, 10) !== date || String(booking.start_time).slice(0, 5) !== start) return false;
    return interviewCityOf(byId.get(booking.candidate_id)) === city;
  }).length;
}

function slotsOf(rule, day) {
  const raw = rule?.isoWeekdays?.[day] || rule?.isoWeekdays?.[String(day)] || [];
  return raw.map(parseSlotTime).filter(Boolean);
}

export function bookableDays(schedule, city, today, nowHm, bookings, candidates, exceptId = "") {
  const rule = ruleForCity(schedule, city);
  const closed = closedDatesForCity(schedule, city);
  const capacity = Number(rule.capacity) || 5;
  const out = [];
  for (let i = 0; i <= 13; i++) {
    const date = addDays(today, i);
    const day = weekday(date);
    const slots = slotsOf(rule, day).filter((slot) => {
      if (!isBookable(date, slot.start, today, nowHm, closed)) return false;
      return slotTaken(bookings, candidates, city, date, slot.start, exceptId) < capacity;
    });
    if (slots.length) out.push({ date, day, slots });
  }
  return out;
}

function asPending(pending) {
  if (!pending) return null;
  if (typeof pending === "string") {
    try {
      return JSON.parse(pending);
    } catch {
      return null;
    }
  }
  return pending;
}

function buttons(items) {
  return (items || []).filter(Boolean).slice(0, 13).map((item) => ({
    label: String(item.label).slice(0, 20),
    data: String(item.data).slice(0, 300),
    displayText: String(item.displayText || item.label).slice(0, 300),
  }));
}

function cityButtons(firstCity = "") {
  const cities = firstCity && CITY_ORDER.includes(firstCity) ? [firstCity, ...CITY_ORDER.filter((city) => city !== firstCity)] : CITY_ORDER;
  return buttons(cities.map((city) => ({ label: city, data: "m:city:" + city })));
}

function jobButtons() {
  return buttons(JOBS.map((job) => ({ label: job, data: "m:job:" + job })));
}

function dateButtons(days) {
  return buttons(days.map((item) => ({ label: `${shortDate(item.date)}(${DAY_ZH[item.day]})`, data: "m:date:" + item.date })));
}

function timeButtons(slots) {
  return buttons(slots.map((slot) => ({ label: `${slot.start}-${slot.end}`, data: `m:time:${slot.start}-${slot.end}` })));
}

function placeButtons(city, schedule) {
  return buttons(
    officesForCity(city, schedule).map((office) => ({
      label: office.label || office.city,
      data: "m:place:" + office.id,
      displayText: office.address,
    })),
  );
}

function reply(text, quickReplies = [], extra = {}) {
  return { text, quickReplies, ...extra };
}

function pendingOf(draft) {
  return { type: "pending", picked: { ...draft, menu: draft.menu || "book" } };
}

function profileBits(candidate) {
  const namePicked = Boolean(candidate?.line_name_picked);
  const jobPicked = Boolean(candidate?.line_job_picked);
  const phone = normalizePhone(candidate?.phone || "");
  return {
    name: namePicked ? String(candidate?.name || "").trim() : "",
    namePicked,
    job: jobPicked ? String(candidate?.job || "").trim() : "",
    jobPicked: jobPicked && JOBS.includes(String(candidate?.job || "")),
    phone: /^09\d{8}$/.test(phone) ? phone : "",
  };
}

function draftFrom(pending, candidate) {
  const saved = asPending(pending) || {};
  const profile = profileBits(candidate);
  return {
    menu: saved.menu === "change" ? "change" : "book",
    bookingId: saved.bookingId || "",
    name: saved.name || profile.name || "",
    phone: normalizePhone(saved.phone || "") || profile.phone || "",
    job: saved.job || profile.job || "",
    applyCity: saved.applyCity || "",
    interviewCity: saved.interviewCity || "",
    date: saved.date || "",
    start: saved.start || "",
    end: saved.end || "",
    officeId: saved.officeId || "",
    step: saved.step || "",
  };
}

function officeAddress(city, schedule, officeId, booking) {
  const office = officeForBooking(city, schedule, {
    date: booking?.interview_date || "",
    start: booking?.start_time || "",
    directorId: booking?.director_id || "",
    bookingOfficeId: booking?.office_id || officeId || "",
    candidateOfficeId: officeId || "",
  });
  return office?.address || "";
}

export function mineText(bookings, candidate, schedule) {
  if (!bookings.length) return NO_BOOKING_TEXT;
  const lines = ["您目前的面試："];
  for (const booking of bookings) {
    const date = String(booking.interview_date).slice(0, 10);
    const start = String(booking.start_time || "").slice(0, 5);
    const end = String(booking.end_time || "").slice(0, 5);
    const city = interviewCityOf(candidate) || "台中";
    lines.push(`${shortDate(date)}（星期${DAY_ZH[weekday(date)]}）${start}${end ? "–" + end : ""}`);
    const address = officeAddress(city, schedule, candidate?.interview_office_id, booking);
    if (address) lines.push("地點：" + address);
  }
  return lines.join("\n");
}

function summaryText(draft, schedule) {
  const city = draft.interviewCity || draft.applyCity;
  const office = findOffice(city, schedule, draft.officeId) || officesForCity(city, schedule)[0];
  return [
    "請核對預約資訊",
    `姓名：${draft.name}`,
    `電話：${draft.phone}`,
    `縣市：${draft.applyCity || draft.interviewCity}`,
    `日期：${shortDate(draft.date)}（禮拜${DAY_ZH[weekday(draft.date)]}）`,
    `時間：${draft.start}–${draft.end}`,
    office?.address ? `地點：${office.address}` : "",
    "",
    "資訊正確請點「確認」。要修改請點「修改日期」，會從面試日期重新選。",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function doneText(draft, schedule, changed) {
  const city = draft.interviewCity || draft.applyCity;
  const office = findOffice(city, schedule, draft.officeId) || officesForCity(city, schedule)[0];
  return [
    changed ? "已為您修改面試時間。" : "已為您完成預約。",
    `姓名：${draft.name}`,
    `電話：${draft.phone}`,
    `縣市：${draft.applyCity || draft.interviewCity}`,
    `日期：${shortDate(draft.date)}（禮拜${DAY_ZH[weekday(draft.date)]}）`,
    `時間：${draft.start}–${draft.end}`,
    `地點：${office?.address || ""}`,
    "若要改時間，請點「預約面試」再選「修改時間」。",
  ].join("\n");
}

function commandOf(event) {
  if (event?.type === "postback") return String(event.postback?.data || "").trim();
  if (event?.type === "message" && event.message?.type === "text") return String(event.message.text || "").trim();
  return "";
}

function isPostback(event, data) {
  return event?.type === "postback" && String(event.postback?.data || "") === data;
}

function textOf(event) {
  if (event?.type === "message" && event.message?.type === "text") return String(event.message.text || "").trim();
  return "";
}

function askName(draft) {
  return {
    reply: reply(NAME_TEXT),
    actions: [pendingOf({ ...draft, step: "name" })],
  };
}

function askJob(draft) {
  return {
    reply: reply(JOB_TEXT, jobButtons()),
    actions: [pendingOf({ ...draft, step: "job" }), draft.name ? { type: "touch", name: draft.name } : null].filter(Boolean),
  };
}

function askPhone(draft) {
  return {
    reply: reply(PHONE_TEXT),
    actions: [
      pendingOf({ ...draft, step: "phone" }),
      { type: "touch", name: draft.name, job: draft.job || undefined, jobPicked: Boolean(draft.job) },
    ],
  };
}

function askCity(draft, firstCity = "") {
  return {
    reply: reply(CITY_TEXT, cityButtons(firstCity)),
    actions: [
      pendingOf({ ...draft, step: "city", applyCity: "", interviewCity: "", date: "", start: "", end: "", officeId: "" }),
      { type: "touch", name: draft.name, phone: draft.phone, job: draft.job || undefined, jobPicked: Boolean(draft.job) },
    ],
  };
}

function nextMissing(draft, candidate, firstCity = "") {
  const profile = profileBits(candidate);
  const name = draft.name || profile.name;
  const job = draft.job || (profile.jobPicked ? profile.job : "");
  const phone = draft.phone || profile.phone;
  const next = { ...draft, name, job, phone };
  if (!name) return askName(next);
  if (!job) return askJob(next);
  if (!phone) return askPhone(next);
  return askCity(next, firstCity);
}

function showExisting(bookings, candidate, schedule) {
  return {
    reply: reply(mineText(bookings, candidate, schedule), [
      { label: "修改時間", data: "m:change" },
      { label: "取消面試", data: "m:cancel" },
    ]),
    actions: [{ type: "clear_pending" }],
  };
}

function noSlots(city, draft, userId) {
  return {
    reply: reply(`目前${city}沒有可預約的日期，請改選其他縣市。`, cityButtons()),
    actions: [pendingOf({ ...draft, step: "city", interviewCity: city })],
    notices: [{ xinghong_notice: "no_slots", userId, city }],
  };
}

function afterCity(city, applyCity, draft, ctx) {
  const days = bookableDays(ctx.schedule, city, ctx.today, ctx.nowHm, ctx.bookings, ctx.candidates, draft.bookingId);
  if (!days.length) return noSlots(city, { ...draft, applyCity, interviewCity: city }, ctx.userId);
  return {
    reply: reply(`請點選${city}的面試日期。`, dateButtons(days)),
    actions: [
      pendingOf({ ...draft, step: "date", applyCity, interviewCity: city, date: "", start: "", end: "", officeId: "" }),
      { type: "touch", city: applyCity, interviewCity: city, officeId: "" },
    ],
  };
}

function chooseCity(command, draft, ctx) {
  const city = command.split(":").pop();
  if (command.startsWith("m:city:") && !CITY_ORDER.includes(city)) {
    return { reply: reply("請點選下方的縣市。", cityButtons()), actions: [] };
  }
  if (command.startsWith("m:city:") && city === "南投") {
    const own = bookableDays(ctx.schedule, "南投", ctx.today, ctx.nowHm, ctx.bookings, ctx.candidates, draft.bookingId);
    if (!own.length) {
      return {
        reply: reply(NANTOU_TEXT, [
          { label: "台中", data: "m:nantou:台中" },
          { label: "彰化", data: "m:nantou:彰化" },
        ]),
        actions: [
          pendingOf({ ...draft, step: "nantou", applyCity: "南投", interviewCity: "" }),
          { type: "touch", city: "南投", interviewCity: "" },
        ],
      };
    }
  }
  if (command.startsWith("m:nantou:") && city !== "台中" && city !== "彰化") {
    return {
      reply: reply(NANTOU_TEXT, [
        { label: "台中", data: "m:nantou:台中" },
        { label: "彰化", data: "m:nantou:彰化" },
      ]),
      actions: [],
    };
  }
  const applyCity = command.startsWith("m:nantou:") ? "南投" : city;
  return afterCity(city, applyCity, draft, ctx);
}

function chooseDate(command, draft, ctx) {
  const city = draft.interviewCity;
  const days = city ? bookableDays(ctx.schedule, city, ctx.today, ctx.nowHm, ctx.bookings, ctx.candidates, draft.bookingId) : [];
  const date = command.startsWith("m:date:") ? command.slice("m:date:".length) : "";
  const picked = days.find((item) => item.date === date);
  if (!picked) {
    const closed = city && date && closedDatesForCity(ctx.schedule, city).includes(date);
    return {
      reply: reply((closed ? "這天因故暫停面試，請改選其他日期。\n" : "") + (days.length ? "請點選面試日期。" : "請先點選縣市。"), days.length ? dateButtons(days) : cityButtons()),
      actions: [pendingOf({ ...draft, step: days.length ? "date" : "city", start: "", end: "", officeId: "" })],
    };
  }
  return {
    reply: reply(`請點選 ${shortDate(date)}（禮拜${DAY_ZH[picked.day]}）的時段。`, timeButtons(picked.slots)),
    actions: [pendingOf({ ...draft, step: "time", date, start: "", end: "", officeId: "" })],
  };
}

function afterTime(draft, ctx) {
  const offices = officesForCity(draft.interviewCity, ctx.schedule);
  if (offices.length > 1) {
    return {
      reply: reply(PLACE_TEXT, placeButtons(draft.interviewCity, ctx.schedule)),
      actions: [pendingOf({ ...draft, step: "place" })],
    };
  }
  const officeId = offices[0]?.id || officeForCity(draft.interviewCity).id;
  const next = { ...draft, step: "confirm", officeId };
  return {
    reply: reply(summaryText(next, ctx.schedule), [
      { label: "確認", data: "m:ok" },
      { label: "修改日期", data: "m:redate" },
    ]),
    actions: [pendingOf(next), { type: "touch", officeId }],
  };
}

function chooseTime(command, draft, ctx) {
  const range = command.slice("m:time:".length);
  const [start, end] = range.split("-");
  const days = draft.interviewCity ? bookableDays(ctx.schedule, draft.interviewCity, ctx.today, ctx.nowHm, ctx.bookings, ctx.candidates, draft.bookingId) : [];
  const pickedDay = days.find((item) => item.date === draft.date);
  const slot = pickedDay?.slots.find((item) => item.start === start && item.end === end);
  if (!slot) {
    return {
      reply: reply("請點選下方的時段。", pickedDay ? timeButtons(pickedDay.slots) : dateButtons(days)),
      actions: [pendingOf({ ...draft, step: pickedDay ? "time" : "date" })],
    };
  }
  return afterTime({ ...draft, start: slot.start, end: slot.end }, ctx);
}

function choosePlace(command, draft, ctx) {
  const officeId = command.slice("m:place:".length);
  const allowed = officesForCity(draft.interviewCity, ctx.schedule);
  const place = allowed.find((item) => item.id === officeId) || findOffice(draft.interviewCity, ctx.schedule, officeId);
  if (!place || !allowed.some((item) => item.id === place.id) || !draft.date || !draft.start) {
    return {
      reply: reply("請點選下方的面試地點。", placeButtons(draft.interviewCity, ctx.schedule)),
      actions: [pendingOf({ ...draft, step: "place" })],
    };
  }
  const next = { ...draft, step: "confirm", officeId: place.id };
  return {
    reply: reply(summaryText(next, ctx.schedule), [
      { label: "確認", data: "m:ok" },
      { label: "修改日期", data: "m:redate" },
    ]),
    actions: [pendingOf(next), { type: "touch", officeId: place.id }],
  };
}

function confirmDraft(draft, ctx) {
  const city = draft.interviewCity;
  const openDays = city ? bookableDays(ctx.schedule, city, ctx.today, ctx.nowHm, [], [], "") : [];
  const days = city ? bookableDays(ctx.schedule, city, ctx.today, ctx.nowHm, ctx.bookings, ctx.candidates, draft.bookingId) : [];
  const scheduled = openDays.find((item) => item.date === draft.date)?.slots.find((item) => item.start === draft.start && item.end === draft.end);
  const slot = days.find((item) => item.date === draft.date)?.slots.find((item) => item.start === draft.start && item.end === draft.end);
  const offices = officesForCity(city, ctx.schedule);
  const place = findOffice(city, ctx.schedule, draft.officeId) || (offices.length === 1 ? offices[0] : null);
  if (scheduled && !slot) {
    return {
      reply: reply(SLOT_FULL_TEXT, timeButtons(days.find((item) => item.date === draft.date)?.slots || [])),
      actions: [pendingOf({ ...draft, step: "time" })],
    };
  }
  if (!place || !slot || !draft.name || !draft.phone) {
    return {
      reply: reply("這筆預約還不完整，請從面試日期重新選擇。", dateButtons(days)),
      actions: [pendingOf({ ...draft, step: "date", start: "", end: "", officeId: "" })],
    };
  }
  const changing = draft.menu === "change" && draft.bookingId;
  return {
    reply: reply(doneText({ ...draft, officeId: place.id }, ctx.schedule, changing), [
      { label: "我的面試", data: "m:mine" },
      { label: "預約面試", data: "m:menu" },
    ]),
    actions: [
      {
        type: changing ? "change" : "book",
        bookingId: draft.bookingId || "",
        picked: {
          date: draft.date,
          start: draft.start,
          end: draft.end,
          isoDay: weekday(draft.date),
          officeId: city === "台中" ? "taichung" : officeForCity(city).id,
          city,
          branchId: place.id,
          name: draft.name,
          phone: draft.phone,
          job: draft.job,
          applyCity: draft.applyCity || city,
        },
      },
      { type: "clear_pending" },
      {
        type: "touch",
        name: draft.name,
        phone: draft.phone,
        job: draft.job,
        jobPicked: true,
        city: draft.applyCity || city,
        interviewCity: city,
        officeId: place.id,
      },
    ],
    successText: doneText({ ...draft, officeId: place.id }, ctx.schedule, changing),
  };
}

function startReserve(candidate, bookings, schedule, today, nowHm) {
  const current = activeBookings(bookings, candidate?.id, today, nowHm);
  if (current.length) return showExisting(current, candidate, schedule);
  const draft = {
    menu: "book",
    bookingId: "",
    name: "",
    phone: "",
    job: "",
    applyCity: "",
    interviewCity: "",
    date: "",
    start: "",
    end: "",
    officeId: "",
    step: "",
  };
  return nextMissing(draft, candidate, "");
}

function startChange(candidate, bookings, schedule, today, nowHm) {
  const current = activeBookings(bookings, candidate?.id, today, nowHm);
  if (!current.length) {
    return { reply: reply(NO_BOOKING_TEXT, [{ label: "預約面試", data: "m:menu" }]), actions: [{ type: "clear_pending" }] };
  }
  const profile = profileBits(candidate);
  const draft = {
    menu: "change",
    bookingId: current[0].id,
    name: profile.name || String(candidate?.name || ""),
    phone: profile.phone,
    job: profile.job,
    applyCity: "",
    interviewCity: "",
    date: "",
    start: "",
    end: "",
    officeId: "",
    step: "city",
  };
  const firstCity = interviewCityOf(candidate);
  return askCity(draft, firstCity);
}

function startCancel(candidate, bookings, today, nowHm) {
  const current = activeBookings(bookings, candidate?.id, today, nowHm);
  if (!current.length) return { reply: reply(CANCEL_NONE_TEXT, MAIN_BUTTONS), actions: [] };
  return {
    reply: reply("確定要取消這次面試嗎？", [
      { label: "確認取消", data: "m:cancelok" },
      { label: "返回", data: "m:mine" },
    ]),
    actions: [pendingOf({ menu: "book", step: "cancel", bookingId: current[0].id })],
  };
}

function handleTextStep(text, draft, candidate, ctx) {
  if (draft.step === "name") {
    const latin = latinPersonName(text);
    if (!latin && !looksLikePersonName(text)) {
      return { reply: reply(NAME_BAD_TEXT), actions: [pendingOf({ ...draft, step: "name" })] };
    }
    const name = latin || String(text || "").replace(/\s+/g, "");
    return nextMissing({ ...draft, name }, { ...candidate, name, line_name_picked: true }, "");
  }
  if (draft.step === "phone") {
    const phone = normalizePhone(text);
    if (!/^09\d{8}$/.test(phone)) {
      return { reply: reply(PHONE_BAD_TEXT), actions: [pendingOf({ ...draft, step: "phone" })] };
    }
    return nextMissing({ ...draft, phone }, candidate, draft.menu === "change" ? interviewCityOf(candidate) : "");
  }
  if (draft.step === "job") {
    const job = parseJob(text);
    if (!job) return null;
    return nextMissing({ ...draft, job }, { ...candidate, job, line_job_picked: true }, "");
  }
  if (draft.step === "city" || draft.step === "nantou") {
    const city = parseCityAlias(text);
    if (draft.step === "nantou" && (city === "台中" || city === "彰化" || text === "台中" || text === "彰化")) {
      return chooseCity("m:nantou:" + (city || text), draft, ctx);
    }
    if (draft.step === "city" && city && CITY_ORDER.includes(city)) return chooseCity("m:city:" + city, draft, ctx);
    return null;
  }
  return null;
}

export function planBooking(event, ctx) {
  const raw = commandOf(event);
  const text = textOf(event);
  const pending = asPending(ctx.candidate?.line_pending);
  const draft = draftFrom(pending, ctx.candidate);
  const inFlow = pending?.menu === "book" || pending?.menu === "change";
  const bind = raw ? classifyBindText(raw) : null;
  if (bind) return { handled: true, bind, reply: null, actions: [], notices: [] };

  const postback = event?.type === "postback" ? raw : "";
  const keyword = text.replace(/\s+/g, "");

  if (postback === "m:mine" || keyword === "我的面試") {
    const current = activeBookings(ctx.bookings, ctx.candidate?.id, ctx.today, ctx.nowHm);
    return {
      handled: true,
      reply: reply(mineText(current, ctx.candidate, ctx.schedule), current.length ? [] : [{ label: "預約面試", data: "m:menu" }]),
      actions: [],
      notices: [],
    };
  }
  if (postback === "m:human" || keyword === "人工服務") {
    return {
      handled: true,
      reply: reply(HUMAN_TEXT),
      actions: [{ type: "human", kind: "question", message: raw || "人工服務" }],
      notices: [{ xinghong_notice: "human", userId: ctx.userId, name: ctx.candidate?.name || "" }],
    };
  }
  if (postback === "m:reserve") {
    const planned = startReserve(ctx.candidate, ctx.bookings, ctx.schedule, ctx.today, ctx.nowHm);
    return { handled: true, notices: [], ...planned };
  }
  if (postback === "m:change") {
    const planned = startChange(ctx.candidate, ctx.bookings, ctx.schedule, ctx.today, ctx.nowHm);
    return { handled: true, notices: [], ...planned };
  }
  if (postback === "m:cancel") {
    const planned = startCancel(ctx.candidate, ctx.bookings, ctx.today, ctx.nowHm);
    return { handled: true, notices: [], ...planned };
  }
  if (postback === "m:cancelok") {
    const current = activeBookings(ctx.bookings, ctx.candidate?.id, ctx.today, ctx.nowHm);
    if (!current.length) return { handled: true, reply: reply(CANCEL_NONE_TEXT, MAIN_BUTTONS), actions: [{ type: "clear_pending" }], notices: [] };
    const booking = current[0];
    return {
      handled: true,
      reply: reply(CANCEL_DONE_TEXT, [{ label: "預約面試", data: "m:menu" }]),
      actions: [{ type: "cancel" }, { type: "clear_pending" }],
      notices: [
        {
          xinghong_notice: "cancelled",
          name: ctx.candidate?.name || "",
          job: ctx.candidate?.job || "",
          city: interviewCityOf(ctx.candidate),
          date: String(booking.interview_date).slice(0, 10),
          start: String(booking.start_time || "").slice(0, 5),
          end: String(booking.end_time || "").slice(0, 5),
        },
      ],
      successText: CANCEL_DONE_TEXT,
    };
  }

  if (postback.startsWith("m:job:") || (inFlow && draft.step === "job" && text)) {
    const job = postback.startsWith("m:job:") ? postback.slice("m:job:".length) : parseJob(text);
    if (!JOBS.includes(job)) {
      if (postback.startsWith("m:job:")) return { handled: true, reply: reply(JOB_TEXT, jobButtons()), actions: [], notices: [] };
      return { handled: false };
    }
    const planned = nextMissing({ ...draft, job, menu: draft.menu || "book" }, { ...ctx.candidate, job, line_job_picked: true }, "");
    return { handled: true, notices: [], ...planned };
  }

  if (postback.startsWith("m:city:") || postback.startsWith("m:nantou:")) {
    if (!inFlow && !draft.name) {
      const planned = startReserve(ctx.candidate, ctx.bookings, ctx.schedule, ctx.today, ctx.nowHm);
      return { handled: true, notices: [], ...planned };
    }
    const planned = chooseCity(postback, draft, ctx);
    return { handled: true, notices: planned.notices || [], ...planned };
  }
  if (postback.startsWith("m:date:") || postback === "m:redate") {
    const planned = chooseDate(postback, draft, ctx);
    return { handled: true, notices: [], ...planned };
  }
  if (postback.startsWith("m:time:")) {
    const planned = chooseTime(postback, draft, ctx);
    return { handled: true, notices: [], ...planned };
  }
  if (postback.startsWith("m:place:")) {
    const planned = choosePlace(postback, draft, ctx);
    return { handled: true, notices: [], ...planned };
  }
  if (postback === "m:ok") {
    const current = activeBookings(ctx.bookings, ctx.candidate?.id, ctx.today, ctx.nowHm);
    if (draft.menu !== "change" && current.length) {
      const planned = showExisting(current, ctx.candidate, ctx.schedule);
      return { handled: true, notices: [], ...planned };
    }
    const planned = confirmDraft(draft, ctx);
    return { handled: true, notices: [], ...planned };
  }

  if (inFlow && text && (draft.step === "name" || draft.step === "phone" || draft.step === "job" || draft.step === "city" || draft.step === "nantou")) {
    const planned = handleTextStep(text, draft, ctx.candidate, ctx);
    if (planned) return { handled: true, notices: planned.notices || [], ...planned };
    if (draft.step === "name" || draft.step === "phone") {
      return { handled: true, reply: reply(draft.step === "name" ? NAME_BAD_TEXT : PHONE_BAD_TEXT), actions: [pendingOf(draft)], notices: [] };
    }
  }

  if (event?.type === "postback") {
    return { handled: false };
  }
  return { handled: false };
}

export function noticeForWrite(kind, candidate, picked) {
  return {
    xinghong_notice: kind,
    name: picked?.name || candidate?.name || "",
    job: picked?.job || candidate?.job || "",
    city: picked?.city || interviewCityOf(candidate),
    date: picked?.date || "",
    start: picked?.start || "",
    end: picked?.end || "",
  };
}

export function lineMessage(plannedReply) {
  if (!plannedReply?.text) return null;
  const msg = { type: "text", text: String(plannedReply.text).slice(0, 4900) };
  const items = buttons(plannedReply.quickReplies || []).map((item) => ({
    type: "action",
    action: { type: "postback", label: item.label, data: item.data, displayText: item.displayText },
  }));
  if (items.length) msg.quickReply = { items };
  return msg;
}
