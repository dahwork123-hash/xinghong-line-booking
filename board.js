import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import {
  composeOffer,
  composeReminder,
  applyOfficeDetails,
  officeForCity,
  officesForCity,
  officeForSlot,
  slotPlaceLabeler,
  reminderTemplateFor,
  composeInterviewNotice,
  DEFAULT_REMINDER_TEMPLATE,
  OFFICES as INTERVIEW_OFFICES,
  DEFAULT_CITY_RULES,
  DEFAULT_TAICHUNG_WEEK,
} from "./source/src/chat-offer.js?v=start20261230";
import {
  listDaySlots,
  upsertSlot,
  removeDaySlot,
  slotConflict as slotConflictAt,
  slotKey as makeSlotKey,
  parseSlotRef,
  slotRef,
} from "./source/src/schedule-slots.mjs?v=cities20261230";

const DAY = ["", "一", "二", "三", "四", "五", "六", "日"];
const OFFICES = {
  taichung: "台中",
  hsinchu: "新竹",
  taoyuan: "桃園",
  changhua: "彰化",
  chiayi: "嘉義",
  nantou: "南投",
  shuangbei: "雙北",
  keelung: "基隆",
  yilan: "宜蘭",
  tainan: "台南",
  kaohsiung: "高雄",
};
const JOBS = ["社宅顧問", "儲備主管"];
const CITIES = ["新竹", "桃園", "台中", "彰化", "嘉義", "南投", "雙北", "基隆", "宜蘭", "台南", "高雄"];
const SOURCES = ["104人力銀行", "1111人力銀行", "FB廣告", "其他", "未知"];
const SB_URL = "https://xpbownhiedurytlyqszu.supabase.co";
const SB_KEY = "sb_publishable__436wSaJmMI04vWqRSYAug_AQ0Jo5Lm";
const SB = createClient(SB_URL, SB_KEY);
const KEY = "xinghong-pages-board-v4";
/** 台中目前標準排班：文心路／台中路 × 處長 */
const DEFAULT_TAICHUNG_ASSIGNMENTS = {
  "taichung|general|1|11:00": "zhong-5",
  "taichung|general|1|14:00": "zhong-1",
  "taichung|general|2|11:00": "zhong-4",
  "taichung|general|2|14:00": "zhong-6",
  "taichung|general|2|16:00": "zhong-3",
  "taichung|general|3|14:00": "zhong-5",
  "taichung|general|3|16:00": "zhong-3",
  "taichung|general|4|11:00": "zhong-6",
  "taichung|general|4|14:00": "zhong-2",
  "taichung|general|4|16:00": "zhong-1",
  "taichung|general|5|14:00": "zhong-4",
  "taichung|general|5|16:00": "zhong-2",
};
const seed = {
  directors: [
    { id: "zhong-1", name: "黃岳澤", title: "處長", unit: "中一處", officeId: "taichung", pool: "general", notifyEmail: "", notifyLine: "" },
    { id: "zhong-2", name: "賴重丞", title: "處長", unit: "中二處", officeId: "taichung", pool: "general", notifyEmail: "", notifyLine: "" },
    { id: "zhong-3", name: "吳震", title: "處長", unit: "中三處", officeId: "taichung", pool: "general", notifyEmail: "", notifyLine: "" },
    { id: "zhong-4", name: "吳清蓮", title: "處長", unit: "中四處", officeId: "taichung", pool: "general", notifyEmail: "", notifyLine: "" },
    { id: "zhong-5", name: "童翊桓", title: "處長", unit: "中五處", officeId: "taichung", pool: "general", notifyEmail: "", notifyLine: "" },
    { id: "zhong-6", name: "蘇睿雅", title: "處長", unit: "中六處", officeId: "taichung", pool: "general", notifyEmail: "", notifyLine: "" },
  ],
  rules: structuredClone(DEFAULT_CITY_RULES),
};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const addMinutes = (hhmm, minutes) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
};
const parseRange = (value) => {
  const s = String(value || "").trim();
  const m = s.match(/^(([01]\d|2[0-3]):[0-5]\d)(?:\s*[-–~到至]\s*(([01]\d|2[0-3]):[0-5]\d))?$/);
  if (!m) return { start: "", end: "" };
  return { start: m[1], end: m[3] || addMinutes(m[1], 120) };
};
const rangeLabel = (value) => {
  const p = parseRange(value);
  return p.start || "";
};
const startLabel = (start) => String(start || "").slice(0, 5);
const displayChatText = (text) =>
  String(text || "").replace(/\b(([01]\d|2[0-3]):[0-5]\d)\s*[–\-]\s*([01]\d|2[0-3]):[0-5]\d\b/g, "$1");
const rangeToken = (start, end) => start + "-" + (end || addMinutes(start, 120));
const slotKey = (o, p, d, t, b = "") => makeSlotKey(o, p, d, t, b);
const color = (id) => {
  const p = ["#0f7a56", "#1d6fbf", "#b45309", "#7c3aed", "#be185d", "#0f766e"];
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return p[h % p.length];
};
const $ = (s) => document.querySelector(s);
const toast = (m) => {
  $("#toast").textContent = m;
};
const rpcError = (err) => String(err?.message || err || "");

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
function addDays(ymd, n) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
function isoWeekday(ymd) {
  return new Date(ymd + "T12:00:00+08:00").getUTCDay() || 7;
}
function mondayOf(ymd) {
  return addDays(ymd, 1 - isoWeekday(ymd));
}
function dateForDay(weekOffset, day) {
  return addDays(mondayOf(addDays(taipeiToday(), weekOffset * 7)), day - 1);
}

const defaults = () => {
  const assignments = { ...DEFAULT_TAICHUNG_ASSIGNMENTS };
  for (const r of seed.rules) {
    if (r.officeId === "taichung" && r.pool === "general") continue;
    for (const [day, times] of Object.entries(r.isoWeekdays || {}))
      for (const time of times) {
        const dir = seed.directors.find((d) => d.officeId === r.officeId && d.pool === r.pool);
        if (dir) assignments[slotKey(r.officeId, r.pool, day, time)] = dir.id;
      }
  }
  return {
    directors: structuredClone(seed.directors),
    rules: structuredClone(seed.rules),
    assignments,
    closedDates: [],
    closedDatesByCity: {},
    officeIndex: 0,
    slotHours: 2,
  };
};

let board = defaults();
let dirty = false;
const DIRTY_KEY = KEY + ":dirty";
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || "null");
  if (saved?.directors && saved?.rules)
    board = {
      ...defaults(),
      ...saved,
      closedDates: normalizeClosedDateList(saved.closedDates),
      closedDatesByCity: normalizeClosedDatesByCity(saved.closedDatesByCity),
    };
  dirty = localStorage.getItem(DIRTY_KEY) === "1";
} catch {}
ensureCities(board);
ensureBindCodes(board);
normalizeClosedDates(board);

let candidates = [];
let bookings = [];
let reminders = [];
let weekOffset = 0;
let statsFrom = addDays(taipeiToday(), -29);
let statsTo = taipeiToday();
let stats = { people: 0, sessions: 0, days: [], cities: [], rows: [], joined: [] };
let statCity = "";
let statDir = "";

function ensureCities(next) {
  const have = new Set((next.rules || []).map((r) => r.officeId));
  let added = false;
  for (const extra of DEFAULT_CITY_RULES) {
    if (!have.has(extra.officeId)) {
      next.rules.push(structuredClone(extra));
      added = true;
    }
  }
  const order = DEFAULT_CITY_RULES.map((r) => r.officeId);
  next.rules.sort((a, b) => order.indexOf(a.officeId) - order.indexOf(b.officeId));
  if (next.officeIndex >= next.rules.length) next.officeIndex = 0;
  next.lineOffers = next.lineOffers || {};
  next.lineReminders = next.lineReminders || {};
  next.officeDetails = next.officeDetails || {};
  normalizeClosedDates(next);
  return added;
}

/* ---------- 暫停面試日期 ----------
 * closedDates：全部縣市停面（颱風假／國定假，沿用舊格式）
 * closedDatesByCity：{ 嘉義: ["2026-12-24"] } 只停該縣市
 * （這裡全用 function 宣告、不用頂層 const，因為開頁時 ensureCities 會在下方 const 初始化前就呼叫）
 */
function normCityName(city) {
  return String(city || "").trim().replace(/臺/g, "台");
}
function normalizeClosedDateList(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return [...new Set(list.map((d) => String(d || "").trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
}
function normalizeClosedDatesByCity(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, dates] of Object.entries(raw)) {
    const city = normCityName(key);
    if (!CITIES.includes(city)) continue;
    const list = normalizeClosedDateList([...(out[city] || []), ...(Array.isArray(dates) ? dates : [])]);
    if (list.length) out[city] = list;
  }
  return out;
}
function normalizeClosedDates(next) {
  next.closedDates = normalizeClosedDateList(next.closedDates);
  next.closedDatesByCity = normalizeClosedDatesByCity(next.closedDatesByCity);
  return next;
}
/** scope：「all」= 全部縣市；其他 = 縣市名稱。回傳是否有變動。 */
function addClosedDate(next, ymd, scope) {
  const date = String(ymd || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  normalizeClosedDates(next);
  if (scope === "all") {
    if (next.closedDates.includes(date)) return false;
    next.closedDates = normalizeClosedDateList([...next.closedDates, date]);
    return true;
  }
  const city = normCityName(scope);
  if (!CITIES.includes(city)) return false;
  const have = next.closedDatesByCity[city] || [];
  if (have.includes(date)) return false;
  next.closedDatesByCity[city] = normalizeClosedDateList([...have, date]);
  return true;
}
function removeClosedDate(next, ymd, scope) {
  const date = String(ymd || "").trim();
  normalizeClosedDates(next);
  if (scope === "all") {
    const before = next.closedDates.length;
    next.closedDates = next.closedDates.filter((d) => d !== date);
    return next.closedDates.length !== before;
  }
  const city = normCityName(scope);
  const have = next.closedDatesByCity[city] || [];
  if (!have.includes(date)) return false;
  const left = have.filter((d) => d !== date);
  if (left.length) next.closedDatesByCity[city] = left;
  else delete next.closedDatesByCity[city];
  return true;
}
/** 依日期排序列出全部暫停日期；同一天「全部縣市」排最前，其餘照 CITIES 順序。 */
function closedDateRows(next) {
  const rows = (next.closedDates || []).map((date) => ({ date, scope: "all", label: "全部縣市" }));
  for (const city of CITIES)
    for (const date of next.closedDatesByCity?.[city] || []) rows.push({ date, scope: city, label: city });
  const rank = (s) => (s === "all" ? -1 : CITIES.indexOf(s));
  return rows.sort((a, b) => a.date.localeCompare(b.date) || rank(a.scope) - rank(b.scope));
}
function isDateClosedGlobal(ymd) {
  return (board.closedDates || []).map(String).includes(String(ymd));
}
function isDateClosedCity(ymd, city = currentCity()) {
  const key = normCityName(city);
  return (board.closedDatesByCity?.[key] || []).map(String).includes(String(ymd));
}
function isDateClosed(ymd, city = currentCity()) {
  return isDateClosedGlobal(ymd) || isDateClosedCity(ymd, city);
}

function newBindCode(used = new Set()) {
  let code = String(100000 + Math.floor(Math.random() * 900000));
  while (used.has(code)) code = String(100000 + Math.floor(Math.random() * 900000));
  used.add(code);
  return code;
}

function ensureBindCodes(next) {
  const used = new Set((next.directors || []).map((d) => d.bindCode).filter(Boolean));
  let added = false;
  for (const d of next.directors || []) {
    if (!d.bindCode) {
      d.bindCode = newBindCode(used);
      added = true;
    }
  }
  return added;
}

function syncOfferFromSchedule() {
  const id = currentOfficeId();
  const text = composeOffer(weekdays(), currentOffice(), slotPlaceLabeler(currentCity(), board));
  board.lineOffers = board.lineOffers || {};
  board.lineOffers[id] = text;
  if (id === "taichung") board.lineOffer = text;
}

let scheduleEpoch = 0;
let saveTail = Promise.resolve();
let noticeIds = [];
let cloudReady = false;

function rememberDirty(on) {
  dirty = on;
  localStorage.setItem(DIRTY_KEY, on ? "1" : "0");
}

function missingRpc(err) {
  return /PGRST202|schema cache|Could not find the function|does not exist|42883/i.test(rpcError(err));
}

function friendlyError(err) {
  const msg = rpcError(err);
  if (msg.includes("SLOT_FULL")) return "新時間已經額滿，已排的人沒有改過去。";
  if (msg.includes("INVALID_TIME")) return "結束時間要比開始時間晚。";
  if (msg.includes("ALREADY_BOOKED")) return "這位已經有面試時間。";
  return msg;
}

async function writeSchedule(quiet, epoch) {
  const payload = structuredClone(board);
  const saved = await rpc("xinghong_save_schedule", { p_value: payload });
  if (epoch !== scheduleEpoch) return writeSchedule(quiet, scheduleEpoch);
  if (syncBinds(saved?.directors) && !$("#dialog")?.open) render();
  rememberDirty(false);
  localStorage.setItem(KEY, JSON.stringify(board));
  if (!quiet) toast("時間表已存進雲端。重新整理後會是這份時間。");
}

function persist(quiet) {
  if (!cloudReady) {
    if (!quiet) toast("時間表還在載入，請稍候再儲存。");
    return Promise.resolve();
  }
  scheduleEpoch += 1;
  const epoch = scheduleEpoch;
  rememberDirty(true);
  localStorage.setItem(KEY, JSON.stringify(board));
  const job = saveTail.then(() => writeSchedule(quiet, epoch));
  saveTail = job.catch((err) => {
    rememberDirty(true);
    toast("時間沒有存進雲端：" + friendlyError(err) + " 請再按一次儲存，先不要重新整理。");
  });
  return job;
}

function markDirty(msg, move) {
  syncOfferFromSchedule();
  render();
  return persist(true)
    .then(async () => {
      let moved = [];
      if (move) {
        try {
          moved = await rescheduleMatchingBookings(move);
        } catch (err) {
          toast("時間表已存進雲端，但已排的人沒有改到新時間：" + friendlyError(err));
          return;
        }
      }
      const extra = moved.length ? ` 已一併更新 ${moved.length} 筆已排面試的時間。` : "";
      if (msg) toast(msg + "，已存進雲端。" + extra);
      if (moved.length) {
        render();
        showNoticeOffer(moved);
      }
    })
    .catch(() => {
      render();
    });
}

function bookingsOnWeekdaySlot(day, start, directorId = "") {
  const city = currentCity();
  return bookings.filter((b) => {
    if (b.start_time !== start || !b.interview_date || b.interview_date < taipeiToday()) return false;
    if (isoWeekday(b.interview_date) !== Number(day)) return false;
    const person = candidates.find((x) => x.id === b.candidate_id);
    if ((person?.interview_city || person?.apply_city || "") !== city) return false;
    if (directorId && b.director_id && b.director_id !== directorId) return false;
    return true;
  });
}

async function rescheduleMatchingBookings(move) {
  if (!move?.oldStart || !move.newStart || !move.newEnd) return [];
  const rows = bookingsOnWeekdaySlot(move.day, move.oldStart, move.directorId || "");
  if (!rows.length) return [];
  const unchanged = rows.every(
    (b) =>
      b.start_time === move.newStart &&
      b.end_time === move.newEnd &&
      (b.director_id || "") === (move.directorId || "") &&
      (b.director_label || "") === (move.directorLabel || ""),
  );
  if (unchanged) return [];
  const cap = board.rules[board.officeIndex]?.capacity || 5;
  try {
    await rpc("xinghong_reschedule_bookings", {
      p_ids: rows.map((b) => b.id),
      p_start: move.newStart,
      p_end: move.newEnd,
      p_director_id: move.directorId || "",
      p_director_label: move.directorLabel || "",
      p_capacity: cap,
    });
    for (const b of rows) {
      b.start_time = move.newStart;
      b.end_time = move.newEnd;
      b.director_id = move.directorId || "";
      b.director_label = move.directorLabel || "";
    }
    return rows;
  } catch (err) {
    if (!missingRpc(err)) throw err;
  }
  const moved = [];
  for (const b of rows) {
    const prev = { ...b };
    await rpc("xinghong_cancel", { p_booking_id: b.id });
    try {
      const created = await rpc("xinghong_assign", {
        p_candidate_id: b.candidate_id,
        p_date: b.interview_date,
        p_start: move.newStart,
        p_end: move.newEnd,
        p_director_id: move.directorId || "",
        p_director_label: move.directorLabel || "",
        p_capacity: cap,
      });
      b.id = created?.id || b.id;
      b.start_time = move.newStart;
      b.end_time = move.newEnd;
      b.director_id = move.directorId || "";
      b.director_label = move.directorLabel || "";
      moved.push(b);
    } catch (assignErr) {
      try {
        const restored = await rpc("xinghong_assign", {
          p_candidate_id: prev.candidate_id,
          p_date: prev.interview_date,
          p_start: prev.start_time,
          p_end: prev.end_time,
          p_director_id: prev.director_id || "",
          p_director_label: prev.director_label || "",
          p_capacity: cap,
        });
        b.id = restored?.id || prev.id;
        b.start_time = prev.start_time;
        b.end_time = prev.end_time;
      } catch {}
      throw assignErr;
    }
  }
  return moved;
}

function showNoticeOffer(rows) {
  const people = rows
    .map((b) => ({ booking: b, candidate: candidates.find((x) => x.id === b.candidate_id) }))
    .filter((p) => p.booking);
  if (!people.length) return;
  const sample = people[0];
  const city = sample.candidate?.interview_city || sample.candidate?.apply_city || currentCity();
  const office = officeForSlot(city, board, sample.booking.interview_date, sample.booking.start_time, sample.booking.director_id);
  const preview = composeInterviewNotice({
    date: sample.booking.interview_date,
    start: sample.booking.start_time,
    end: "",
    office,
    directorLabel: sample.booking.director_label || "",
  });
  noticeIds = people.filter((p) => p.candidate?.line_user_id).map((p) => p.booking.id);
  const list = people
    .map((p) => `<li>${esc(p.candidate?.name || "面試者")} ${esc(p.booking.interview_date)} ${esc(startLabel(p.booking.start_time))}：${p.candidate?.line_user_id ? "可以發 LINE" : "沒有 LINE userId，這次不會發"}</li>`)
    .join("");
  const dates = new Set(people.map((p) => p.booking.interview_date)).size;
  modal(
    `<h2>要發 LINE 通知給面試者嗎？</h2><p>時段已經存好。按「發送通知」才會寄出；同一個面試時間不會重發。先不送就只改時間、不發訊息。</p>${dates > 1 ? "<p>不同日期會各自帶上該場的日期。</p>" : ""}<pre class="line-copy">${esc(preview)}</pre><ul>${list}</ul><p><button type="button" class="primary" data-act="send-line-notice" ${noticeIds.length ? "" : "disabled"}>發送通知</button> <button type="button" data-act="skip-line-notice">先不送</button></p>`,
  );
}

async function flushCandidateNotices() {
  const res = await fetch(SB_URL + "/functions/v1/line-notify", {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SB_KEY, Authorization: "Bearer " + SB_KEY },
    body: "{}",
  });
  if (res.status === 404) return { deployed: false };
  let body = {};
  try {
    body = await res.json();
  } catch {}
  if (!res.ok) return { deployed: true, ok: false, error: body.error || body.detail || res.status };
  return { deployed: true, ok: true, sent: body.sent || 0, failed: body.failed || 0 };
}

function syncBinds(dirs) {
  if (!Array.isArray(dirs)) return false;
  let changed = false;
  for (const d of board.directors || []) {
    const s = dirs.find((x) => x.id === d.id);
    if (!s) continue;
    for (const k of ["notifyLine", "notifyLineName", "bindCode"]) {
      if ((s[k] || "") !== (d[k] || "") && (k !== "bindCode" || s[k])) {
        d[k] = s[k] || "";
        changed = true;
      }
    }
  }
  if (changed) localStorage.setItem(KEY, JSON.stringify(board));
  return changed;
}

async function refreshBinds() {
  if (!authed) return;
  try {
    const data = await rpc("xinghong_board");
    if (syncBinds(data?.schedule?.directors)) {
      if ($("#dialog").open) return;
      render();
    }
  } catch {}
}
window.addEventListener("focus", refreshBinds);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshBinds();
});
const group = (r) => board.directors.filter((d) => d.officeId === r.officeId && d.pool === r.pool);
const directorLabel = (id) => {
  const d = board.directors.find((x) => x.id === id);
  return d ? [d.unit, d.name].filter(Boolean).join(" ") : "";
};
function currentCity() {
  return OFFICES[currentOfficeId()] || "台中";
}
function cityCandidates() {
  const city = currentCity();
  return candidates.filter((c) => (c.apply_city || "") === city || (c.interview_city || "") === city);
}
const slotBookings = (date, start, directorId = "") => {
  const city = currentCity();
  return bookings.filter((b) => {
    if (b.interview_date !== date || b.start_time !== start) return false;
    const c = candidates.find((x) => x.id === b.candidate_id);
    if ((c?.interview_city || c?.apply_city || "") !== city) return false;
    if (directorId && b.director_id && b.director_id !== directorId) return false;
    return true;
  });
};
const activeBooking = (candidateId) =>
  bookings.find((b) => b.candidate_id === candidateId && b.interview_date >= taipeiToday());

/* ===================== 登入（工具箱帳號）＋帶 token 的 RPC ===================== */
const AUTH_KEY = "xinghong-board-auth-v1";
let authToken = "";
let authName = "";
let authed = false;
/** 後台名單管理者（處長）。前端只用來決定入口顯示，真正權限在 SQL xinghong_staff_owner_id */
const STAFF_OWNER_NAME = "簡為倢";
let ownerHint = false;
/** 後台名單頁狀態；status: idle | loading | ready | missing（SQL 未套用）| error */
const staffUi = { status: "idle", rows: [], error: "", q: "", results: null, searching: false, searchSeq: 0, timer: 0 };
/** 資料庫尚未套用 interview-admin-auth（找不到帶 p_token 的函式）時，本次載入都走舊呼叫 */
let legacyRpc = false;

async function rawRpc(name, args = {}) {
  const { data, error, status } = await SB.rpc(name, args);
  if (error) {
    if (status && error.status == null) error.status = status;
    throw error;
  }
  return data;
}
const isMissingFn = (err) =>
  err?.code === "PGRST202" || err?.status === 404 || /could not find the function/i.test(String(err?.message || ""));
const isAuthFail = (data) => !!data && typeof data === "object" && !Array.isArray(data) && data.ok === false && data.code === "auth";

async function rpc(name, args = {}) {
  if (!String(name).startsWith("xinghong_")) return rawRpc(name, args);
  if (!legacyRpc) {
    try {
      const data = await rawRpc(name, { p_token: authToken, ...args });
      if (isAuthFail(data)) {
        authExpired(data.error);
        throw new Error(data.error || "請先登入面試後台");
      }
      return data;
    } catch (err) {
      if (!isMissingFn(err)) throw err;
      legacyRpc = true;
      console.info("[面試後台] 相容模式：資料庫尚未套用登入權限（找不到帶 p_token 的 " + name + "），改用舊呼叫。");
    }
  }
  return rawRpc(name, args);
}

/* 設定頁「面試者要找真人時，通知誰」：選項＝後台名單（在名單加入或移除的人會自動跟著變） */
let humanNotifyStaff = null;
let humanNotifySelected = "";
async function loadHumanNotifyStaff() {
  try {
    const r = await rpc("xinghong_human_notify_options");
    if (r && r.ok && Array.isArray(r.rows)) {
      humanNotifyStaff = r.rows;
      humanNotifySelected = r.selected || "";
      return true;
    }
  } catch (e) {
    console.info("[面試後台] 讀不到後台名單選項，暫用原本的處長清單。", rpcError(e));
  }
  return false;
}

async function loadCloud() {
  const seen = scheduleEpoch;
  try {
    const data = await rpc("xinghong_board");
    if (!data) throw new Error("沒有讀到時間表");
    candidates = data.candidates || [];
    bookings = data.bookings || [];
    const stale = seen !== scheduleEpoch || dirty;
    cloudReady = true;
    if (!stale && data?.schedule?.directors && data?.schedule?.rules) {
      board = {
        ...defaults(),
        ...data.schedule,
        closedDates: normalizeClosedDateList(data.schedule.closedDates),
        closedDatesByCity: normalizeClosedDatesByCity(data.schedule.closedDatesByCity),
      };
      rememberDirty(false);
      const addedCities = ensureCities(board);
      const addedCodes = ensureBindCodes(board);
      localStorage.setItem(KEY, JSON.stringify(board));
      if (addedCities || addedCodes) await persist(true);
    } else if (!stale) {
      ensureCities(board);
      ensureBindCodes(board);
      normalizeClosedDates(board);
      await persist(true);
    } else if (dirty) {
      persist(true).catch(() => {});
    }
    await loadHumanNotifyStaff();
    reminders = (await rpc("xinghong_due_reminders")) || [];
    await loadStats();
  } catch (e) {
    toast("讀取面試者失敗：" + rpcError(e));
  }
}

const HOURS = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"];
let selectedDir = null;
let drag = null;
let justDragged = false;

function minutesOf(hhmm) {
  const [h, m] = String(hhmm).split(":").map(Number);
  return h * 60 + m;
}

function weekdays() {
  return board.rules[board.officeIndex]?.isoWeekdays || {};
}
async function loadStats() {
  try {
    stats = (await rpc("xinghong_interview_stats", { p_from: statsFrom, p_to: statsTo })) || stats;
    if (stats?.from) statsFrom = stats.from;
    if (stats?.to) statsTo = stats.to;
    const span = Math.round((new Date(statsTo) - new Date(statsFrom)) / 86400000) + 1;
    try {
      prevStats = await rpc("xinghong_interview_stats", { p_from: addDays(statsFrom, -span), p_to: addDays(statsFrom, -1) });
    } catch {
      prevStats = null;
    }
  } catch (e) {
    toast("讀取面試人數失敗：" + rpcError(e));
  }
}

function currentOfficeId() {
  return board.rules[board.officeIndex]?.officeId || "taichung";
}
function currentOffice() {
  return applyOfficeDetails(INTERVIEW_OFFICES[currentOfficeId()] || INTERVIEW_OFFICES.taichung, board);
}
function extraOfficesList(id) {
  const list = board.officeDetails?.[id]?.extras;
  return Array.isArray(list) ? list : [];
}
function writeExtraOffices(id, extras) {
  board.officeDetails = board.officeDetails || {};
  board.officeDetails[id] = { ...(board.officeDetails[id] || {}), extras };
}
function branchChoices(officeId) {
  return extraOfficesList(officeId).length ? officesForCity(OFFICES[officeId] || "台中", board) : [];
}
function directorBranch(d) {
  const choices = branchChoices(d?.officeId);
  if (!choices.length) return null;
  return choices.find((o) => o.id === d.branchId) || choices[0];
}
function branchOfDirector(directorId) {
  const d = board.directors.find((x) => x.id === directorId);
  return directorBranch(d)?.id || "";
}
function daySlots(r, day) {
  return listDaySlots({
    assignments: board.assignments,
    isoWeekdays: r.isoWeekdays,
    officeId: r.officeId,
    pool: r.pool,
    day,
    branchOfDirector,
  });
}
function placeByBranch(officeId, branchId) {
  const choices = branchChoices(officeId);
  if (!choices.length) return null;
  return choices.find((o) => o.id === branchId) || null;
}
function applySlotChange(r, next) {
  board.assignments = next.assignments;
  r.isoWeekdays = next.isoWeekdays;
}
function slotPlace(day, time, branchId = "") {
  const r = board.rules[board.officeIndex];
  if (branchId) return placeByBranch(r.officeId, branchId) || directorBranch({ officeId: r.officeId, branchId });
  const dir = board.directors.find((d) => d.id === board.assignments[slotKey(r.officeId, r.pool, day, time)]);
  return dir ? directorBranch(dir) : null;
}
function moveSlotMeta(fromKey, toKey) {
  const dirId = board.assignments[fromKey];
  delete board.assignments[fromKey];
  if (toKey && dirId) board.assignments[toKey] = dirId;
}
function savedOfferText() {
  const id = currentOfficeId();
  return String((board.lineOffers && board.lineOffers[id]) || (id === "taichung" ? board.lineOffer : "") || "").trim();
}
function currentOfferSaved() {
  return Boolean(savedOfferText());
}
function offerText() {
  return savedOfferText() || composeOffer(weekdays(), currentOffice(), slotPlaceLabeler(currentCity(), board));
}

function slotSpan(time) {
  const p = parseRange(time);
  return Math.max(1, Math.round((minutesOf(p.end) - minutesOf(p.start)) / 60));
}

function clampEnd(start, hours) {
  let end = addMinutes(start, hours * 60);
  if (end > "18:00") end = "18:00";
  return end > start ? end : "";
}

function slotConflict(day, start, end, ignoreTime, branchId = "", ignoreBranchId = "") {
  const r = board.rules[board.officeIndex];
  return slotConflictAt({
    assignments: board.assignments,
    isoWeekdays: r.isoWeekdays,
    officeId: r.officeId,
    pool: r.pool,
    day,
    start,
    end,
    branchId,
    ignoreTime,
    ignoreBranchId: ignoreBranchId || (ignoreTime ? branchId : ""),
    branchOfDirector,
  });
}

function assignDirectorToCell(day, hour, directorId, branchId = "") {
  const r = board.rules[board.officeIndex];
  const dir = board.directors.find((d) => d.id === directorId);
  if (!dir) return;
  const placeId = branchId || branchOfDirector(dir.id);
  const covering = daySlots(r, day).find((slot) => {
    const p = parseRange(slot.time);
    return p.start <= hour && hour < p.end && (slot.branchId || "") === (placeId || "");
  });
  if (covering) {
    applySlotChange(r, upsertSlot({
      assignments: board.assignments,
      isoWeekdays: r.isoWeekdays,
      officeId: r.officeId,
      pool: r.pool,
      day,
      time: covering.time,
      branchId: covering.branchId || placeId,
      directorId: dir.id,
      oldTime: covering.time,
      oldBranchId: covering.branchId || placeId,
    }));
    markDirty(`${dir.name} 改排在星期${DAY[day]} ${rangeLabel(covering.time)}`);
    return;
  }
  const hours = board.slotHours === 1 ? 1 : 2;
  const end = clampEnd(hour, hours);
  if (!end) {
    toast("這個鐘點無法再加時段。");
    return;
  }
  if (slotConflict(day, hour, end, "", placeId)) {
    toast("此時段跟同一地點已有的格子重疊，請改拉到空白格。");
    return;
  }
  const time = rangeToken(hour, end);
  applySlotChange(r, upsertSlot({
    assignments: board.assignments,
    isoWeekdays: r.isoWeekdays,
    officeId: r.officeId,
    pool: r.pool,
    day,
    time,
    branchId: placeId,
    directorId: dir.id,
  }));
  markDirty(`${dir.name} 已排進星期${DAY[day]} ${hour}`);
}

function relocateSlot(fromDay, fromTime, toDay, toHour, branchId = "") {
  const r = board.rules[board.officeIndex];
  const p = parseRange(fromTime);
  if (fromDay === toDay && p.start === toHour) return;
  const placeId = branchId || branchOfDirector(board.assignments[slotKey(r.officeId, r.pool, fromDay, fromTime, branchId)] || board.assignments[slotKey(r.officeId, r.pool, fromDay, fromTime)]);
  const covering = daySlots(r, toDay).find((slot) => {
    const q = parseRange(slot.time);
    return q.start <= toHour && toHour < q.end && (slot.branchId || "") === (placeId || "");
  });
  const fromSlot = daySlots(r, fromDay).find((slot) => slot.time === fromTime && (slot.branchId || "") === (placeId || ""));
  const dirId = fromSlot?.directorId || board.assignments[slotKey(r.officeId, r.pool, fromDay, fromTime, placeId)] || board.assignments[slotKey(r.officeId, r.pool, fromDay, fromTime)];
  if (covering) {
    if (dirId) assignDirectorToCell(toDay, toHour, dirId, placeId);
    return;
  }
  const end = clampEnd(toHour, slotSpan(fromTime));
  if (!end) {
    toast("這個鐘點無法再放時段。");
    return;
  }
  if (slotConflict(toDay, toHour, end, fromDay === toDay ? fromTime : "", placeId, fromDay === toDay ? placeId : "")) {
    toast("此時段跟同一地點已有的格子重疊，請改拉到空白格。");
    return;
  }
  const next = rangeToken(toHour, end);
  applySlotChange(r, upsertSlot({
    assignments: board.assignments,
    isoWeekdays: r.isoWeekdays,
    officeId: r.officeId,
    pool: r.pool,
    day: toDay,
    time: next,
    branchId: placeId,
    directorId: dirId,
    oldTime: fromDay === toDay ? fromTime : "",
    oldBranchId: fromDay === toDay ? placeId : "",
  }));
  if (fromDay !== toDay) {
    applySlotChange(r, removeDaySlot({
      assignments: board.assignments,
      isoWeekdays: r.isoWeekdays,
      officeId: r.officeId,
      pool: r.pool,
      day: fromDay,
      time: fromTime,
      branchId: placeId,
    }));
  }
  const dir = board.directors.find((d) => d.id === dirId);
  markDirty(`${dir?.name || "此時段"} 已改到星期${DAY[toDay]} ${toHour}`);
}

function resizeSlot(day, time, branchId = "") {
  const r = board.rules[board.officeIndex];
  const p = parseRange(time);
  const slot = daySlots(r, day).find((s) => s.time === time && (s.branchId || "") === (branchId || "")) || { branchId, directorId: board.assignments[slotKey(r.officeId, r.pool, day, time)] || "" };
  const placeId = slot.branchId || branchId;
  const nextHours = slotSpan(time) <= 1 ? 2 : 1;
  const end = clampEnd(p.start, nextHours);
  if (!end) {
    toast("無法再加長這個時段。");
    return;
  }
  if (slotConflict(day, p.start, end, time, placeId, placeId)) {
    toast("加長後會跟同一地點的隔壁時段重疊。");
    return;
  }
  const next = rangeToken(p.start, end);
  const dirId = slot.directorId || "";
  applySlotChange(r, upsertSlot({
    assignments: board.assignments,
    isoWeekdays: r.isoWeekdays,
    officeId: r.officeId,
    pool: r.pool,
    day,
    time: next,
    branchId: placeId,
    directorId: dirId,
    oldTime: time,
    oldBranchId: placeId,
  }));
  markDirty(`已調整星期${DAY[day]} ${rangeLabel(next)}`, {
    day,
    oldStart: p.start,
    newStart: p.start,
    newEnd: end,
    directorId: dirId,
    directorLabel: directorLabel(dirId),
  });
}

function closedTag(ymd, city) {
  if (isDateClosedGlobal(ymd)) return `<span class="day-closed-tag pill bad">全部縣市停面</span>`;
  if (isDateClosedCity(ymd, city)) return `<span class="day-closed-tag pill warn">${esc(city)} 停面</span>`;
  return "";
}

function renderSlotGrid(r) {
  const city = OFFICES[r.officeId] || currentCity();
  const heads =
    `<div class="grid-corner"></div>` +
    [1, 2, 3, 4, 5, 6, 7]
      .map((d) => {
        const ymd = dateForDay(weekOffset, d);
        const closed = isDateClosed(ymd, city);
        return `<div class="grid-head${closed ? " is-closed" : ""}">星期${DAY[d]}<small>${ymd.slice(5)}</small>${
          closed
            ? `<button type="button" class="day-btn" data-act="open-day" data-id="${esc(ymd)}">恢復這天</button>${closedTag(ymd, city)}`
            : `<button type="button" class="day-btn danger" data-act="close-day" data-id="${esc(ymd)}">取消這天</button>`
        }</div>`;
      })
      .join("");
  const body = HOURS.map((hour, i) => {
    const cells = [1, 2, 3, 4, 5, 6, 7]
      .map((day) => {
        const ymd = dateForDay(weekOffset, day);
        const closed = isDateClosed(ymd, city);
        const started = (r.isoWeekdays[day] || []).find((t) => parseRange(t).start === hour);
        if (started) {
          const span = slotSpan(started);
          const start = parseRange(started).start;
          const dir =
            board.directors.find((d) => d.id === board.assignments[slotKey(r.officeId, r.pool, day, started)]) ||
            group(r)[0];
          const seated = slotBookings(ymd, start);
          const names = seated.map((b) => candidates.find((c) => c.id === b.candidate_id)?.name || "面試者").join("、");
          const place = slotPlace(day, started);
          return `<div class="grid-fill${closed ? " is-closed" : ""}" data-drop-cell="${day}|${hour}" data-slot-time="${esc(started)}" data-act="open-slot" data-id="${day}|${esc(started)}" style="grid-column:${day + 1};grid-row:${i + 2} / span ${span};background:${color(dir?.id || "x")}"><button type="button" class="grid-x" data-act="remove-slot" data-id="${day}|${esc(started)}" aria-label="移除時段">×</button><b>${esc(dir?.name || "尚未指定")}</b><small>${esc([dir?.unit, rangeLabel(started), place?.label].filter(Boolean).join(" · "))}</small><span class="count">${seated.length}/${r.capacity}${names ? " · " + esc(names) : ""}${closed ? " · 停面" : ""}</span><button type="button" class="grid-edit" data-act="edit-slot" data-id="${day}|${esc(started)}">改時段</button><button type="button" class="grid-len" data-act="slot-len" data-id="${day}|${esc(started)}">${span <= 1 ? "改2小時" : "改1小時"}</button></div>`;
        }
        const covered = (r.isoWeekdays[day] || []).some((t) => {
          const p = parseRange(t);
          return p.start < hour && hour < p.end;
        });
        if (covered) return "";
        return `<button type="button" class="grid-cell${closed ? " is-closed" : ""}" data-act="place-slot" data-drop-cell="${day}|${hour}" data-id="${day}|${hour}" style="grid-column:${day + 1};grid-row:${i + 2}" aria-label="星期${DAY[day]} ${hour}"></button>`;
      })
      .join("");
    return `<div class="grid-hour" style="grid-column:1;grid-row:${i + 2}">${esc(hour)}</div>${cells}`;
  }).join("");
  const tray = group(r).length
    ? group(r)
        .map(
          (d) =>
            `<button type="button" class="drag-chip${selectedDir === d.id ? " selected" : ""}" data-act="pick-dir" data-id="${esc(d.id)}" data-drag-dir="${esc(d.id)}" style="background:${color(d.id)}">${esc(d.unit || d.title)} ${esc(d.name)}</button>`,
        )
        .join("")
    : `<p class="hint-card">${esc(OFFICES[r.officeId] || "")}還沒有處長姓名，請先在下面「新增處長或主管」。不要先填猜測的姓名。</p>`;
  const hours = board.slotHours === 1 ? 1 : 2;
  return `<div class="director-tray"><div class="tray-row">${tray}</div><div class="len-switch"><span>拉進去的新時段</span><button type="button" data-act="slot-hours" data-id="1" class="${hours === 1 ? "active" : ""}">1小時</button><button type="button" data-act="slot-hours" data-id="2" class="${hours === 2 ? "active" : ""}">2小時</button></div><p>點卡片可看當天各處長的預約明細。把處長拉進格子可改排。「改時段」和「改1小時」會立刻存進雲端，也會把已經排在這格的人一起改到新時間。欄位上方「取消這天」可一次停掉當天（颱風假）。</p></div><div class="slot-grid-wrap"><div class="slot-grid">${heads}${body}</div></div>`;
}

function directorForCityDayTime(officeId, day, start) {
  const r = board.rules.find((x) => x.officeId === officeId) || board.rules[board.officeIndex];
  const time = (r.isoWeekdays[day] || r.isoWeekdays[String(day)] || []).find((t) => parseRange(t).start === start) || start;
  return (
    board.directors.find((d) => d.id === board.assignments[slotKey(r.officeId, r.pool, day, time)]) ||
    group(r)[0]
  );
}

function directorForDayTime(day, start) {
  return directorForCityDayTime(currentOfficeId(), day, start);
}


function statPassed(r) {
  const today = taipeiToday();
  return r.date < today || (r.date === today && String(r.start || "") <= taipeiNowHm());
}
function statDirector(r) {
  return directorLabel(r.director_id) || r.director_label || "未指定";
}
function statPlace(r) {
  if (!CITIES.includes(r.city)) return r.city || "未填";
  if (officesForCity(r.city, board).length < 2) return r.city;
  return r.city + "・" + officeForSlot(r.city, board, r.date, r.start, r.director_id).label;
}
function statWhen(r) {
  return `${Number(String(r.date).slice(5, 7))}/${Number(String(r.date).slice(8, 10))}（${DAY[isoWeekday(r.date)]}）${r.start || ""}`;
}
function statFiltered() {
  const rows = (stats?.rows || []).filter(
    (r) => (!statCity || r.city === statCity) && (!statDir || r.director_id === statDir),
  );
  const joined = (stats?.joined || []).filter((c) => !statCity || c.city === statCity);
  return { rows, joined };
}
function countPeople(rows, keyOf) {
  const m = new Map();
  for (const r of rows) {
    const k = keyOf(r);
    if (!m.has(k)) m.set(k, new Set());
    m.get(k).add(r.candidate_id);
  }
  return [...m].map(([k, s]) => [k, s.size]).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}
const statAlias = (p) =>
  p.line_name && p.line_name !== p.name && p.line_name !== "LINE面試者" ? `<small>LINE：${esc(p.line_name)}</small>` : "";
const distinctPeople = (rows) => new Set(rows.map((r) => r.candidate_id)).size;




/* ===================== 2026-11 改版：玉璃版面（版面與新功能，預約邏輯不變） ===================== */
const IC = {
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  ext: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
};
const ico = (k, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k] || ""}</svg>`;
const NAV = [
  ["queue", "轉人工", "inbox"],
  ["dash", "儀表板", "chart"],
  ["sched", "排班表", "cal"],
  ["people", "面試者", "users"],
  ["tpl", "訊息範本", "msg"],
  ["settings", "設定", "gear"],
];
const SOON = "尚未開通";
const ui = { listFilter: "all", listCity: null, search: "", selected: new Set(), preset: "30d", more: false };
let prevStats = null;
let drawer = null;
const cityOf = (c) => c?.interview_city || c?.apply_city || "";
const ruleForCity = (city) => board.rules.find((r) => OFFICES[r.officeId] === city && r.pool === "general") || board.rules.find((r) => OFFICES[r.officeId] === city);
const outcomeReady = () => (bookings[0] && "no_show_at" in bookings[0]) || (stats?.rows?.[0] && "no_show_at" in stats.rows[0]);
const fmtMD = (ymd) => `${Number(String(ymd).slice(5, 7))}/${Number(String(ymd).slice(8, 10))}（${DAY[isoWeekday(ymd)]}）`;
const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");
const delta = (now, prev) => {
  if (prev == null) return "";
  const d = now - prev;
  if (!d) return `<span class="dl flat">— 持平</span>`;
  return `<span class="dl ${d > 0 ? "up" : "down"}">${d > 0 ? "▲" : "▼"} ${Math.abs(d)}</span>`;
};
function waitedLabel(t) {
  const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000));
  if (m < 60) return { text: `已等 ${m} 分`, late: false };
  const h = Math.floor(m / 60);
  if (h < 24) return { text: `已等 ${h} 小時${m % 60 ? " " + (m % 60) + " 分" : ""}`, late: h >= 2 };
  return { text: `已等 ${Math.floor(h / 24)} 天`, late: true };
}
function slotBookingsCity(city, date, start) {
  return bookings.filter((b) => b.interview_date === date && b.start_time === start && cityOf(candidates.find((x) => x.id === b.candidate_id)) === city);
}
function soonModal(title, body, preview) {
  modal(`<div class="dlg-head"><h2>${esc(title)}</h2><span class="pill warn">${SOON}</span></div><p>${body}</p>${preview ? `<pre class="line-copy">${esc(preview)}</pre>` : ""}<p class="hint-card">這個功能需要 LINE 推播程式更新，目前測試中，不會發出任何訊息。</p>`);
}

/* ---------- ① 轉人工待處理 ---------- */
function renderHumanQueue() {
  const list = candidates
    .filter((c) => c.human_requested_at)
    .sort((a, b) => String(a.human_requested_at).localeCompare(String(b.human_requested_at)));
  const when = (t) => new Date(t).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  if (!list.length)
    return `<section id="queue" class="card q-card q-empty"><span class="q-num ok">0</span><div><h2>轉人工待處理</h2><small>目前沒有待處理的面試者。</small></div></section>`;
  const late = list.filter((c) => waitedLabel(c.human_requested_at).late).length;
  const rows = list
    .map((c) => {
      const paused = c.line_mode === "human";
      const w = waitedLabel(c.human_requested_at);
      const kind = c.human_kind === "contact" ? "按了聯絡同仁／人工服務" : "問了機器人答不了的問題";
      const msg = c.human_message && !["聯絡同仁", "轉人工", "人工服務"].includes(c.human_message) ? `<small class="quote">「${esc(c.human_message)}」</small>` : "";
      return `<tr class="${w.late ? "late" : ""}"><td><b>${esc(when(c.human_requested_at))}</b><span class="pill ${w.late ? "bad" : "warn"}">${esc(w.text)}</span></td><td><b class="nm">${esc(c.name || "未填")}</b>${statAlias(c)}<small>${esc(c.phone || "未填電話")}</small></td><td><span class="pill">${esc(cityOf(c) || "—")}</span></td><td>${esc(kind)}${msg}</td><td>${paused ? '<span class="pill bad">機器人已暫停</span>' : '<span class="pill ok">機器人照常回覆</span>'}</td><td class="acts">${c.line_user_id ? `<button class="btn" data-act="open-chat" data-id="${esc(c.line_user_id)}">開聊天室</button>` : ""}<a class="btn ghost" href="https://chat.line.biz/" target="_blank" rel="noopener">LINE 後台</a>${c.line_user_id && !paused ? `<button class="btn" data-act="chat-takeover" data-id="${esc(c.line_user_id)}">接手</button>` : ""}${paused && c.line_user_id ? `<button class="btn" data-act="chat-release" data-id="${esc(c.line_user_id)}">交回</button>` : ""}<button class="btn pri" data-act="resolve-human" data-id="${esc(c.id)}">已處理</button></td></tr>`;
    })
    .join("");
  return `<section id="queue" class="card q-card"><div class="q-head"><span class="q-num">${list.length}</span><div><h2>轉人工待處理</h2><small>${list.length} 位面試者等同仁回覆${late ? ` · <b class="t-bad">${late} 位已超過 2 小時</b>` : ""}</small></div><div class="q-tools"><button class="btn ghost" data-act="reping-info">超過 2 小時再推播提醒 <span class="pill ok">可用</span></button><a class="btn ghost" href="#settings">設定通知誰</a></div></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>時間</th><th>面試者</th><th>縣市</th><th>原因</th><th>機器人</th><th></th></tr></thead><tbody>${rows}</tbody></table></div><p class="foot-note">按「開聊天室」可在後台看對話並回覆。接手後 AI 停止自動回覆；交回或已處理後恢復。超過 2 小時會標紅。</p></section>`;
}

/* ---------- ② 各縣市面試儀表板 ---------- */
function presetRange(p) {
  const t = taipeiToday();
  if (p === "today") return [t, t];
  if (p === "week") {
    const m = mondayOf(t);
    return [m, addDays(m, 6)];
  }
  if (p === "month") {
    const first = t.slice(0, 8) + "01";
    const next = addDays(first, 32).slice(0, 8) + "01";
    return [first, addDays(next, -1)];
  }
  return [addDays(t, -29), t];
}
function renderStats() {
  const rowsAll = (stats?.rows || []).filter((r) => !statDir || r.director_id === statDir);
  const joinedAll = stats?.joined || [];
  const rows = rowsAll.filter((r) => !statCity || r.city === statCity);
  const joined = joinedAll.filter((c) => !statCity || c.city === statCity);
  const passed = rows.filter(statPassed);
  const upcoming = rows.filter((r) => !statPassed(r));
  const notBooked = joined.filter((c) => !c.has_booking);
  const pRows = (prevStats?.rows || []).filter((r) => (!statDir || r.director_id === statDir) && (!statCity || r.city === statCity));
  const pJoined = (prevStats?.joined || []).filter((c) => !statCity || c.city === statCity);
  const ready = outcomeReady();
  const noShow = ready ? distinctPeople(passed.filter((r) => r.no_show_at)) : null;
  const kpi = (label, val, note, cls = "") => `<div class="kpi ${cls}"><span>${label}</span><b>${val}</b><small>${note}</small></div>`;
  const kpis = [
    kpi("新加入面試者", joined.length, prevStats ? `上一期 ${pJoined.length} ${delta(joined.length, pJoined.length)}` : "這段期間加入"),
    kpi("預約面試人數", distinctPeople(rows), prevStats ? `共 ${rows.length} 場 ${delta(distinctPeople(rows), distinctPeople(pRows))}` : `共 ${rows.length} 場`),
    kpi("已過面試時間", distinctPeople(passed), ready ? `其中未到 ${noShow} 人` : "面試時間已過"),
    kpi("待面試", distinctPeople(upcoming), "還沒到面試時間"),
    kpi("加入後還沒預約", notBooked.length, "還沒選面試時間", "warn"),
  ].join("");
  const cityData = CITIES.map((city) => {
    const r = rowsAll.filter((x) => x.city === city);
    const j = joinedAll.filter((x) => x.city === city);
    const pr = (prevStats?.rows || []).filter((x) => x.city === city && (!statDir || x.director_id === statDir));
    return { city, joined: j.length, booked: distinctPeople(r), passed: distinctPeople(r.filter(statPassed)), pending: j.filter((x) => !x.has_booking).length, prev: prevStats ? distinctPeople(pr) : null };
  });
  const cards = cityData
    .map(
      (c) => `<button type="button" class="city-card${statCity === c.city ? " on" : ""}" data-act="stat-city-pick" data-id="${esc(c.city)}"><div class="cc-top"><b>${esc(c.city)}</b>${delta(c.booked, c.prev)}</div><div class="cc-big">${c.booked}<small>人已預約</small></div><div class="cc-line"><span>新加入</span><b>${c.joined}</b></div><div class="cc-line"><span>已過面試時間</span><b>${c.passed}</b></div><div class="cc-line"><span>預約轉換率</span><b>${pct(c.booked, c.joined)}</b></div><div class="cc-line warn"><span>加入未預約</span><b>${c.pending} 人</b></div></button>`,
    )
    .join("");
  const max = Math.max(1, ...cityData.map((c) => Math.max(c.joined, c.booked)));
  const funnel = cityData
    .map(
      (c) => `<div class="fn-row"><b>${esc(c.city)}</b><div class="fn-bars"><i class="b1" style="width:${(c.joined / max) * 100}%"></i><i class="b2" style="width:${(c.booked / max) * 100}%"></i><i class="b3" style="width:${(c.passed / max) * 100}%"></i></div><span>${c.joined} → ${c.booked} → ${c.passed}</span></div>`,
    )
    .join("");
  const perDay = new Map();
  for (const r of rows) {
    if (!perDay.has(r.date)) perDay.set(r.date, new Set());
    perDay.get(r.date).add(r.candidate_id);
  }
  const days = [];
  for (let d = statsFrom; d <= statsTo && days.length < 400; d = addDays(d, 1)) days.push(d);
  const dmax = Math.max(1, ...days.map((d) => perDay.get(d)?.size || 0));
  const today = taipeiToday();
  const bars = days
    .map((d) => {
      const n = perDay.get(d)?.size || 0;
      return `<div class="tb${d === today ? " today" : ""}" title="${esc(d)}（${DAY[isoWeekday(d)]}）${n} 人"><em>${n || ""}</em><i style="height:${Math.max(2, Math.round((n / dmax) * 100))}%"></i><small>${days.length <= 31 || d.endsWith("01") || d.endsWith("15") ? Number(d.slice(8)) : ""}</small></div>`;
    })
    .join("");
  const dirRows = new Map();
  for (const r of rows) {
    const k = r.director_id || "";
    if (!dirRows.has(k)) dirRows.set(k, []);
    dirRows.get(k).push(r);
  }
  const dirTable = [...dirRows]
    .map(([id, list]) => ({ name: statDirector(list[0]), total: distinctPeople(list), passed: distinctPeople(list.filter(statPassed)), upcoming: distinctPeople(list.filter((r) => !statPassed(r))) }))
    .sort((a, b) => b.total - a.total)
    .map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${x.total}</td><td>${x.passed}</td><td>${x.upcoming}</td></tr>`)
    .join("");
  const detail = rows
    .map((r) => {
      const done = statPassed(r);
      const st = r.no_show_at ? '<span class="pill bad">未到</span>' : done ? '<span class="pill">已過面試時間</span>' : '<span class="pill ok">待面試</span>';
      return `<tr><td>${esc(statWhen(r))}${r.date === today ? ' <span class="pill acc">今天</span>' : ""}</td><td><b>${esc(r.name || "未填")}</b>${statAlias(r)}</td><td>${esc(r.phone || "—")}</td><td>${esc(r.job || "—")}</td><td>${esc(statPlace(r))}</td><td>${esc(statDirector(r))}</td><td>${st}${r.result ? ` <span class="pill acc">${esc(r.result)}</span>` : ""}</td></tr>`;
    })
    .join("");
  const waiting = notBooked
    .map((c) => `<tr><td>${esc(String(c.joined_on).slice(5).replace("-", "/"))}</td><td><b>${esc(c.name || "未填")}</b>${statAlias(c)}</td><td>${esc(c.phone || "—")}</td><td>${esc(c.job || "—")}</td><td>${esc(c.city)}</td></tr>`)
    .join("");
  const dirOpts = [`<option value="">全部處長</option>`, ...board.directors.filter((d) => !statCity || OFFICES[d.officeId] === statCity).map((d) => `<option value="${esc(d.id)}"${d.id === statDir ? " selected" : ""}>${esc(OFFICES[d.officeId] + " " + [d.unit, d.name].filter(Boolean).join(" "))}</option>`)].join("");
  const presets = [["today", "今天"], ["week", "本週"], ["month", "本月"], ["30d", "近 30 天"], ["custom", "自訂"]];
  const seg = `<div class="seg">${presets.map(([k, t]) => `<button type="button" class="${ui.preset === k ? "on" : ""}" data-act="stat-preset" data-id="${k}">${t}</button>`).join("")}</div>`;
  const custom = ui.preset === "custom" ? `<label class="mini">從<input class="input" id="stat-from" type="date" value="${esc(statsFrom)}"></label><label class="mini">到<input class="input" id="stat-to" type="date" value="${esc(statsTo)}"></label>` : "";
  const scope = [statCity, statDir ? directorLabel(statDir) : ""].filter(Boolean).join("・") || "全部縣市";
  return `<section id="dash" class="sec"><div class="sec-head"><div><h1>各縣市面試儀表板</h1><p>${esc(statsFrom.replaceAll("-", "/"))} – ${esc(statsTo.replaceAll("-", "/"))} · ${esc(scope)}${statCity ? ` · <a href="#" data-act="stat-city-pick" data-id="${esc(statCity)}">看全部縣市</a>` : " · 點縣市卡片只看該縣市"}</p></div><div class="tools">${seg}${custom}<select class="input" id="stat-dir">${dirOpts}</select><button class="btn pri" data-act="stat-export"${rows.length || joined.length ? "" : " disabled"}>${ico("dl", 16)} 匯出 Excel 報表</button></div></div>
<div class="kpis">${kpis}</div>
<div class="city-grid">${cards}</div>
<div class="dash-2"><div class="card pad"><div class="card-h"><h2>各縣市：加入 → 預約 → 已過面試時間</h2><span class="legend"><i class="b1"></i>新加入<i class="b2"></i>已預約<i class="b3"></i>已過面試時間</span></div>${funnel}</div><div class="card pad"><div class="card-h"><h2>每日預約人數</h2><small class="muted">橘色 = 今天</small></div><div class="trend">${bars}</div></div></div>
<details class="card pad fold" data-k="dash-fold"><summary><b>明細</b><small>各處長場次 ${dirRows.size} 位 · 預約明細 ${rows.length} 場 · 加入未預約 ${notBooked.length} 人</small></summary>
<div class="fold-grid"><div><h3>各處長</h3>${dirTable ? `<table class="tbl"><thead><tr><th>處長</th><th>預約人數</th><th>已過時間</th><th>待面試</th></tr></thead><tbody>${dirTable}</tbody></table>` : '<p class="muted">沒有資料</p>'}</div><div><h3>加入後還沒預約</h3>${waiting ? `<div class="tbl-wrap short"><table class="tbl"><thead><tr><th>加入</th><th>面試者</th><th>電話</th><th>職缺</th><th>縣市</th></tr></thead><tbody>${waiting}</tbody></table></div>` : '<p class="muted">都已預約</p>'}</div></div>
<h3>預約明細</h3>${detail ? `<div class="tbl-wrap short"><table class="tbl"><thead><tr><th>面試時間</th><th>面試者</th><th>電話</th><th>職缺</th><th>地點</th><th>處長</th><th>狀態</th></tr></thead><tbody>${detail}</tbody></table></div>` : '<p class="muted">這段期間沒有預約。</p>'}</details></section>`;
}

let xlsxLib = null;
async function loadXlsx() {
  if (!xlsxLib) xlsxLib = await import("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm");
  return xlsxLib;
}
function exportCsvFallback(name, head, lines) {
  const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const blob = new Blob(["\ufeff" + [head, ...lines].map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function exportStats() {
  const rowsAll = (stats?.rows || []).filter((r) => !statDir || r.director_id === statDir);
  const rows = rowsAll.filter((r) => !statCity || r.city === statCity);
  const joinedAll = stats?.joined || [];
  const joined = joinedAll.filter((c) => !statCity || c.city === statCity);
  const summaryHead = ["縣市", "新加入", "預約人數", "預約場次", "已過面試時間", "待面試", "加入未預約", "預約轉換率"];
  const summary = CITIES.map((city) => {
    const r = rowsAll.filter((x) => x.city === city);
    const j = joinedAll.filter((x) => x.city === city);
    return [city, j.length, distinctPeople(r), r.length, distinctPeople(r.filter(statPassed)), distinctPeople(r.filter((x) => !statPassed(x))), j.filter((x) => !x.has_booking).length, pct(distinctPeople(r), j.length)];
  });
  const tot = summary.reduce((a, r) => a.map((v, i) => (i && i < 7 ? v + r[i] : v)), ["合計", 0, 0, 0, 0, 0, 0, ""]);
  tot[7] = pct(tot[2], tot[1]);
  summary.push(tot);
  const detailHead = ["面試日期", "時間", "姓名", "LINE名稱", "電話", "職缺", "縣市", "地點", "處長", "狀態", "未到", "面試結果", "預約方式", "預約建立時間"];
  const detail = rows.map((r) => [r.date, startLabel(r.start), r.name, r.line_name, r.phone, r.job, r.city, statPlace(r), statDirector(r), statPassed(r) ? "已過面試時間" : "待面試", r.no_show_at ? "未到" : "", r.result || "", r.booked_via === "line" ? "LINE自動預約" : "同仁新增", r.booked_at ? new Date(r.booked_at).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" }) : ""]);
  const waitHead = ["加入日期", "姓名", "LINE名稱", "電話", "職缺", "縣市"];
  const wait = joined.filter((c) => !c.has_booking).map((c) => [c.joined_on, c.name, c.line_name, c.phone, c.job, c.city]);
  const dirMap = new Map();
  for (const r of rows) {
    const k = statDirector(r);
    if (!dirMap.has(k)) dirMap.set(k, []);
    dirMap.get(k).push(r);
  }
  const dirHead = ["處長", "預約人數", "場次", "已過面試時間", "待面試"];
  const dirs = [...dirMap].map(([k, l]) => [k, distinctPeople(l), l.length, distinctPeople(l.filter(statPassed)), distinctPeople(l.filter((x) => !statPassed(x)))]);
  const name = `面試報表_${statsFrom}_${statsTo}${statCity ? "_" + statCity : ""}`;
  try {
    const X = await loadXlsx();
    const wb = X.utils.book_new();
    const add = (title, head, data, widths) => {
      const ws = X.utils.aoa_to_sheet([head, ...data]);
      ws["!cols"] = widths.map((w) => ({ wch: w }));
      X.utils.book_append_sheet(wb, ws, title);
    };
    add("各縣市總覽", summaryHead, summary, [8, 8, 10, 10, 13, 8, 11, 11]);
    add("預約明細", detailHead, detail, [12, 13, 10, 14, 13, 10, 6, 14, 14, 12, 6, 9, 12, 20]);
    add("加入未預約", waitHead, wait, [12, 10, 14, 13, 10, 6]);
    add("各處長", dirHead, dirs, [16, 10, 8, 13, 8]);
    X.writeFile(wb, name + ".xlsx");
    toast("已匯出 Excel 報表。");
  } catch (e) {
    exportCsvFallback(name, detailHead, detail);
    toast("Excel 元件載入失敗，先匯出 CSV（預約明細）。");
  }
}

/* ---------- ③ 排班表 ---------- */
function renderSchedule(r) {
  const officeTabs = board.rules.map((rule, i) => `<button type="button" class="${i === board.officeIndex ? "on" : ""}" data-act="office" data-id="${i}">${esc(OFFICES[rule.officeId] || rule.officeId)}</button>`).join("");
  const today = taipeiToday();
  const city = OFFICES[r.officeId] || currentCity();
  const cols = [1, 2, 3, 4, 5, 6, 7]
    .map((day) => {
      const ymd = dateForDay(weekOffset, day);
      const closed = isDateClosed(ymd, city);
      const closedAll = isDateClosedGlobal(ymd);
      const slots = daySlots(r, day);
      const cards = slots
        .map((slot) => {
          const time = slot.time;
          const dir = board.directors.find((d) => d.id === slot.directorId) || group(r)[0];
          const n = slotBookings(ymd, slot.start, slot.directorId).length;
          const full = n >= r.capacity;
          const place = placeByBranch(r.officeId, slot.branchId) || slotPlace(day, time, slot.branchId);
          const ref = esc(slotRef(day, time, slot.branchId));
          return `<div class="slot${full ? " full" : ""}${closed ? " off" : ""}" style="--c:${color(dir?.id || "x")}" data-act="open-slot" data-id="${ref}" role="button" tabindex="0"><div class="s-top"><b>${esc(dir?.name || "尚未指定")}</b><span class="s-n">${n}/${r.capacity}${full ? " 滿" : ""}</span></div><small>${esc([dir?.unit, rangeLabel(time)].filter(Boolean).join(" · "))}</small>${place?.label ? `<small>${esc(place.label)}</small>` : ""}<button type="button" class="s-edit" data-act="edit-slot" data-id="${ref}" title="改時間／處長／地點">${ico("pen", 13)}</button></div>`;
        })
        .join("");
      return `<div class="day${ymd === today ? " today" : ""}${closed ? " closed" : ""}"><div class="d-head"><b>星期${DAY[day]}</b><small>${esc(ymd.slice(5).replace("-", "/"))}</small>${closed ? `${closedTag(ymd, city)}<button type="button" class="d-link" data-act="open-day" data-id="${esc(ymd)}">已停面 · 恢復</button>` : `<button type="button" class="d-link" data-act="close-day" data-id="${esc(ymd)}">停面這天</button>`}</div>${cards}${closed ? `<div class="d-off">${closedAll ? "全部縣市停面，這天不開放面試" : `${esc(city)}這天停面，其他縣市照常`}</div>` : `<button type="button" class="add-slot" data-act="add-slot" data-id="${day}">${ico("plus", 14)} 加時段</button>`}</div>`;
    })
    .join("");
  const dirs = group(r)
    .map((d) => `<div class="dir${selectedDir === d.id ? " on" : ""}" style="--c:${color(d.id)}"><button type="button" class="dir-main" data-act="pick-dir" data-id="${esc(d.id)}"><i></i><span><b>${esc(d.name)}</b><small>${esc([d.unit || d.title, directorBranch(d)?.label].filter(Boolean).join(" · "))}</small><small class="${d.notifyLine ? "t-ok" : "t-warn"}">${d.notifyLine ? "LINE 已綁定" : "尚未綁 LINE"}</small></span></button><div class="dir-acts"><button type="button" class="icon-btn" data-act="edit-dir" data-id="${esc(d.id)}" title="改姓名、地點、綁定 LINE">${ico("pen", 14)}</button><a class="icon-btn" href="?dir=${encodeURIComponent(d.id)}" target="_blank" rel="opener" title="處長個人頁">${ico("ext", 14)}</a></div></div>`)
    .join("");
  const weekLabel = `${fmtMD(dateForDay(weekOffset, 1))} – ${fmtMD(dateForDay(weekOffset, 7))}`;
  return `<section id="sched" class="sec"><div class="sec-head"><div><h1>排班表</h1><p>點時段看名單，鉛筆改時間或處長。改完自動存。</p></div><div class="tools"><div class="seg">${officeTabs}</div></div></div>
<div class="card pad dir-bar"><div class="card-h"><h2>${esc(OFFICES[r.officeId] || "")}處長 <small class="muted">${group(r).length} 位</small></h2><button class="btn" data-act="add-dir">${ico("plus", 14)} 新增處長</button></div><div class="dir-row">${dirs || '<p class="hint-card">還沒有處長，請先新增。</p>'}</div><p class="muted sm">同一時段可以在不同地點各設一場。先點一位處長，再按「加時段」。</p></div>
<div class="card pad"><div class="wk-bar"><div class="wk"><button class="btn" data-act="week" data-id="${weekOffset - 1}">‹ 上一週</button><b>${esc(weekLabel)}</b><button class="btn" data-act="week" data-id="${weekOffset + 1}">下一週 ›</button>${weekOffset ? `<button class="btn ghost" data-act="week" data-id="0">回到本週</button>` : ""}</div><label class="mini">每場上限<input class="input num" id="cap" type="number" min="1" max="99" value="${r.capacity}"> 人</label></div>
<div class="days">${cols}</div>
<div class="legend sm"><span><i style="background:var(--acc)"></i>可預約</span><span><i style="background:var(--warn)"></i>已額滿</span><span><i style="background:var(--bad)"></i>停面</span><span class="muted">卡片左邊色條 = 處長；右上 = 已約／上限。每週時段固定重複，個別日期用「停面這天」（只停${esc(city)}）。</span></div></div>
${renderClosedDates(city)}</section>`;
}

/** 排班表下方「暫停面試日期」管理區：選日期＋範圍（全部縣市或單一縣市）。 */
function renderClosedDates(city = currentCity()) {
  const today = taipeiToday();
  const scopes = [["all", "全部縣市（颱風假／國定假）"], ...CITIES.map((c) => [c, c])];
  const options = scopes
    .map(([val, label]) => `<option value="${esc(val)}"${val === city ? " selected" : ""}>${esc(label)}</option>`)
    .join("");
  const rows = closedDateRows(board)
    .map(
      (row) =>
        `<li class="closed-row${row.date < today ? " past" : ""}"><b>${esc(fmtMD(row.date))}</b><small class="muted">${esc(row.date)}</small><span class="pill ${row.scope === "all" ? "bad" : "warn"}">${esc(row.label)}</span>${row.date < today ? '<small class="muted">已過</small>' : ""}<button type="button" class="btn ghost sm" data-act="remove-closed-date" data-id="${esc(row.date + "|" + row.scope)}">移除</button></li>`,
    )
    .join("");
  return `<div class="card pad closed-card"><div class="card-h"><h2>暫停面試日期</h2></div>
<div class="closed-form"><label class="mini">日期<input class="input" type="date" id="closed-date-input" min="${esc(today)}"></label><label class="mini">範圍<select class="input" id="closed-date-scope">${options}</select></label><button type="button" class="btn pri" data-act="add-closed-date">新增暫停</button></div>
<p class="muted sm">「全部縣市」＝全部面試區域這天都不能約（颱風假、國定假）；選單一縣市只停那個縣市，其他縣市照常可預約。</p>
${rows ? `<ul class="closed-list">${rows}</ul>` : '<p class="muted sm">目前沒有暫停面試的日期。</p>'}</div>`;
}

/* ---------- ④ 面試者清單 ---------- */
function candStatus(c) {
  const b = activeBooking(c.id);
  const past = bookings.filter((x) => x.candidate_id === c.id).sort((a, z) => String(z.interview_date).localeCompare(String(a.interview_date)))[0];
  const bk = b || past;
  if (bk?.no_show_at) return { key: "noshow", label: "未到", cls: "bad", b: bk };
  if (b) {
    const passed = statPassed({ date: b.interview_date, start: b.start_time });
    return passed ? { key: "done", label: "已過面試時間", cls: "", b } : { key: "booked", label: "已預約", cls: "ok", b };
  }
  if (past) return { key: "done", label: "已過面試時間", cls: "", b: past };
  return { key: "none", label: "未預約", cls: "warn", b: null };
}
function peopleScope() {
  const city = ui.listCity ?? currentCity();
  return candidates.filter((c) => !city || c.apply_city === city || c.interview_city === city);
}
function peopleRows() {
  const q = ui.search.trim().toLowerCase();
  const ready = outcomeReady();
  return peopleScope()
    .map((c) => ({ c, s: candStatus(c) }))
    .filter(({ c, s }) => {
      if (ui.listFilter === "human" && !(c.human_requested_at || c.line_mode === "human")) return false;
      if (!["all", "human"].includes(ui.listFilter) && s.key !== ui.listFilter) return false;
      if (q && ![c.name, c.phone, c.line_name, c.job].some((v) => String(v || "").toLowerCase().includes(q))) return false;
      return true;
    })
    .map(({ c, s }) => {
      const b = s.b;
      const when = b ? `${fmtMD(b.interview_date)}${startLabel(b.start_time)}` : "尚未預約";
      const meta = b ? [b.director_label, b.booked_via === "line" ? "LINE自動預約" : "同仁安排"].filter(Boolean).join(" · ") : c.created_at ? `加入 ${Math.max(0, Math.round((Date.now() - new Date(c.created_at).getTime()) / 86400000))} 天` : "";
      const human = c.human_requested_at || c.line_mode === "human" ? `<small class="t-warn">轉人工待處理${c.line_mode === "human" ? "（機器人已暫停）" : ""}</small>` : "";
      const can = s.key === "none" || s.key === "noshow";
      const acts = [
        can ? `<button class="btn pri" data-act="pick-slot" data-id="${esc(c.id)}">安排時段</button>` : "",
        s.key === "booked" ? `<button class="btn danger" data-act="cancel-booking" data-id="${esc(b.id)}">取消預約</button>` : "",
        `<button class="btn" data-act="edit-candidate" data-id="${esc(c.id)}">改資料</button>`,
        `<details class="more"><summary class="btn">⋯</summary><div class="menu">${c.line_mode === "human" && c.line_user_id ? `<button data-act="resume-auto" data-id="${esc(c.line_user_id)}">恢復機器人自動回覆</button>` : ""}${b && s.key !== "booked" ? `<button data-act="outcome-noshow" data-id="${esc(b.id)}" ${ready ? "" : "disabled"}>${b.no_show_at ? "取消未到標記" : "標記未到"}${ready ? "" : "（待資料庫開通）"}</button><button data-act="outcome-result" data-id="${esc(b.id)}" ${ready ? "" : "disabled"}>面試結果${b.result ? "：" + esc(b.result) : ""}${ready ? "" : "（待資料庫開通）"}</button>` : ""}<button class="t-bad" data-act="delete-candidate" data-id="${esc(c.id)}">刪除面試者</button></div></details>`,
      ].join("");
      return `<tr class="${ui.selected.has(c.id) ? "sel" : ""}"><td><input type="checkbox" class="pick" data-pick="${esc(c.id)}" ${ui.selected.has(c.id) ? "checked" : ""} ${can ? "" : "disabled"} aria-label="勾選 ${esc(c.name)}"></td><td><b class="nm">${esc(c.name || "未填")}</b><small>${esc(c.phone || "未填電話")}${c.line_name ? " · LINE：" + esc(c.line_name) : ""}</small>${human}</td><td>${esc(c.job || "—")}<small>${esc(c.source || "")}</small></td><td><span class="pill">${esc(cityOf(c) || "—")}</span></td><td><span class="pill ${s.cls}">${s.label}</span>${b?.result ? ` <span class="pill acc">${esc(b.result)}</span>` : ""}</td><td><b>${esc(when)}</b><small>${esc(meta)}</small></td><td class="acts">${acts}</td></tr>`;
    });
}
const PEOPLE_PAGE = 20;
function renderPeopleBody() {
  const all = peopleRows();
  const shown = ui.more ? all : all.slice(0, PEOPLE_PAGE);
  const rest = all.length - PEOPLE_PAGE;
  const toggle = rest > 0 ? `<div class="list-more"><button type="button" class="btn ghost" data-act="list-more">${ui.more ? "收起" : `顯示更多（剩 ${rest} 筆）`}</button></div>` : "";
  return all.length ? `<table class="tbl people"><thead><tr><th></th><th>面試者</th><th>職缺／來源</th><th>縣市</th><th>狀態</th><th>面試時間</th><th></th></tr></thead><tbody>${shown.join("")}</tbody></table>${toggle}` : `<p class="empty">沒有符合的面試者。求職者在 LINE 選縣市後會出現在這裡，也可以按「新增面試者」手動填。</p>`;
}
function renderPeople() {
  const scope = peopleScope().map((c) => ({ c, s: candStatus(c) }));
  const n = (k) => scope.filter((x) => x.s.key === k).length;
  const humanN = scope.filter((x) => x.c.human_requested_at || x.c.line_mode === "human").length;
  const ready = outcomeReady();
  const chips = [["all", `全部 ${scope.length}`], ["none", `未預約 ${n("none")}`], ["booked", `已預約 ${n("booked")}`], ["done", `已過面試時間 ${n("done")}`], ...(ready ? [["noshow", `未到 ${n("noshow")}`]] : []), ["human", `轉人工 ${humanN}`]]
    .map(([k, t]) => `<button type="button" class="chip${ui.listFilter === k ? " on" : ""}" data-act="list-filter" data-id="${k}">${t}</button>`)
    .join("");
  const city = ui.listCity ?? currentCity();
  const cityOpts = ["", ...CITIES].map((c) => `<option value="${esc(c)}" ${c === city ? "selected" : ""}>${c || "全部縣市"}</option>`).join("");
  const sel = ui.selected.size;
  return `<section id="people" class="sec"><div class="sec-head"><div><h1>面試者</h1><p>未預約的直接按「安排時段」，也可以勾選多人一次排。⋯ 裡有標記未到、面試結果和刪除。</p></div><div class="tools"><select class="input" id="list-city">${cityOpts}</select><button class="btn pri" data-act="add-candidate">${ico("plus", 16)} 新增面試者</button></div></div>
<div class="list-bar"><div class="chips">${chips}</div><input class="input search" id="list-search" type="search" placeholder="搜尋姓名、電話、LINE 名稱" value="${esc(ui.search)}"></div>
<div class="bulk${sel ? " on" : ""}"><b>已勾選 ${sel} 人</b><button class="btn pri" data-act="batch-pick">批次排時段</button><button class="btn ghost" data-act="clear-pick">清除勾選</button></div>
<div class="card"><div class="tbl-wrap" id="people-body">${renderPeopleBody()}</div></div></section>`;
}

/* ---------- ⑤ 人工排預約（抽屜） ---------- */
function drawerOptions(city) {
  const out = [];
  const r = ruleForCity(city);
  if (!r) return out;
  const today = taipeiToday();
  for (let w = 0; w <= 2; w++)
    for (let day = 1; day <= 7; day++)
      for (const slot of daySlots(r, day)) {
        const time = slot.time;
        const date = dateForDay(w, day);
        if (date < today) continue;
        const start = slot.start;
        if (date === today && start <= taipeiNowHm()) continue;
        if (isDateClosed(date, city)) continue;
        const dir = board.directors.find((d) => d.id === slot.directorId) || group(r)[0];
        const n = slotBookingsCity(city, date, start).filter((b) => !dir?.id || !b.director_id || b.director_id === dir.id).length;
        const clash = dir
          ? board.rules.some((o) => o !== r && daySlots(o, day).some((s) => s.start === start && s.directorId === dir.id))
          : false;
        const place = placeByBranch(r.officeId, slot.branchId) || officeForSlot(city, board, date, start, dir?.id);
        out.push({ r, date, day, time, start, n, left: r.capacity - n, dir, clash, place, branchId: slot.branchId || "" });
      }
  return out.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}
function pickSlot(ids) {
  const list = (Array.isArray(ids) ? ids : [ids]).map((id) => candidates.find((c) => c.id === id)).filter(Boolean);
  if (!list.length) return;
  const city = CITIES.includes(cityOf(list[0])) ? cityOf(list[0]) : currentCity();
  drawer = { ids: list.map((c) => c.id), city: city === "南投" ? "台中" : city, pick: null, all: false, notify: true };
  renderDrawer();
}
function renderDrawer() {
  if (!drawer) return;
  const people = drawer.ids.map((id) => candidates.find((c) => c.id === id)).filter(Boolean);
  const opts = drawerOptions(drawer.city);
  const open = opts.filter((o) => o.left > 0);
  const shown = drawer.all ? open : open.slice(0, 6);
  const chosen = open.find((o) => `${o.date}|${o.time}|${o.branchId || ""}` === drawer.pick) || null;
  const who = people.length === 1
    ? `<div class="who"><b>${esc(people[0].name)}</b><small>${esc([people[0].phone, people[0].job, cityOf(people[0]) && "想在" + cityOf(people[0]) + "面試"].filter(Boolean).join(" · "))}</small></div>`
    : `<div class="who"><b>批次：${people.length} 位</b><small>${esc(people.map((p) => p.name).join("、"))}</small></div>`;
  const cityTabs = CITIES.filter((c) => c !== "南投").map((c) => `<button type="button" class="${drawer.city === c ? "on" : ""}" data-act="drawer-city" data-id="${c}">${c}</button>`).join("");
  const optHtml = shown
    .map((o, i) => `<button type="button" class="opt${drawer.pick === `${o.date}|${o.time}|${o.branchId || ""}` ? " on" : ""}" data-act="drawer-pick" data-id="${esc(o.date + "|" + o.time + "|" + (o.branchId || ""))}"><span><b>${esc(fmtMD(o.date))} ${esc(rangeLabel(o.time))}</b>${i === 0 ? ' <span class="pill ok">最快</span>' : ""}${o.clash ? ' <span class="pill warn">處長同時段另有場次</span>' : ""}<small>${esc([o.dir?.unit, o.dir?.name].filter(Boolean).join(" ") || "未指定處長")}${o.place?.label ? " · " + esc(o.place.label) : ""}</small></span><em class="${o.left <= 1 ? "t-warn" : ""}">剩 ${o.left} 位</em></button>`)
    .join("");
  const warns = [];
  const booked = people.filter((p) => activeBooking(p.id));
  if (booked.length) warns.push(`${esc(booked.map((p) => p.name).join("、"))} 已經有預約，系統會擋下（同一人只能有一筆）。要改時間請先取消原本那筆。`);
  if (chosen && chosen.left < people.length) warns.push(`這場只剩 ${chosen.left} 位，${people.length} 人只會排進前 ${chosen.left} 位，其餘會停下來告訴你。`);
  if (chosen?.clash) warns.push("這位處長同一時間在別的縣市也有場次，請確認。");
  if (chosen && chosen.left - people.length === 0) warns.push("排完這場就額滿了。");
  const preview = chosen
    ? composeInterviewNotice({ date: chosen.date, start: chosen.start, end: parseRange(chosen.time).end, office: chosen.place || applyOfficeDetails(officeForCity(drawer.city), board), directorLabel: directorLabel(chosen.dir?.id || "") })
    : "";
  modal(`<div class="drawer-in"><div class="dlg-head"><h2>人工排預約</h2><span class="pill">3 步完成</span></div>
<h3><span class="stp">1</span>面試者</h3>${who}
<h3><span class="stp">2</span>選時段 <small class="muted">只列還有名額的，依時間排序</small></h3><div class="seg">${cityTabs}</div>
<div class="opts">${optHtml || '<p class="empty">這個縣市未來 3 週沒有可預約的時段。可以到排班表加時段。</p>'}</div>${open.length > 6 ? `<button type="button" class="btn ghost" data-act="drawer-more">${drawer.all ? "收起" : `看全部 ${open.length} 個時段`}</button>` : ""}
<h3><span class="stp">3</span>確認並通知</h3>${warns.length ? `<div class="warn-box"><b>⚠ 提醒</b><ul>${warns.map((w) => `<li>${w}</li>`).join("")}</ul></div>` : ""}
<label class="chk"><input type="checkbox" id="drawer-notify" ${drawer.notify ? "checked" : ""}> 排好後跳出 LINE 通知確認（原本的流程：要再按「發送通知」才會送）</label>
${preview ? `<pre class="line-copy">${esc(preview)}</pre>` : ""}
<div class="dlg-foot"><button type="button" class="btn" data-act="drawer-close">取消</button><button type="button" class="btn pri" data-act="drawer-confirm" ${chosen ? "" : "disabled"}>${people.length > 1 ? `排入 ${Math.min(people.length, chosen?.left || people.length)} 位` : "確認排入"}</button></div></div>`);
  $("#dialog").classList.add("drawer");
}
async function drawerConfirm() {
  const opts = drawerOptions(drawer.city);
  const o = opts.find((x) => `${x.date}|${x.time}|${x.branchId || ""}` === drawer.pick);
  if (!o) return;
  const range = parseRange(o.time);
  const done = [];
  const failed = [];
  for (const id of drawer.ids) {
    const c = candidates.find((x) => x.id === id);
    try {
      const created = await rpc("xinghong_assign", {
        p_candidate_id: id,
        p_date: o.date,
        p_start: range.start,
        p_end: range.end,
        p_director_id: o.dir?.id || "",
        p_director_label: directorLabel(o.dir?.id || ""),
        p_capacity: o.r.capacity,
      });
      done.push({ id, created });
    } catch (err) {
      failed.push(`${c?.name || "面試者"}：${friendlyError(err)}`);
      if (/SLOT_FULL/.test(rpcError(err))) break;
    }
  }
  const notify = drawer.notify;
  drawer = null;
  ui.selected.clear();
  await loadCloud();
  $("#dialog").close();
  render();
  toast(`已排進 ${done.length} 位。${failed.length ? " 沒排進：" + failed.join("；") : ""}`);
  if (notify && done.length) {
    const rows = done
      .map((d) => bookings.find((b) => b.id === d.created?.id) || bookings.find((b) => b.candidate_id === d.id && b.interview_date === o.date && b.start_time === range.start))
      .filter(Boolean);
    if (rows.length) showNoticeOffer(rows);
  }
}

/* ---------- ⑥ 訊息範本（簡化） ---------- */
function locationsOf(id) {
  const main = applyOfficeDetails(INTERVIEW_OFFICES[id] || officeForCity(OFFICES[id]), board);
  return [{ label: main.label || "", address: main.address || "", arrival: main.arrival || "" }, ...extraOfficesList(id).map((x) => ({ label: x.label || "", address: x.address || "", arrival: x.arrival || "" }))];
}
function renderTemplates() {
  const ids = Object.keys(OFFICES);
  const tpls = ids.map((id) => reminderTemplateFor(board, id));
  const counts = new Map();
  tpls.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
  const common = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || DEFAULT_REMINDER_TEMPLATE;
  const differ = counts.size > 1;
  const sampleDate = reminders[0]?.interview_date || addDays(taipeiToday(), 1);
  const sampleStart = reminders[0]?.start_time || "11:00";
  const preview = composeReminder(sampleDate, sampleStart, applyOfficeDetails(INTERVIEW_OFFICES.taichung || officeForCity("台中"), board), common);
  const cards = ids
    .map((id) => {
      const locs = locationsOf(id);
      const rows = locs
        .map((l, i) => `<div class="loc"><div class="loc-n">${i + 1}</div><div class="loc-f"><label class="fld">地點名稱<input class="input" data-loc-office="${esc(id)}" data-loc="${i}" data-loc-field="label" maxlength="40" placeholder="例如：文心路" value="${esc(l.label)}"></label><label class="fld">地址<input class="input" data-loc-office="${esc(id)}" data-loc="${i}" data-loc-field="address" maxlength="80" value="${esc(l.address)}"></label><label class="fld">到了怎麼上樓<textarea class="input" rows="3" data-loc-office="${esc(id)}" data-loc="${i}" data-loc-field="arrival" maxlength="160">${esc(l.arrival)}</textarea></label></div>${locs.length > 1 ? `<button type="button" class="icon-btn del" data-act="remove-office" data-id="${esc(id)}|${i}" title="刪掉這個地點">${ico("x", 14)}</button>` : ""}</div>`)
        .join("");
      return `<div class="card pad tpl"><div class="card-h"><h2>${esc(OFFICES[id])}</h2><span class="pill${locs.length > 1 ? " acc" : ""}">${locs.length} 個面試地點</span></div>${rows}<button type="button" class="btn ghost w100" data-act="add-office" data-id="${esc(id)}">${ico("plus", 14)} 新增面試地點</button>${locs.length > 1 ? '<p class="muted sm">有多個地點時，每位處長在哪裡面試：到「排班表」點處長的鉛筆選。</p>' : ""}</div>`;
    })
    .join("");
  const perCity = ids
    .map((id, i) => `<label class="fld">${esc(OFFICES[id])}<textarea class="input" data-remind-office="${esc(id)}" maxlength="4900" rows="4">${esc(tpls[i])}</textarea></label>`)
    .join("");
  const remindRows = (reminders || [])
    .map((item) => `<li><b>${esc(item.line_name || item.name)}</b> ${esc(startLabel(item.start_time))} <small>${esc(cityOf(candidates.find((c) => c.id === item.candidate_id)) || item.apply_city || "")}${item.reminder_sent_at ? " · 已提醒" : ""}</small></li>`)
    .join("");
  return `<section id="tpl" class="sec"><div class="sec-head"><div><h1>訊息範本</h1><p>面試前一天，LINE 會自動發這段提醒給面試者。</p></div><div class="tools"><button class="btn pri" data-act="save">${dirty ? "儲存（有未存變更）" : "儲存"}</button></div></div>
<div class="card pad"><div class="tpl-main"><div><h2>提醒訊息</h2><textarea class="input" id="remind-all" rows="7" maxlength="4900">${esc(common)}</textarea><div class="tokens"><span class="muted sm">插入：</span>${[["{{date}}", "日期"], ["{{time}}", "時間"], ["{{address}}", "地址"], ["{{arrival}}", "上樓說明"], ["{{weather}}", "天氣"]].map(([t, l]) => `<button type="button" class="chip" data-act="insert-token" data-id="${t}">${l}</button>`).join("")}</div></div><div><h2>面試者看到的樣子 <small class="muted">（台中範例）</small></h2><pre class="line-copy">${esc(preview)}</pre></div></div>${differ ? `<details class="fold-inline" data-k="remind-per-city" open><summary>各縣市目前文字不一樣（改上面會統一成同一段）</summary>${perCity}</details>` : ""}</div>
<div class="sec-head sub"><div><h2>面試地點</h2><p>提醒訊息裡的「地址」「上樓說明」會照面試者的地點自動帶入。</p></div></div>
<div class="tpl-grid">${cards}</div>
<div class="card pad"><div class="card-h"><h2>明天要提醒的人</h2><small class="muted">${reminders.length} 位</small></div>${remindRows ? `<ul class="remind-list">${remindRows}</ul>` : '<p class="muted">明天沒有已排定的面試，不會發提醒。</p>'}</div></section>`;
}

/* ---------- ⑦ 設定 ---------- */
function renderSettings(r) {
  const extraBox = []
    .map((ex, i) => `<div class="office-extra"><b>辦公室 ${i + 2}</b><label class="fld">名稱<input class="input" data-extra-field="label" data-extra="${i}" maxlength="40" value="${esc(ex.label || "")}"></label><label class="fld">地址<input class="input" data-extra-field="address" data-extra="${i}" maxlength="80" value="${esc(ex.address || "")}"></label><label class="fld">上樓說明<input class="input" data-extra-field="arrival" data-extra="${i}" maxlength="160" value="${esc(ex.arrival || "")}"></label><button type="button" class="btn danger" data-act="remove-office" data-id="${i}">刪掉這個地址</button></div>`)
    .join("");
  // 「通知誰」列的是後台名單（可以使用面試平台的人），不是處長名單。
  const staffRows = Array.isArray(humanNotifyStaff) ? humanNotifyStaff : null;
  const humanSel = staffRows ? humanNotifySelected : board.humanNotifyId || "";
  const humanStaff = staffRows ? staffRows.find((x) => x.id === humanSel) : null;
  const humanDir = staffRows ? null : board.directors.find((d) => d.id === board.humanNotifyId);
  const humanOptions = staffRows
    ? staffRows
        .map((x) => '<option value="' + esc(x.id) + '" ' + (x.id === humanSel ? "selected" : "") + '>' + esc([x.team, x.name].filter(Boolean).join(" ")) + (x.hasLine ? "" : "（尚未綁定 LINE）") + '</option>')
        .join("")
    : board.directors
        .map((d) => '<option value="' + esc(d.id) + '" ' + (d.id === board.humanNotifyId ? "selected" : "") + '>' + esc([OFFICES[d.officeId], d.unit, d.name].filter(Boolean).join(" ")) + (d.notifyLine ? "" : "（尚未綁定 LINE）") + '</option>')
        .join("");
  const humanHint = humanStaff && !humanStaff.hasLine
    ? '<p class="hint-card">' + esc(humanStaff.name) + ' 還沒綁定 LINE，綁定後才收得到。</p>'
    : humanDir && !humanDir.notifyLine
      ? '<p class="hint-card">' + esc(humanDir.name) + ' 還沒綁定 LINE，綁定後才收得到。</p>'
      : staffRows && humanSel && !humanStaff
        ? '<p class="hint-card">原本選的人已不在後台名單，請重新選擇。</p>'
        : "";
  const people = board.directors
    .filter((d) => d.officeId === r.officeId)
    .map((d) => `<div class="pcard" style="--c:${color(d.id)}"><span class="av">${esc(d.name.slice(0, 1))}</span><div><b>${esc(d.name)}</b><small>${esc(d.unit || d.title)} · ${d.pool === "admin" ? "行政" : "一般職缺"}${directorBranch(d) ? " · " + esc(directorBranch(d).label) : ""}</small><small class="${d.notifyLine ? "" : "t-warn"}">${d.notifyLine ? "LINE已綁定" + (d.notifyLineName ? " · " + esc(d.notifyLineName) : "") : "尚未綁定 LINE · 碼 " + esc(d.bindCode || "")}</small></div><div class="pc-acts"><button class="btn" data-act="edit-dir" data-id="${esc(d.id)}">改姓名／綁定</button><a class="btn ghost" href="?dir=${encodeURIComponent(d.id)}" target="_blank" rel="opener">個人頁</a></div></div>`)
    .join("");
  const feats = [
    ["批次排時段", "在面試者清單勾選多人一次排進同一場", "ok", "可用"],
    ["處長個人頁", "每位處長看到自己的場次與名單（處長卡片的「個人頁」）", "ok", "可用"],
    ["Excel 報表", "各縣市總覽、預約明細、加入未預約、各處長 4 個工作表", "ok", "可用"],
    ["轉人工逾時標紅", "等超過 2 小時標紅並排在最上面", "ok", "可用"],
    ["未到標記", "面試時間過後可標「未到」，儀表板算未到人數", "warn", outcomeReady() ? "可用" : "待資料庫開通"],
    ["面試結果", "填錄取／再約／不錄取，報表看各縣市結果", "warn", outcomeReady() ? "可用" : "待資料庫開通"],
    ["轉人工 2 小時再提醒", "等超過 2 小時還沒有同仁回覆，會再推一次 LINE 給「通知誰」設定的人", "ok", "可用"],
  ]
    .map(([t, d, c, s]) => `<div class="feat"><div><b>${t}</b><small>${d}</small></div><span class="pill ${s === "可用" ? "ok" : c}">${s}</span></div>`)
    .join("");
  return `<section id="settings" class="sec"><div class="sec-head"><div><h1>設定</h1><p>處長在「排班表」，面試地點在「訊息範本」。</p></div><div class="tools"><button class="btn pri" data-act="save">${dirty ? "儲存（有未存變更）" : "儲存"}</button><button class="btn ghost" data-act="reset">回復台中預設時段</button></div></div>
<div class="set-grid"><div class="card pad"><h2>面試者要找真人時，通知誰</h2><select class="input" id="human-notify"><option value="">不通知</option>${humanOptions}</select>${humanHint}
<p class="muted sm mt">面試者在 LINE 按「找真人」時，會通知這個人。</p></div>
<div class="card pad"><h2>功能狀態</h2><div class="feats">${feats}</div></div></div>
<details class="card pad fold" data-k="offer-fold"><summary><b>${esc(OFFICES[r.officeId] || "")}約訪文案</b><small>LINE 回給面試者的可約時段，排班表改了會自動更新</small></summary><textarea class="input" id="line-offer" rows="10" maxlength="4900">${esc(offerText())}</textarea><div class="row-gap"><button type="button" class="btn" data-act="sync-offer">依時間表重產文案</button></div></details></section>`;
}

/* ---------- 處長個人頁（唯讀） ---------- */
function renderDirectorPage(id) {
  const d = board.directors.find((x) => x.id === id);
  if (!d) return `<section class="sec"><h1>找不到這位處長</h1></section>`;
  const mine = bookings.filter((b) => b.director_id === id && b.interview_date >= taipeiToday()).sort((a, b) => (a.interview_date + a.start_time).localeCompare(b.interview_date + b.start_time));
  const byDay = new Map();
  for (const b of mine) {
    const k = b.interview_date + "|" + b.start_time;
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(b);
  }
  const blocks = [...byDay]
    .map(([k, list]) => {
      const [date, start] = k.split("|");
      return `<div class="card pad"><div class="card-h"><h2>${esc(fmtMD(date))} ${esc(startLabel(start))}</h2><span class="pill ok">${list.length} 位</span></div><ul class="remind-list">${list.map((b) => { const c = candidates.find((x) => x.id === b.candidate_id); return `<li><b>${esc(c?.name || "面試者")}</b> <small>${esc(c?.phone || "")} · ${esc(c?.job || "")}</small></li>`; }).join("")}</ul></div>`;
    })
    .join("");
  return `<section class="sec"><div class="sec-head"><div><h1>${esc(d.name)} 的面試場次</h1><p>${esc([OFFICES[d.officeId], d.unit].filter(Boolean).join(" · "))} · 唯讀頁面，未來 3 週</p></div></div>${blocks || '<p class="empty">目前沒有人預約你的場次。</p>'}</section>`;
}

let chatThreads = [];
let chatUserId = "";
let chatMessages = [];
let chatPoll = 0;
let chatBusy = false;
let chatForceBottom = false;
let chatStickBottom = true;
let chatSavedScroll = 0;
let chatScrollToken = 0;

function chatLogNearBottom(log) {
  if (!log) return true;
  return log.scrollHeight - log.scrollTop - log.clientHeight < 48;
}

function rememberChatScroll() {
  const log = $("#chat-log");
  if (!log) return;
  chatSavedScroll = log.scrollTop;
  if (!chatForceBottom) chatStickBottom = chatLogNearBottom(log);
}

function placeChatScroll() {
  const log = $("#chat-log");
  if (!log) return;
  if (chatForceBottom || chatStickBottom) log.scrollTop = log.scrollHeight;
  else log.scrollTop = chatSavedScroll;
}

function scrollChatPane() {
  const token = ++chatScrollToken;
  const place = () => {
    if (token !== chatScrollToken) return;
    placeChatScroll();
  };
  place();
  requestAnimationFrame(() => {
    place();
    requestAnimationFrame(place);
  });
  setTimeout(place, 80);
  setTimeout(() => {
    place();
    if (token === chatScrollToken) chatForceBottom = false;
  }, 320);
  const log = $("#chat-log");
  if (!log) return;
  if (!log.dataset.scrollBound) {
    log.dataset.scrollBound = "1";
    log.addEventListener("scroll", () => {
      chatStickBottom = chatLogNearBottom(log);
      chatSavedScroll = log.scrollTop;
      if (!chatStickBottom) chatForceBottom = false;
    });
  }
  log.querySelectorAll("img").forEach((img) => {
    img.addEventListener("load", place, { once: true });
  });
}

function renderChat() {
  const current = chatThreads.find((t) => t.line_user_id === chatUserId) || null;
  const items = chatThreads
    .map((t) => {
      const unread = Number(t.unread) || 0;
      return `<button type="button" class="chat-item${t.line_user_id === chatUserId ? " on" : ""}" data-act="open-chat" data-id="${esc(t.line_user_id)}"><b><span>${esc(t.name || "LINE 好友")}</span>${unread ? `<span class="pill bad">${unread}</span>` : ""}</b><small>${esc(displayChatText(t.last_text || "尚無訊息"))}</small><small>${t.line_mode === "human" ? "人工接手中" : "AI 回覆中"}${t.city ? " · " + esc(t.city) : ""}</small></button>`;
    })
    .join("");
  const log = chatMessages
    .map((m) => {
      const who = m.role === "candidate" ? "面試者" : m.role === "staff" ? m.sender || "同仁" : m.role === "ai" ? "AI" : "";
      const media = m.storage_path ? `<img data-chat-media="${esc(m.storage_path)}" alt="${esc(m.filename || "附件")}">` : "";
      return `<div class="chat-msg ${esc(m.role)}">${who ? `<small>${esc(who)}</small>` : ""}<div>${esc(displayChatText(m.body || ""))}</div>${media}</div>`;
    })
    .join("");
  const head = current
    ? `<div class="chat-head"><div><b>${esc(current.name || "LINE 好友")}</b><small>${esc([current.phone, current.city, current.line_mode === "human" ? "人工接手中" : "AI 回覆中"].filter(Boolean).join(" · "))}</small></div><div>${current.line_mode === "human" ? `<button type="button" class="btn" data-act="chat-release" data-id="${esc(current.line_user_id)}">交回</button>` : `<button type="button" class="btn pri" data-act="chat-takeover" data-id="${esc(current.line_user_id)}">接手</button>`}</div></div>`
    : `<div class="chat-head"><div><b>聊天室</b><small>選一位面試者查看與星小鴻的對話。</small></div></div>`;
  return `<section id="chat" class="sec"><div class="sec-head"><div><h1>聊天室</h1><p>這裡看得到面試者傳給星小鴻的訊息。回覆會直接送到對方的 LINE。接手後 AI 不再收到新訊息；同仁 30 分鐘沒有回覆會自動交回。</p></div></div>
<div class="chat-layout"><div class="chat-list">${items || '<p class="muted" style="padding:14px">還沒有對話。LINE webhook 改到聊天室之後，新訊息會出現在這裡。</p>'}</div><div class="chat-pane">${head}<div class="chat-log" id="chat-log">${current ? log || '<p class="muted">這位還沒有訊息。</p>' : '<p class="muted">請先從左邊選一位面試者。</p>'}</div>${current ? `<form class="chat-compose" id="chat-form"><textarea class="input" id="chat-text" maxlength="4900" placeholder="輸入要回覆的內容"></textarea><button class="btn pri" type="submit">送出</button></form>` : ""}</div></div></section>`;
}

async function loadChatList() {
  if (!authToken) return;
  const data = await rpc("xinghong_chat_list", {});
  if (data?.ok === false) throw new Error(data.error || "讀不到聊天室");
  chatThreads = data?.threads || [];
}

async function loadChatThread(userId) {
  if (!userId) {
    chatMessages = [];
    return;
  }
  const data = await rpc("xinghong_chat_thread", { p_line_user_id: userId });
  if (data?.ok === false) throw new Error(data.error || "讀不到對話");
  chatMessages = data?.messages || [];
  await rpc("xinghong_chat_mark_read", { p_line_user_id: userId });
  const row = chatThreads.find((t) => t.line_user_id === userId);
  if (row) row.unread = 0;
}

async function refreshChat(quiet) {
  if (!authed || chatBusy) return;
  chatBusy = true;
  const draft = $("#chat-text")?.value || "";
  rememberChatScroll();
  try {
    await loadChatList();
    if (chatUserId) await loadChatThread(chatUserId);
    if ($("#chat")) {
      const box = $("#chat");
      box.outerHTML = renderChat();
      const input = $("#chat-text");
      if (input && draft) input.value = draft;
      paintChatMedia();
      scrollChatPane();
      renderChrome();
    }
  } catch (err) {
    if (!quiet) toast("聊天室讀取失敗：" + rpcError(err));
  } finally {
    chatBusy = false;
  }
}

function startChatPoll() {
  if (chatPoll) return;
  chatPoll = setInterval(() => refreshChat(true), 4000);
}

async function paintChatMedia() {
  const nodes = [...document.querySelectorAll("img[data-chat-media]")];
  for (const img of nodes) {
    if (img.dataset.ready) continue;
    img.dataset.ready = "1";
    try {
      const res = await fetch(SB_URL + "/functions/v1/line-chat?path=" + encodeURIComponent(img.dataset.chatMedia), {
        headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "x-board-token": authToken },
      });
      if (!res.ok) continue;
      img.src = URL.createObjectURL(await res.blob());
      img.addEventListener("load", placeChatScroll, { once: true });
    } catch {}
  }
  scrollChatPane();
}

async function sendChatReply() {
  const text = ($("#chat-text")?.value || "").trim();
  if (!chatUserId) return toast("請先選一位面試者。");
  if (!text) return toast("請輸入要回覆的內容。");
  const res = await fetch(SB_URL + "/functions/v1/line-chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SB_KEY, Authorization: "Bearer " + SB_KEY },
    body: JSON.stringify({ p_token: authToken, line_user_id: chatUserId, text }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || "回覆沒有送出");
  if ($("#chat-text")) $("#chat-text").value = "";
  chatForceBottom = true;
  chatStickBottom = true;
  await loadCloud();
  await refreshChat(false);
  toast(data.mode === "reply" ? "已回覆。" : "已用推播回覆。");
}

function renderChrome() {
  const humanN = candidates.filter((c) => c.human_requested_at).length;
  const today = taipeiToday();
  const todayN = new Set(bookings.filter((b) => b.interview_date === today).map((b) => b.candidate_id)).size;
  const hc = $("#head-chips");
  const unreadN = chatThreads.reduce((n, t) => n + (Number(t.unread) || 0), 0);
  if (hc) hc.innerHTML = `<a class="f-chip${humanN ? " hot" : ""}" href="#queue">${ico("inbox", 15)} 轉人工 <b>${humanN}</b></a><a class="f-chip${unreadN ? " hot" : ""}" href="#chat">${ico("inbox", 15)} 聊天室 <b>${unreadN}</b></a><span class="f-chip">${ico("cal", 15)} 今天面試 <b>${todayN}</b></span>`;
}

function render() {
  // #staff（後台名單）是獨立畫面，不依賴雲端面試資料；非處長一律導回預設頁
  if (authed && isStaffRoute() && !new URLSearchParams(location.search).get("dir")) {
    if (ownerHint) {
      renderStaffRoute();
      return;
    }
    leaveStaffHash();
  }
  if (!cloudReady) {
    $("#app").innerHTML = `<div class="loading"><span class="f-ring"></span>正在載入面試資料…</div>`;
    return;
  }
  const r = board.rules[board.officeIndex];
  renderChrome();
  const dirId = new URLSearchParams(location.search).get("dir");
  if (dirId) {
    document.documentElement.classList.add("dir-view");
    $("#app").innerHTML = renderDirectorPage(dirId);
    return;
  }
  const open = new Set([...document.querySelectorAll("#app details[data-k][open]")].map((d) => d.dataset.k));
  rememberChatScroll();
  $("#app").innerHTML = `${renderHumanQueue()}${renderChat()}${renderStats()}${renderSchedule(r)}${renderPeople()}${renderTemplates()}${renderSettings(r)}`;
  paintChatMedia();
  scrollChatPane();
  document.querySelectorAll("#app details[data-k]").forEach((d) => { if (open.has(d.dataset.k)) d.open = true; });
}

function modal(html) {
  const dlg = $("#dialog");
  dlg.classList.remove("drawer");
  $("#dialog-body").innerHTML = html;
  if (!dlg.open) dlg.showModal();
}

function dirForm(d) {
  const r = board.rules[board.officeIndex];
  const code = d?.bindCode || newBindCode();
  const bindBox = d?.notifyLine
    ? `<p class="hint-card">已綁定 LINE${d.notifyLineName ? "：" + esc(d.notifyLineName) : ""}。有人約到這位主管的時段會立刻通知，面試前一天與前兩小時再提醒一次。</p><button type="button" data-act="unbind-dir" data-id="${esc(d.id)}">解除綁定</button>`
    : `<p class="hint-card">請主管先加入星小鴻官方帳號，再傳「綁定 ${esc(code)}」。綁定後，面試者約到他的時段會 LINE 通知他。</p>`;
  const branches = branchChoices(d?.officeId || r.officeId);
  const branch = directorBranch({ ...d, officeId: d?.officeId || r.officeId });
  const branchBox = branches.length
    ? `<label>在哪個辦公室面試<select name="branchId">${branches.map((o) => `<option value="${esc(o.id)}" ${o.id === branch?.id ? "selected" : ""}>${esc(o.label)}（${esc(o.address)}）</option>`).join("")}</select></label>`
    : "";
  modal(
    `<h2>${d ? "修改處長資料" : "新增處長或主管"}</h2><form id="dir-form" data-id="${esc(d?.id || "")}" data-bind="${esc(code)}"><label>姓名<input name="name" value="${esc(d?.name || "")}" maxlength="40" required></label><label>處別／單位<input name="unit" value="${esc(d?.unit || "")}" maxlength="20" placeholder="例如：中一處"></label><label>職稱<select name="title">${["處長", "主管", "面試官"].map((t) => `<option ${t === (d?.title || "處長") ? "selected" : ""}>${t}</option>`).join("")}</select></label><label>面試地<select name="officeId">${Object.entries(OFFICES).map(([id, n]) => `<option value="${id}" ${id === (d?.officeId || r.officeId) ? "selected" : ""}>${n}</option>`).join("")}</select></label>${branchBox}<label>面試哪一組<select name="pool"><option value="general" ${(d?.pool || r.pool) === "general" ? "selected" : ""}>一般職缺</option><option value="admin" ${(d?.pool || r.pool) === "admin" ? "selected" : ""}>行政</option></select></label><label>通知信箱<input name="notifyEmail" type="email" value="${esc(d?.notifyEmail || "")}"></label>${bindBox}<button class="primary">儲存這位處長</button></form>`,
  );
}

function slotForm(day, time, branchId = "") {
  const r = board.rules[board.officeIndex];
  const range = parseRange(time || "14:00");
  const currentSlot = time ? daySlots(r, day).find((s) => s.time === time && (s.branchId || "") === (branchId || "")) : null;
  const current = (!time && selectedDir && group(r).some((d) => d.id === selectedDir) ? selectedDir : "") || currentSlot?.directorId || board.assignments[slotKey(r.officeId, r.pool, day, time || range.start, branchId)] || board.assignments[slotKey(r.officeId, r.pool, day, time || range.start)] || group(r)[0]?.id || "";
  const places = branchChoices(r.officeId);
  const selectedPlace = branchId || currentSlot?.branchId || branchOfDirector(current) || places[0]?.id || "";
  const placeBox = places.length
    ? `<label>面試地點<select name="branchId">${places.map((o) => `<option value="${esc(o.id)}" ${o.id === selectedPlace ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select></label>`
    : "";
  modal(
    `<h2>${time ? "調整這個時段" : "新增面試時間"}</h2><form id="slot-form" data-day="${day}" data-time="${esc(time || "")}" data-branch="${esc(branchId || "")}"><label class="slot-start">開始時間<input name="start" type="time" value="${esc(range.start)}" required></label><label class="slot-end">結束時間（名額與時段長度仍會用到）<input name="end" type="time" value="${esc(range.end)}" required></label>${placeBox}<label>這場由誰面試<select name="directorId">${group(r).map((d) => `<option value="${esc(d.id)}" ${d.id === current ? "selected" : ""}>${esc([d.unit, d.name, directorBranch(d)?.label].filter(Boolean).join(" "))}</option>`).join("")}</select></label>${time ? `<button type="button" class="danger" data-act="remove-slot" data-id="${esc(slotRef(day, time, branchId))}">刪掉這個時段</button>` : ""}<button class="primary" type="submit">${time ? "儲存時段" : "加入時間表"}</button></form>`,
  );
}

function candidateForm(c) {
  modal(
    `<h2>${c ? "修改面試者" : "新增面試者"}</h2><form id="candidate-form" data-id="${esc(c?.id || "")}"><label>姓名<input name="name" value="${esc(c?.name || "")}" maxlength="80" required></label><label>電話<input name="phone" value="${esc(c?.phone || "")}" maxlength="20" placeholder="09xxxxxxxx"></label><label>LINE 名稱<input name="line_name" value="${esc(c?.line_name || "")}" maxlength="80" placeholder="對方的 LINE 顯示名稱"></label><label>LINE User ID<input name="line_user_id" value="${esc(c?.line_user_id || "")}" maxlength="80" placeholder="接上機器人後會自動寫入"></label><label>應徵職務<select name="job">${JOBS.map((j) => `<option ${j === (c?.job || "社宅顧問") ? "selected" : ""}>${j}</option>`).join("")}</select></label><label>應徵縣市<select name="apply_city">${CITIES.map((j) => `<option ${j === (c?.apply_city || currentCity()) ? "selected" : ""}>${j}</option>`).join("")}</select></label><label>來源<select name="source">${SOURCES.map((j) => `<option ${j === (c?.source || "未知") ? "selected" : ""}>${j}</option>`).join("")}</select></label><label>備註<textarea name="notes" maxlength="500">${esc(c?.notes || "")}</textarea></label><button class="primary">存到雲端</button></form>`,
  );
}

function openDayDetail(day) {
  const r = board.rules[board.officeIndex];
  const date = dateForDay(weekOffset, day);
  const slots = daySlots(r, day);
  const blocks = slots
    .map((slot) => {
      const time = slot.time;
      const start = slot.start;
      const dirId = slot.directorId;
      const dir = board.directors.find((d) => d.id === dirId);
      const seated = slotBookings(date, start, dirId);
      const people = seated
        .map((b) => {
          const c = candidates.find((x) => x.id === b.candidate_id);
          return `<li><strong>${esc(c?.name || "面試者")}</strong> ${esc(c?.phone || "未填電話")}<small>${esc(c?.job || "")}${c?.line_name ? " · LINE " + esc(c.line_name) : ""}${b.booked_via === "line" ? " · LINE自動預約" : ""} · ${esc(startLabel(b.start_time))}</small> <button type="button" class="danger" data-act="cancel-booking" data-id="${esc(b.id)}">取消</button></li>`;
        })
        .join("");
      const who = [dir?.unit, dir?.name].filter(Boolean).join(" ") || "尚未指定處長";
      const place = placeByBranch(r.officeId, slot.branchId) || slotPlace(day, time, slot.branchId);
      return `<section class="day-dir"><h3>${esc(who)}<small>${esc(rangeLabel(time))}${place?.label ? " · " + esc(place.label) : ""} · ${seated.length}/${r.capacity}</small></h3>${people ? `<ul class="day-people">${people}</ul>` : "<p>這場還沒有人。</p>"}</section>`;
    })
    .join("");
  modal(
    `<h2>${date}（星期${DAY[day]}）各處長預約</h2>${
      isDateClosedGlobal(date)
        ? `<p class="hint-card">這天為全部縣市停面。</p>`
        : isDateClosed(date, currentCity())
          ? `<p class="hint-card">這天為${esc(currentCity())}停面。</p>`
          : ""
    }${blocks || "<p>這天沒有排時段。</p>"}`,
  );
}

function openSlot(day, time, preselect, branchId = "") {
  const r = board.rules[board.officeIndex];
  const range = parseRange(time);
  const date = dateForDay(weekOffset, day);
  const slot = daySlots(r, day).find((s) => s.time === time && (s.branchId || "") === (branchId || ""));
  const dir =
    board.directors.find((d) => d.id === (slot?.directorId || board.assignments[slotKey(r.officeId, r.pool, day, time, branchId)] || board.assignments[slotKey(r.officeId, r.pool, day, time)])) || group(r)[0];
  const seated = slotBookings(date, range.start, dir?.id);
  const free = cityCandidates().filter((c) => !activeBooking(c.id));
  const list = seated
    .map((b) => {
      const c = candidates.find((x) => x.id === b.candidate_id);
      return `<li>${esc(c?.name || "面試者")} ${esc(c?.phone || "")} <button type="button" class="danger" data-act="cancel-booking" data-id="${esc(b.id)}">取消</button></li>`;
    })
    .join("");
  const place = placeByBranch(r.officeId, branchId || slot?.branchId) || slotPlace(day, time, branchId || slot?.branchId);
  modal(
    `<h2>${date}（星期${DAY[day]}） ${esc(rangeLabel(time))}</h2><p>${esc([dir?.unit, dir?.name].filter(Boolean).join(" ") || "尚未指定處長")}${place?.label ? " · " + esc(place.label) : ""} · 已排 ${seated.length}/${r.capacity}</p>${list ? `<ul>${list}</ul>` : "<p>這場還沒有人。</p>"}<form id="assign-form" data-day="${day}" data-time="${esc(time)}" data-branch="${esc(branchId || slot?.branchId || "")}" data-date="${date}"><label>把誰排進來<select name="candidateId">${free.length ? free.map((c) => `<option value="${esc(c.id)}" ${c.id === preselect ? "selected" : ""}>${esc(c.name)} ${esc(c.phone || "")}</option>`).join("") : "<option value=''>請先新增面試者</option>"}</select></label><button class="primary" ${free.length ? "" : "disabled"}>排進這個時段</button></form><p><button type="button" data-act="add-candidate">＋ 新增面試者</button> <button type="button" data-act="edit-slot" data-id="${esc(slotRef(day, time, branchId || slot?.branchId || ""))}">改時間／處長／地點</button></p>`,
  );
}


document.addEventListener("click", (e) => {
  if (justDragged) {
    justDragged = false;
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const a = b.dataset.act,
    v = b.dataset.id;
  if (a === "week") {
    weekOffset = Number(v);
    render();
    return;
  }
  if (a === "stat-export") {
    exportStats();
    return;
  }
  if (a === "office") {
    board.officeIndex = Number(v);
    selectedDir = null;
    persist(true);
    render();
    return;
  }
  if (a === "add-dir") return dirForm();
  if (a === "edit-dir") return dirForm(board.directors.find((d) => d.id === v));
  if (a === "unbind-dir") {
    const d = board.directors.find((x) => x.id === v);
    if (d) {
      guarded(async () => {
        await rpc("xinghong_unbind_director_by_id", { p_id: d.id });
        d.notifyLine = "";
        d.notifyLineName = "";
        localStorage.setItem(KEY, JSON.stringify(board));
        toast("已解除這位主管的 LINE 綁定。");
        if ($("#dialog").open) dirForm(d);
        else render();
      });
    }
    return;
  }
  if (a === "pick-dir") {
    selectedDir = selectedDir === v ? null : v;
    const dir = board.directors.find((d) => d.id === selectedDir);
    toast(dir ? `已選${dir.name}，再點格子或拉進格子。` : "已取消選取。");
    render();
    return;
  }
  if (a === "place-slot") {
    if (!selectedDir) {
      toast("先點上面的處長姓名，再點要面試的格子。");
      return;
    }
    const [day, hour] = v.split("|");
    assignDirectorToCell(Number(day), hour, selectedDir);
    return;
  }
  if (a === "slot-hours") {
    board.slotHours = Number(v) === 1 ? 1 : 2;
    persist(true);
    render();
    return;
  }
  if (a === "slot-len") {
    const ref = parseSlotRef(v);
    resizeSlot(ref.day, ref.time, ref.branchId);
    return;
  }
  if (a === "add-slot") return slotForm(Number(v));
  if (a === "edit-slot") {
    const ref = parseSlotRef(v);
    return slotForm(ref.day, ref.time, ref.branchId);
  }
  if (a === "open-slot") {
    const ref = parseSlotRef(v);
    if (selectedDir) {
      assignDirectorToCell(ref.day, parseRange(ref.time).start, selectedDir, ref.branchId);
      return;
    }
    return openDayDetail(ref.day);
  }
  if (a === "add-candidate") return candidateForm();
  if (a === "edit-candidate") return candidateForm(candidates.find((c) => c.id === v));
  if (a === "pick-slot") return pickSlot(v);
  if (a === "add-office") {
    const id = v || currentOfficeId();
    const extras = extraOfficesList(id);
    extras.push({ id: id + "-extra-" + Date.now(), label: "", address: "", arrival: "" });
    writeExtraOffices(id, extras);
    persist(true);
    toast("已新增面試地點，請填名稱和地址。");
    render();
    return;
  }
  if (a === "remove-office") {
    const [id, idxRaw] = String(v).split("|");
    const idx = Number(idxRaw);
    const extras = extraOfficesList(id);
    const locs = locationsOf(id);
    if (locs.length < 2 || !locs[idx]) return;
    if (!confirm(`確定刪掉「${locs[idx].label || locs[idx].address || "這個地點"}」？在這裡面試的處長會改到「${(idx === 0 ? locs[1] : locs[0]).label || "第一個地點"}」。`)) return;
    if (idx === 0) {
      const next = extras[0];
      board.officeDetails = board.officeDetails || {};
      board.officeDetails[id] = { ...(board.officeDetails[id] || {}), label: next.label || "", address: next.address || "", arrival: next.arrival || "", extras: extras.slice(1) };
      for (const d of board.directors) if (d.officeId === id && d.branchId === next.id) d.branchId = "";
    } else {
      const gone = extras[idx - 1];
      writeExtraOffices(id, extras.filter((_, i) => i !== idx - 1));
      for (const d of board.directors) if (d.officeId === id && d.branchId === gone?.id) d.branchId = "";
    }
    persist(true);
    toast("已刪掉這個面試地點。");
    render();
    return;
  }
  if (a === "sync-offer") {
    syncOfferFromSchedule();
    dirty = true;
    localStorage.setItem(KEY, JSON.stringify(board));
    toast("已依時間表重產約訪文案（尚未儲存）");
    render();
    return;
  }
  if (a === "close-day") {
    const ymd = String(v || "");
    if (!ymd) return;
    // 只停目前分頁的縣市，不寫進全域 closedDates（全部縣市停面請用下方「暫停面試日期」選「全部縣市」）。
    const city = currentCity();
    const dayBookings = bookings.filter((b) => {
      if (b.interview_date !== ymd) return false;
      const c = candidates.find((x) => x.id === b.candidate_id);
      return (c?.interview_city || c?.apply_city || "") === city;
    });
    if (
      !confirm(
        dayBookings.length
          ? `確定把 ${ymd} 標成「${city}」停面？其他縣市仍可預約。\n${city}這天有 ${dayBookings.length} 場已預約，會一併取消。`
          : `確定把 ${ymd} 標成「${city}」停面？其他縣市仍可預約。`,
      )
    )
      return;
    guarded(async () => {
      for (const b of dayBookings) {
        await rpc("xinghong_cancel", { p_booking_id: b.id });
      }
      addClosedDate(board, ymd, city);
      await rpc("xinghong_save_schedule", { p_value: board });
      dirty = false;
      localStorage.setItem(KEY, JSON.stringify(board));
      await loadCloud();
      toast(`${city} ${ymd} 已停面${dayBookings.length ? `，並取消 ${dayBookings.length} 場預約` : ""}。其他縣市照常。`);
      render();
    });
    return;
  }
  if (a === "open-day") {
    const ymd = String(v || "");
    if (!ymd) return;
    const city = currentCity();
    if (isDateClosedGlobal(ymd)) {
      if (!confirm(`${ymd} 目前是「全部縣市」停面，確定恢復全部縣市可預約？`)) return;
      removeClosedDate(board, ymd, "all");
      removeClosedDate(board, ymd, city);
      markDirty(`已恢復全部縣市 ${ymd} 可預約`);
      return;
    }
    removeClosedDate(board, ymd, city);
    markDirty(`已恢復 ${city} ${ymd} 可預約`);
    return;
  }
  if (a === "add-closed-date") {
    const ymd = String($("#closed-date-input")?.value || "").trim();
    const scope = String($("#closed-date-scope")?.value || currentCity());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
      toast("請先選要暫停面試的日期。");
      return;
    }
    const label = scope === "all" ? "全部縣市" : scope;
    if (scope === "all" ? isDateClosedGlobal(ymd) : isDateClosed(ymd, scope)) {
      toast(`${ymd} 已經是${isDateClosedGlobal(ymd) ? "全部縣市" : label}停面。`);
      return;
    }
    const booked = bookings.filter((b) => {
      if (b.interview_date !== ymd) return false;
      if (scope === "all") return true;
      const c = candidates.find((x) => x.id === b.candidate_id);
      return (c?.interview_city || c?.apply_city || "") === scope;
    }).length;
    const ask =
      scope === "all"
        ? `確定把 ${ymd} 標成「全部縣市」停面？全部面試區域這天都不能預約。`
        : `確定把 ${ymd} 標成「${scope}」停面？其他縣市仍可預約。`;
    if (!confirm(ask + (booked ? `\n這天已有 ${booked} 場預約，不會自動取消，請另行聯絡。` : ""))) return;
    if (!addClosedDate(board, ymd, scope)) return;
    markDirty(`已新增 ${label} ${ymd} 暫停面試`);
    return;
  }
  if (a === "remove-closed-date") {
    const [ymd, scope] = String(v || "").split("|");
    if (!ymd || !scope) return;
    const label = scope === "all" ? "全部縣市" : scope;
    if (scope === "all" && !confirm(`${ymd} 目前是「全部縣市」停面，確定恢復全部縣市可預約？`)) return;
    if (!removeClosedDate(board, ymd, scope)) return;
    markDirty(`已恢復 ${label} ${ymd} 可預約`);
    return;
  }
  if (a === "resolve-human") {
    guarded(async () => {
      await rpc("xinghong_resolve_human", { p_id: v });
      await loadCloud();
      toast("已標記為處理完成，機器人恢復自動回覆。");
      render();
    });
    return;
  }
  if (a === "resume-auto" || a === "chat-release") {
    guarded(async () => {
      const released = await rpc("xinghong_chat_release", { p_line_user_id: v }).catch(() => null);
      if (!released || released.ok === false) {
        const lineName = candidates.find((c) => c.line_user_id === v)?.line_name || "";
        await rpc("xinghong_set_line_mode", { p_line_user_id: v, p_mode: "auto", p_line_name: lineName });
      }
      await loadCloud();
      await refreshChat(true);
      toast("已交回 AI 自動回覆。");
      render();
    });
    return;
  }
  if (a === "chat-takeover") {
    guarded(async () => {
      const taken = await rpc("xinghong_chat_takeover", { p_line_user_id: v });
      if (taken?.ok === false) throw new Error(taken.error || "接手失敗");
      chatUserId = v;
      chatForceBottom = true;
      chatStickBottom = true;
      await loadCloud();
      await refreshChat(false);
      toast("已接手，AI 停止自動回覆。");
      render();
      scrollChatPane();
    });
    return;
  }
  if (a === "open-chat") {
    chatUserId = v;
    chatForceBottom = true;
    chatStickBottom = true;
    location.hash = "#chat";
    guarded(async () => {
      await refreshChat(false);
      render();
      $("#chat")?.scrollIntoView({ block: "start" });
      scrollChatPane();
    });
    return;
  }
  if (a === "remove-slot") {
    const r = board.rules[board.officeIndex],
      ref = parseSlotRef(v);
    applySlotChange(r, removeDaySlot({
      assignments: board.assignments,
      isoWeekdays: r.isoWeekdays,
      officeId: r.officeId,
      pool: r.pool,
      day: ref.day,
      time: ref.time,
      branchId: ref.branchId,
    }));
    if ($("#dialog").open) $("#dialog").close();
    markDirty(`已移除星期${DAY[ref.day]} ${rangeLabel(ref.time)}`);
    return;
  }
  if (a === "reset-remind") {
    board.lineReminders = board.lineReminders || {};
    board.lineReminders[v] = DEFAULT_REMINDER_TEMPLATE;
    dirty = true;
    localStorage.setItem(KEY, JSON.stringify(board));
    toast(`${OFFICES[v] || v} 提醒罐頭已回復預設（尚未儲存）`);
    render();
    return;
  }
  if (a === "skip-line-notice") {
    noticeIds = [];
    $("#dialog").close();
    toast("已改時間，沒有發 LINE。");
    return;
  }
  if (a === "send-line-notice") {
    const ids = [...noticeIds];
    if (!ids.length) return;
    noticeIds = [];
    guarded(async () => {
      const results = [];
      for (const id of ids) {
        try {
          results.push(await rpc("xinghong_queue_candidate_notice", { p_booking_id: id }));
        } catch (err) {
          if (missingRpc(err)) {
            toast("通知函式還沒加到資料庫，這次沒有發送。請先套用這次的資料庫更新。");
            return;
          }
          throw err;
        }
      }
      const queued = results.filter((r) => r?.status === "queued" || r?.status === "pending").length;
      const already = results.filter((r) => r?.status === "already_sent").length;
      const noLine = results.filter((r) => r?.status === "no_line").length;
      if (!queued) {
        toast(already ? "這個面試時間已經通知過，沒有再發。" : "沒有可發送的 LINE。");
        $("#dialog").close();
        return;
      }
      let flushNote = `已登錄 ${queued} 則通知。`;
      try {
        const flush = await flushCandidateNotices();
        if (!flush.deployed) flushNote = `已登錄 ${queued} 則。推播程式還沒更新，部署後會補送，不會重發。`;
        else if (!flush.ok) flushNote = `已登錄 ${queued} 則。立刻推播沒成功，既有的提醒排程會再補送。`;
        else if (flush.sent) flushNote = `已送出 ${flush.sent} 則 LINE 通知。`;
        else if (flush.failed) flushNote = `有 ${flush.failed} 則沒送到，稍後會再試，不會因此重發已成功的。`;
      } catch {
        flushNote = `已登錄 ${queued} 則。瀏覽器這次連不到推播程式，提醒排程會再補送。`;
      }
      const extra = already ? ` ${already} 位這個時間已通知過，沒有重發。` : "";
      const missingLine = noLine ? ` ${noLine} 位沒有 LINE userId。` : "";
      toast(flushNote + extra + missingLine);
      $("#dialog").close();
    });
    return;
  }
  if (a === "save") {
    const typed = ($("#line-offer")?.value || "").trim();
    if (typed) {
      const id = currentOfficeId();
      board.lineOffers = board.lineOffers || {};
      board.lineOffers[id] = typed;
      if (id === "taichung") board.lineOffer = typed;
    }
    board.lineReminders = board.lineReminders || {};
    document.querySelectorAll("[data-remind-office]").forEach((el) => {
      board.lineReminders[el.dataset.remindOffice] = el.value;
    });
    persist();
    return;
  }
  if (a === "reset") {
    if (!confirm("確定回復台中標準預設時段？其他縣市與處長 LINE 綁定會保留。")) return;
    const keepDirs = board.directors;
    const details = board.officeDetails;
    const human = board.humanNotifyId;
    const closed = normalizeClosedDateList(board.closedDates);
    const closedByCity = normalizeClosedDatesByCity(board.closedDatesByCity);
    const otherOffers = { ...(board.lineOffers || {}) };
    const reminds = { ...(board.lineReminders || {}) };
    const idx = board.officeIndex;
    board = defaults();
    board.directors = keepDirs;
    board.officeDetails = details || {};
    board.humanNotifyId = human;
    board.closedDates = closed;
    board.closedDatesByCity = closedByCity;
    board.officeIndex = idx;
    const taichung = board.rules.find((x) => x.officeId === "taichung" && x.pool === "general");
    if (taichung) taichung.isoWeekdays = structuredClone(DEFAULT_TAICHUNG_WEEK);
    board.assignments = {
      ...Object.fromEntries(Object.entries(board.assignments || {}).filter(([k]) => !k.startsWith("taichung|general|"))),
      ...DEFAULT_TAICHUNG_ASSIGNMENTS,
    };
    board.lineOffers = otherOffers;
    board.lineReminders = reminds;
    syncOfferFromSchedule();
    markDirty("已回復預設時段");
    return;
  }
  if (a === "cancel-booking") {
    guarded(async () => {
      await rpc("xinghong_cancel", { p_booking_id: v });
      await loadCloud();
      $("#dialog").close();
      toast("已刪除這筆預約。");
      render();
    });
  }
  if (a === "delete-candidate") {
    if (!confirm("確定刪除這位面試者？預約也會一併刪掉。")) return;
    guarded(async () => {
      await rpc("xinghong_delete_candidate", { p_id: v });
      await loadCloud();
      if ($("#dialog").open) $("#dialog").close();
      toast("已刪除面試者。");
      render();
    });
  }
});

function syncLocField(el, trim) {
  const id = el.dataset.locOffice;
  const i = Number(el.dataset.loc);
  const field = el.dataset.locField;
  const val = trim ? el.value.trim() : el.value;
  if (i === 0) {
    board.officeDetails = board.officeDetails || {};
    board.officeDetails[id] = { ...(board.officeDetails[id] || {}), [field]: val };
  } else {
    const extras = extraOfficesList(id);
    if (!extras[i - 1]) return;
    extras[i - 1] = { ...extras[i - 1], [field]: val };
    writeExtraOffices(id, extras);
  }
}
function syncExtraField(el) {
  const field = el.dataset.extraField;
  if (!field) return;
  const id = currentOfficeId();
  const extras = extraOfficesList(id);
  const i = Number(el.dataset.extra);
  if (!extras[i]) return;
  extras[i] = { ...extras[i], [field]: el.value };
  writeExtraOffices(id, extras);
}

document.addEventListener("change", (e) => {
  if (e.target.id === "cap") {
    board.rules[board.officeIndex].capacity = Number(e.target.value);
    markDirty("已調整每場人數上限");
    return;
  }
  if (e.target.id === "stat-from" || e.target.id === "stat-to") {
    statsFrom = $("#stat-from")?.value || statsFrom;
    statsTo = $("#stat-to")?.value || statsTo;
    guarded(async () => {
      await loadStats();
      render();
    });
  }
  if (e.target.id === "stat-city") {
    statCity = e.target.value;
    const d = board.directors.find((x) => x.id === statDir);
    if (d && statCity && OFFICES[d.officeId] !== statCity) statDir = "";
    render();
  }
  if (e.target.id === "stat-dir") {
    statDir = e.target.value;
    render();
  }
  if (e.target.id === "office-address" || e.target.id === "office-arrival") {
    const id = currentOfficeId();
    board.officeDetails = board.officeDetails || {};
    board.officeDetails[id] = {
      ...(board.officeDetails[id] || {}),
      address: ($("#office-address")?.value || "").trim(),
      arrival: ($("#office-arrival")?.value || "").trim(),
    };
    persist(true);
    render();
  }
  if (e.target.id === "human-notify") {
    board.humanNotifyId = e.target.value;
    humanNotifySelected = e.target.value;
    persist(true);
    render();
    toast(e.target.value ? "面試者轉人工時會 LINE 通知這位主管。" : "轉人工時不通知主管。");
  }
  if (e.target.id === "office-label") {
    const id = currentOfficeId();
    board.officeDetails = board.officeDetails || {};
    board.officeDetails[id] = { ...(board.officeDetails[id] || {}), label: e.target.value.trim() };
    persist(true);
    render();
  }
  if (e.target.dataset.extraField) {
    syncExtraField(e.target);
    persist(true);
  }
  if (e.target.dataset.locField) {
    syncLocField(e.target, true);
    persist(true);
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "line-offer") {
    const id = currentOfficeId();
    board.lineOffers = board.lineOffers || {};
    board.lineOffers[id] = e.target.value;
    if (id === "taichung") board.lineOffer = e.target.value;
    dirty = true;
  }
  if (e.target.dataset.remindOffice) {
    board.lineReminders = board.lineReminders || {};
    board.lineReminders[e.target.dataset.remindOffice] = e.target.value;
    dirty = true;
  }
  if (e.target.id === "office-address" || e.target.id === "office-arrival") {
    const id = currentOfficeId();
    board.officeDetails = board.officeDetails || {};
    board.officeDetails[id] = {
      ...(board.officeDetails[id] || {}),
      address: $("#office-address")?.value || "",
      arrival: $("#office-arrival")?.value || "",
    };
  }
  if (e.target.dataset.extraField) syncExtraField(e.target);
  if (e.target.dataset.locField) syncLocField(e.target, false);
});

function guarded(fn) {
  Promise.resolve()
    .then(fn)
    .catch((err) => toast(rpcError(err)));
}

document.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target,
    data = Object.fromEntries(new FormData(f));
  if (f.id === "chat-form") {
    guarded(sendChatReply);
    return;
  }
  if (f.id === "dir-form") {
    if (data.pool === "admin" && data.officeId !== "taichung") {
      toast("行政面試固定在台中。");
      return;
    }
    const prev = board.directors.find((x) => x.id === f.dataset.id) || {};
    const next = {
      id: f.dataset.id || crypto.randomUUID(),
      name: data.name.trim(),
      title: data.title,
      unit: data.unit || "",
      officeId: data.officeId,
      pool: data.pool,
      notifyEmail: data.notifyEmail || "",
      notifyLine: prev.notifyLine || "",
      notifyLineName: prev.notifyLineName || "",
      bindCode: prev.bindCode || f.dataset.bind || newBindCode(),
      branchId: branchChoices(data.officeId).some((o) => o.id === data.branchId) ? data.branchId : "",
    };
    const i = board.directors.findIndex((d) => d.id === next.id);
    if (i >= 0) board.directors[i] = next;
    else board.directors.push(next);
    $("#dialog").close();
    persist();
    render();
  }
  if (f.id === "slot-form") {
    const r = board.rules[board.officeIndex],
      day = f.dataset.day,
      oldTime = f.dataset.time,
      oldBranchId = f.dataset.branch || "",
      start = String(data.start || "").slice(0, 5),
      end = String(data.end || "").slice(0, 5),
      time = rangeToken(start, end),
      branchId = data.branchId || oldBranchId || branchOfDirector(data.directorId);
    if (!parseRange(start).start || !end || end <= start) {
      toast("請填開始與結束時間，例如 14:00 到 16:00。");
      return;
    }
    if (slotConflict(day, start, end, oldTime, branchId, oldBranchId)) {
      toast("此時段跟同一地點已有的時段重疊。");
      return;
    }
    const oldDir = oldTime ? (daySlots(r, day).find((s) => s.time === oldTime && (s.branchId || "") === (oldBranchId || ""))?.directorId || "") : "";
    const old = parseRange(oldTime);
    applySlotChange(r, upsertSlot({
      assignments: board.assignments,
      isoWeekdays: r.isoWeekdays,
      officeId: r.officeId,
      pool: r.pool,
      day,
      time,
      branchId,
      directorId: data.directorId,
      oldTime,
      oldBranchId,
    }));
    const changed = !oldTime || old.start !== start || old.end !== end || oldDir !== data.directorId;
    const move = oldTime && changed
      ? {
          day: Number(day),
          oldStart: old.start,
          newStart: start,
          newEnd: end,
          directorId: data.directorId,
          directorLabel: directorLabel(data.directorId),
        }
      : null;
    $("#dialog").close();
    const placeName = placeByBranch(r.officeId, branchId)?.label || "";
    markDirty(oldTime ? `已更新星期${DAY[day]} ${rangeLabel(time)}${placeName ? " " + placeName : ""}` : `已加入星期${DAY[day]} ${rangeLabel(time)}${placeName ? " " + placeName : ""}`, move);
  }
  if (f.id === "candidate-form") {
    guarded(async () => {
      await rpc("xinghong_save_candidate", {
        p_id: f.dataset.id || null,
        p_name: data.name,
        p_phone: data.phone || "",
        p_job: data.job,
        p_apply_city: data.apply_city,
        p_source: data.source,
        p_notes: data.notes || "",
        p_line_user_id: data.line_user_id || null,
        p_line_name: data.line_name || "",
      });
      await loadCloud();
      $("#dialog").close();
      toast("面試者已存到雲端。");
      render();
    });
  }
  if (f.id === "assign-form") {
    const r = board.rules[board.officeIndex],
      day = Number(f.dataset.day),
      time = f.dataset.time,
      date = f.dataset.date,
      range = parseRange(time),
      dir =
        board.directors.find((d) => d.id === board.assignments[slotKey(r.officeId, r.pool, day, time)]) ||
        group(r)[0];
    if (!data.candidateId) {
      toast("請先新增面試者。");
      return;
    }
    guarded(async () => {
      const created = await rpc("xinghong_assign", {
        p_candidate_id: data.candidateId,
        p_date: date,
        p_start: range.start,
        p_end: range.end,
        p_director_id: dir?.id || "",
        p_director_label: directorLabel(dir?.id || ""),
        p_capacity: r.capacity,
      });
      await loadCloud();
      $("#dialog").close();
      toast("已排進此時段。");
      render();
      const booked = bookings.find((b) => b.id === created?.id) || bookings.find((b) => b.candidate_id === data.candidateId && b.interview_date === date && b.start_time === range.start);
      if (booked) showNoticeOffer([booked]);
    });
  }
  if (f.id === "pick-form") {
    const r = board.rules[board.officeIndex];
    const [date, day, time] = String(data.slot || "").split("|");
    const range = parseRange(time);
    const dir =
      board.directors.find((d) => d.id === board.assignments[slotKey(r.officeId, r.pool, Number(day), time)]) ||
      group(r)[0];
    guarded(async () => {
      const created = await rpc("xinghong_assign", {
        p_candidate_id: f.dataset.id,
        p_date: date,
        p_start: range.start,
        p_end: range.end,
        p_director_id: dir?.id || "",
        p_director_label: directorLabel(dir?.id || ""),
        p_capacity: r.capacity,
      });
      await loadCloud();
      $("#dialog").close();
      toast("已排進此時段。");
      render();
      const booked = bookings.find((b) => b.id === created?.id) || bookings.find((b) => b.candidate_id === f.dataset.id && b.interview_date === date && b.start_time === range.start);
      if (booked) showNoticeOffer([booked]);
    });
  }
});

function clearDropOver() {
  document.querySelectorAll(".over").forEach((el) => el.classList.remove("over"));
}

function dropCellAt(x, y) {
  const ghost = document.querySelector(".drag-ghost");
  if (ghost) ghost.style.visibility = "hidden";
  const el = document.elementFromPoint(x, y);
  if (ghost) ghost.style.visibility = "visible";
  return el?.closest("[data-drop-cell]") || null;
}

function endDrag() {
  document.querySelectorAll(".dragging").forEach((el) => el.classList.remove("dragging"));
  document.querySelector(".drag-ghost")?.remove();
  document.body.classList.remove("is-dragging");
  clearDropOver();
  drag = null;
}

function beginDrag(e, source) {
  if (source.ghost) return;
  source.ghost = document.createElement("div");
  source.ghost.className = "drag-ghost";
  source.ghost.textContent = source.label;
  source.ghost.style.background = source.color;
  document.body.appendChild(source.ghost);
  source.chip.classList.add("dragging");
  document.body.classList.add("is-dragging");
  try {
    source.chip.setPointerCapture(e.pointerId);
  } catch {}
}

function updateDrag(e) {
  if (!drag) return;
  const moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
  if (!drag.ghost && moved < 8) return;
  if (!drag.ghost) beginDrag(e, drag);
  drag.ghost.style.left = e.clientX + "px";
  drag.ghost.style.top = e.clientY + "px";
  clearDropOver();
  dropCellAt(e.clientX, e.clientY)?.classList.add("over");
}

function startDragFrom(e) {
  if (drag || e.button !== 0) return;
  if (e.target.closest(".grid-x, .grid-len")) return;
  const chip = e.target.closest("[data-drag-dir]");
  if (chip) {
    const dir = board.directors.find((d) => d.id === chip.dataset.dragDir);
    drag = {
      kind: "chip",
      dirId: chip.dataset.dragDir,
      label: (dir?.unit || dir?.title || "") + " " + (dir?.name || ""),
      color: color(chip.dataset.dragDir),
      chip,
      x: e.clientX,
      y: e.clientY,
      ghost: null,
    };
    return;
  }
  const fill = e.target.closest(".grid-fill[data-drop-cell]");
  if (!fill) return;
  const [day, hour] = fill.dataset.dropCell.split("|");
  const time = fill.dataset.slotTime || hour;
  const dirId = board.assignments[slotKey(board.rules[board.officeIndex].officeId, board.rules[board.officeIndex].pool, day, time)];
  const dir = board.directors.find((d) => d.id === dirId);
  drag = {
    kind: "slot",
    day: Number(day),
    time,
    dirId,
    label: dir?.name || "此時段",
    color: color(dirId || "x"),
    chip: fill,
    x: e.clientX,
    y: e.clientY,
    ghost: null,
  };
}

function finishDrag(e) {
  if (!drag) return;
  const source = drag;
  const didDrag = Boolean(source.ghost);
  const cell = didDrag ? dropCellAt(e.clientX, e.clientY) : null;
  endDrag();
  if (!didDrag) return;
  justDragged = true;
  setTimeout(() => {
    justDragged = false;
  }, 80);
  if (!cell) return;
  const [day, hour] = cell.dataset.dropCell.split("|");
  if (source.kind === "slot") relocateSlot(source.day, source.time, Number(day), hour);
  else assignDirectorToCell(Number(day), hour, source.dirId);
}

document.addEventListener("pointerdown", startDragFrom);
document.addEventListener("mousedown", startDragFrom);
document.addEventListener("pointermove", (e) => {
  if (!drag) return;
  if (e.pointerType === "touch") e.preventDefault();
  updateDrag(e);
}, { passive: false });
document.addEventListener("mousemove", (e) => {
  if (drag) updateDrag(e);
});
document.addEventListener("pointerup", finishDrag);
document.addEventListener("mouseup", finishDrag);
document.addEventListener("pointercancel", () => {
  if (drag) endDrag();
});

if ($("#dialog-close")) $("#dialog-close").onclick = () => $("#dialog").close();

/* ===================== 改版：新增的操作 ===================== */
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const a = b.dataset.act,
    v = b.dataset.id;
  if (b.tagName === "A" && b.getAttribute("href") === "#") e.preventDefault();
  if (a === "theme") {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("xh-theme", next);
    return;
  }
  if (a === "reping-info") return modal(`<div class="dlg-head"><h2>轉人工超過 2 小時再提醒</h2><span class="pill ok">可用</span></div><p>面試者轉人工後，超過 2 小時還沒有同仁從後台聊天室回覆，系統會再推一次 LINE 給設定頁「面試者要找真人時，通知誰」選的人。每次等待只提醒一次；同仁回覆、按「已處理」，或面試者重新轉人工後，才會重新計算。</p><pre class="line-copy">【轉人工逾時提醒】\n姓名：王小明\n縣市：台中\n已等待：2 小時 5 分\n面試者轉人工後還沒有同仁回覆，請到面試後台聊天室回覆。</pre>`);
  if (a === "stat-preset") {
    ui.preset = v;
    if (v !== "custom") [statsFrom, statsTo] = presetRange(v);
    guarded(async () => {
      if (v !== "custom") await loadStats();
      render();
    });
    return;
  }
  if (a === "stat-city-pick") {
    statCity = statCity === v ? "" : v;
    const d = board.directors.find((x) => x.id === statDir);
    if (d && statCity && OFFICES[d.officeId] !== statCity) statDir = "";
    render();
    return;
  }
  if (a === "list-more") {
    ui.more = !ui.more;
    const body = $("#people-body");
    if (body) body.innerHTML = renderPeopleBody();
    if (!ui.more) $("#people")?.scrollIntoView({ block: "start" });
    return;
  }
  if (a === "list-filter") {
    ui.listFilter = v;
    ui.more = false;
    render();
    return;
  }
  if (a === "clear-pick") {
    ui.selected.clear();
    render();
    return;
  }
  if (a === "batch-pick") {
    if (!ui.selected.size) return toast("請先勾選要排的面試者。");
    return pickSlot([...ui.selected]);
  }
  if (a === "drawer-city" && drawer) {
    drawer.city = v;
    drawer.pick = null;
    drawer.all = false;
    return renderDrawer();
  }
  if (a === "drawer-pick" && drawer) {
    drawer.pick = v;
    return renderDrawer();
  }
  if (a === "drawer-more" && drawer) {
    drawer.all = !drawer.all;
    return renderDrawer();
  }
  if (a === "drawer-close") {
    drawer = null;
    $("#dialog").close();
    return;
  }
  if (a === "drawer-confirm" && drawer) {
    b.disabled = true;
    guarded(drawerConfirm);
    return;
  }
  if (a === "insert-token") {
    const ta = $("#remind-all");
    if (!ta) return;
    const s = ta.selectionStart ?? ta.value.length;
    ta.value = ta.value.slice(0, s) + v + ta.value.slice(ta.selectionEnd ?? s);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = s + v.length;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  if (a === "outcome-noshow") {
    const bk = bookings.find((x) => x.id === v) || (stats?.rows || []).find((x) => x.id === v);
    if (!outcomeReady()) return toast("未到標記要等資料庫開通。");
    guarded(async () => {
      await rpc("xinghong_set_booking_outcome", { p_booking_id: v, p_no_show: !bk?.no_show_at, p_result: null, p_note: null });
      await loadCloud();
      render();
      toast(bk?.no_show_at ? "已取消未到標記。" : "已標記未到。");
    });
    return;
  }
  if (a === "outcome-result") {
    if (!outcomeReady()) return toast("面試結果要等資料庫開通。");
    const bk = bookings.find((x) => x.id === v) || (stats?.rows || []).find((x) => x.id === v);
    modal(`<h2>面試結果</h2><form id="outcome-form" data-id="${esc(v)}"><label class="fld">結果<select class="input" name="result"><option value="">未填</option>${["錄取", "再約", "不錄取"].map((x) => `<option ${bk?.result === x ? "selected" : ""}>${x}</option>`).join("")}</select></label><label class="fld">備註<textarea class="input" name="note" maxlength="500">${esc(bk?.result_note || "")}</textarea></label><button class="btn pri">儲存</button></form>`);
    return;
  }
});
document.addEventListener("submit", (e) => {
  if (e.target.id !== "outcome-form") return;
  const f = e.target,
    data = Object.fromEntries(new FormData(f));
  guarded(async () => {
    await rpc("xinghong_set_booking_outcome", { p_booking_id: f.dataset.id, p_no_show: null, p_result: data.result || "", p_note: data.note || "" });
    await loadCloud();
    $("#dialog").close();
    render();
    toast("已存面試結果。");
  });
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "list-city") {
    ui.listCity = t.value;
    ui.more = false;
    ui.selected.clear();
    render();
    return;
  }
  if (t.id === "drawer-notify" && drawer) {
    drawer.notify = t.checked;
    return;
  }
  if (t.dataset.pick) {
    if (t.checked) ui.selected.add(t.dataset.pick);
    else ui.selected.delete(t.dataset.pick);
    render();
    return;
  }
  if (t.dataset.officeField) {
    persist(true);
    render();
  }
});
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "list-search") {
    ui.search = t.value;
    ui.more = false;
    const body = $("#people-body");
    if (body) body.innerHTML = renderPeopleBody();
    return;
  }
  if (t.id === "remind-all") {
    board.lineReminders = board.lineReminders || {};
    for (const id of Object.keys(OFFICES)) board.lineReminders[id] = t.value;
    document.querySelectorAll("[data-remind-office]").forEach((el) => (el.value = t.value));
    dirty = true;
    return;
  }
  if (t.dataset.officeField) {
    const id = t.dataset.office;
    board.officeDetails = board.officeDetails || {};
    board.officeDetails[id] = { ...(board.officeDetails[id] || {}), [t.dataset.officeField]: t.value.trim() };
  }
});
$("#dialog")?.addEventListener("close", () => {
  drawer = null;
  $("#dialog").classList.remove("drawer");
});

/* ===================== 後台名單（#staff，處長專用） =====================
 * - 入口預設隱藏；登入後 xinghong_staff_check 回傳 name === STAFF_OWNER_NAME 才顯示。
 * - 進 #staff 時再呼叫 xinghong_staff_list 確認；回 forbidden 就隱藏入口、導回預設頁。
 * - 前端判斷只是 UI，真正權限在 SQL（xinghong_staff_owner_id）。
 * - 只顯示 name／team／job_title／status／note／created_at，不顯示也不存放 username。
 */
const isStaffRoute = () => location.hash === "#staff";

function setStaffEntry() {
  const show = authed && ownerHint;
  document.querySelectorAll(".staff-entry").forEach((el) => {
    el.hidden = !show;
  });
}

function resetStaffUi() {
  clearTimeout(staffUi.timer);
  Object.assign(staffUi, { status: "idle", rows: [], error: "", q: "", results: null, searching: false, timer: 0 });
  staffUi.searchSeq += 1;
}

/** 拿掉網址的 #staff（不新增瀏覽紀錄） */
function leaveStaffHash() {
  if (!isStaffRoute()) return;
  try {
    history.replaceState(null, "", location.pathname + location.search);
  } catch {
    location.hash = "";
  }
}

/** 非處長或權限被拒：隱藏入口、回預設頁 */
function staffForbidden(msg) {
  ownerHint = false;
  setStaffEntry();
  resetStaffUi();
  leaveStaffHash();
  render();
  window.scrollTo(0, 0);
  toast(msg || "只有處長可以管理後台名單。");
}

/**
 * 呼叫後台名單 RPC。刻意不走 rpc()：
 * rpc() 遇到「找不到函式」會把整個後台切到相容模式（不帶 token），這裡只要該頁顯示「尚未啟用」即可。
 * 回傳 {ok:false, code:'missing'} 代表 SQL 未套用。
 */
async function staffRpc(name, args = {}) {
  let data;
  try {
    data = await rawRpc(name, { p_token: authToken, ...args });
  } catch (err) {
    if (isMissingFn(err)) return { ok: false, code: "missing" };
    throw err;
  }
  if (isAuthFail(data)) {
    authExpired(data.error);
    return { ok: false, code: "auth", error: data.error || "" };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, error: "資料庫回應格式不對" };
  return data;
}

/** 處理共通錯誤碼；回 true 代表已處理完（呼叫端直接結束） */
function staffHandled(r) {
  if (r?.code === "auth") return true; // authExpired 已回登入畫面
  if (r?.code === "forbidden") {
    staffForbidden(r.error);
    return true;
  }
  if (r?.code === "missing") {
    staffUi.status = "missing";
    paintStaff();
    return true;
  }
  return false;
}

const staffWhen = (t) => {
  if (!t) return "—";
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
};

function renderStaffRoute() {
  renderChrome();
  if ($("#staff-page")) return; // 已在名單頁：不重畫，避免清掉搜尋框與備註
  $("#app").innerHTML = `<section id="staff-page" class="sec">
  <div class="sec-head"><div><h1>後台名單</h1><p>誰可以用工具箱帳號登入面試後台。只有處長可以看到這一頁、加人或移除；移除後對方下次操作就會被登出。</p></div><div class="tools"><button type="button" class="btn ghost" data-act="staff-reload">重新整理</button></div></div>
  <div class="card pad" id="staff-list"></div>
  <div class="card pad" id="staff-add" hidden>
    <div class="card-h"><h2>新增</h2><small>輸入姓名或處別（至少 2 個字）搜尋工具箱帳號，只會列出啟用中、還不在名單的人。</small></div>
    <form id="staff-search-form" class="staff-search" autocomplete="off">
      <input class="input" id="staff-q" name="q" maxlength="40" placeholder="例如：王小明、中一處" value="${esc(staffUi.q)}" />
      <button type="submit" class="btn pri">搜尋</button>
    </form>
    <div id="staff-results" class="staff-results"></div>
  </div>
</section>`;
  window.scrollTo(0, 0);
  paintStaff();
  loadStaff();
}

function paintStaff() {
  const list = $("#staff-list");
  const add = $("#staff-add");
  if (!list) return;
  if (add) add.hidden = staffUi.status !== "ready";
  if (staffUi.status === "missing") {
    list.innerHTML = `<p class="hint-card">尚未啟用：資料庫尚未套用後台名單功能</p>`;
    return;
  }
  if (staffUi.status === "error") {
    list.innerHTML = `<p class="hint-card">讀取名單失敗：${esc(staffUi.error)}</p><div class="row-gap"><button type="button" class="btn" data-act="staff-reload">再試一次</button></div>`;
    return;
  }
  if (staffUi.status !== "ready") {
    list.innerHTML = `<div class="loading"><span class="f-ring"></span>正在讀取名單…</div>`;
    return;
  }
  const rows = staffUi.rows
    .map((r) => {
      const active = r.status === "active";
      const st = active ? '<span class="pill ok">啟用中</span>' : `<span class="pill bad">已停用${r.status ? "（" + esc(r.status) + "）" : ""}</span>`;
      const act = r.is_self
        ? '<span class="pill acc">本人</span>'
        : `<button type="button" class="btn danger" data-act="staff-remove" data-id="${esc(r.user_id)}">移除</button>`;
      return `<tr><td><b class="nm">${esc(r.name || "（未命名）")}</b></td><td>${esc(r.team || "—")}</td><td>${esc(r.job_title || "—")}</td><td>${st}</td><td class="staff-note">${esc(r.note || "")}</td><td>${esc(staffWhen(r.created_at))}</td><td class="acts">${act}</td></tr>`;
    })
    .join("");
  list.innerHTML = `<div class="card-h"><h2>目前名單</h2><span class="pill">${staffUi.rows.length} 人</span></div>${
    staffUi.rows.length
      ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>姓名</th><th>處別</th><th>職稱</th><th>狀態</th><th>備註</th><th>加入時間</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
      : '<p class="empty">名單是空的。</p>'
  }`;
  paintStaffResults();
}

function paintStaffResults() {
  const box = $("#staff-results");
  if (!box) return;
  if (staffUi.searching) {
    box.innerHTML = `<div class="loading" style="padding:16px"><span class="f-ring"></span>搜尋中…</div>`;
    return;
  }
  if (staffUi.results == null) {
    box.innerHTML = "";
    return;
  }
  // SQL 已排除名單內的人；前端再保險過濾一次，避免剛加入的人還留在結果裡
  const inList = new Set(staffUi.rows.map((r) => r.user_id));
  const list = staffUi.results.filter((r) => !inList.has(r.id));
  if (!list.length) {
    box.innerHTML = `<p class="empty">${staffUi.q.trim().length < 2 ? "請輸入至少 2 個字。" : "找不到符合、且還不在名單的啟用帳號。"}</p>`;
    return;
  }
  const rows = list
    .map(
      (r) =>
        `<tr><td><b class="nm">${esc(r.name || "（未命名）")}</b></td><td>${esc(r.team || "—")}</td><td>${esc(r.job_title || "—")}</td><td><input class="input" data-staff-note="${esc(r.id)}" maxlength="200" placeholder="備註（選填）" /></td><td class="acts"><button type="button" class="btn pri" data-act="staff-add" data-id="${esc(r.id)}">加入</button></td></tr>`,
    )
    .join("");
  box.innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>姓名</th><th>處別</th><th>職稱</th><th>備註</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>${
    staffUi.results.length >= 20 ? '<p class="muted sm">最多顯示 20 筆，請輸入更完整的姓名或處別。</p>' : ""
  }`;
}

async function loadStaff() {
  staffUi.status = "loading";
  paintStaff();
  try {
    const r = await staffRpc("xinghong_staff_list");
    if (staffHandled(r)) return;
    if (!r.ok) {
      staffUi.status = "error";
      staffUi.error = r.error || "無法讀取名單";
    } else {
      staffUi.rows = Array.isArray(r.rows) ? r.rows : [];
      staffUi.status = "ready";
    }
  } catch (err) {
    staffUi.status = "error";
    staffUi.error = rpcError(err);
  }
  paintStaff();
}

async function searchStaff(raw) {
  clearTimeout(staffUi.timer);
  const q = String(raw ?? "").trim().slice(0, 40);
  staffUi.q = q;
  const seq = ++staffUi.searchSeq;
  if (q.length < 2) {
    staffUi.searching = false;
    staffUi.results = q ? [] : null;
    paintStaffResults();
    return;
  }
  staffUi.searching = true;
  paintStaffResults();
  try {
    const r = await staffRpc("xinghong_staff_search", { p_q: q });
    if (seq !== staffUi.searchSeq) return; // 已有更新的搜尋
    staffUi.searching = false;
    if (staffHandled(r)) return;
    if (!r.ok) {
      staffUi.results = null;
      paintStaffResults();
      toast("搜尋失敗：" + (r.error || "請稍後再試"));
      return;
    }
    // 只取需要的欄位（即使資料庫多回了什麼也不存）
    staffUi.results = (Array.isArray(r.rows) ? r.rows : []).map((x) => ({ id: x.id, name: x.name, team: x.team, job_title: x.job_title }));
    paintStaffResults();
  } catch (err) {
    if (seq !== staffUi.searchSeq) return;
    staffUi.searching = false;
    staffUi.results = null;
    paintStaffResults();
    toast("搜尋失敗：" + rpcError(err));
  }
}

async function addStaff(id, btn) {
  const person = (staffUi.results || []).find((x) => x.id === id);
  if (!person) return;
  if (staffUi.rows.some((r) => r.user_id === id)) {
    toast(`${person.name || "這位"} 已在名單內。`);
    return;
  }
  const noteEl = [...document.querySelectorAll("[data-staff-note]")].find((el) => el.dataset.staffNote === id);
  const note = String(noteEl?.value || "").trim().slice(0, 200);
  if (btn) btn.disabled = true;
  try {
    const r = await staffRpc("xinghong_staff_add", { p_user_id: id, p_note: note || null });
    if (staffHandled(r)) return;
    if (!r.ok) {
      toast("加入失敗：" + (r.error || "請稍後再試"));
      return;
    }
    toast(r.already ? `${person.name || "這位"} 已在名單內。` : `已把 ${person.name || "這位"} 加入後台名單。`);
    staffUi.results = (staffUi.results || []).filter((x) => x.id !== id);
    await loadStaff();
  } catch (err) {
    toast("加入失敗：" + rpcError(err));
  } finally {
    if (btn && btn.isConnected) btn.disabled = false;
  }
}

async function removeStaff(id, btn) {
  const person = staffUi.rows.find((r) => r.user_id === id);
  if (!person || person.is_self) return;
  const name = person.name || "這位";
  if (!window.confirm(`確定把「${name}」移出後台名單？\n移除後對方就不能再用面試後台。`)) return;
  if (btn) btn.disabled = true;
  try {
    const r = await staffRpc("xinghong_staff_remove", { p_user_id: id });
    if (staffHandled(r)) return;
    if (!r.ok) {
      toast("移除失敗：" + (r.error || "請稍後再試"));
      return;
    }
    toast(r.removed ? `已把 ${name} 移出後台名單。` : `${name} 原本就不在名單內。`);
    await loadStaff();
  } catch (err) {
    toast("移除失敗：" + rpcError(err));
  } finally {
    if (btn && btn.isConnected) btn.disabled = false;
  }
}

window.addEventListener("hashchange", () => {
  if (!authed) return;
  if (isStaffRoute()) {
    if (!ownerHint) {
      // 非處長直接輸入 #staff：導回預設頁
      leaveStaffHash();
      if ($("#staff-page")) render();
      return;
    }
    render();
    return;
  }
  // 從名單頁回到其他區塊：重畫主畫面後捲到對應錨點
  if ($("#staff-page")) {
    render();
    const id = decodeURIComponent(location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
    else window.scrollTo(0, 0);
  }
});
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-act^='staff-']");
  if (!b || !$("#staff-page")?.contains(b)) return;
  const a = b.dataset.act;
  if (a === "staff-reload") return void loadStaff();
  if (a === "staff-add") return void addStaff(b.dataset.id, b);
  if (a === "staff-remove") return void removeStaff(b.dataset.id, b);
});
document.addEventListener(
  "submit",
  (e) => {
    if (e.target?.id !== "staff-search-form") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    searchStaff(e.target.q?.value);
  },
  true,
);
document.addEventListener("input", (e) => {
  if (e.target?.id !== "staff-q") return;
  // 簡單 debounce：停止輸入 450ms 後自動搜尋
  clearTimeout(staffUi.timer);
  const value = e.target.value;
  staffUi.timer = setTimeout(() => searchStaff(value), 450);
});

/* ===================== 登入畫面 ===================== */
function readAuth() {
  try {
    const s = JSON.parse(sessionStorage.getItem(AUTH_KEY) || "null");
    return s && typeof s.token === "string" && s.token ? s : null;
  } catch {
    return null;
  }
}
function saveAuth() {
  try {
    sessionStorage.setItem(AUTH_KEY, JSON.stringify({ token: authToken, name: authName }));
  } catch {}
}
function clearAuth() {
  authToken = "";
  authName = "";
  authed = false;
  chatThreads = [];
  chatMessages = [];
  chatUserId = "";
  if (chatPoll) {
    clearInterval(chatPoll);
    chatPoll = 0;
  }
  ownerHint = false;
  resetStaffUi();
  try {
    sessionStorage.removeItem(AUTH_KEY);
  } catch {}
}
function setAuthChrome() {
  document.documentElement.classList.toggle("auth-locked", !authed);
  const out = $("#logout-btn");
  if (out) {
    out.hidden = !authed;
    out.title = authName ? "登出（" + authName + "）" : "登出";
  }
  setStaffEntry();
}
function showLogin(msg = "") {
  authed = false;
  cloudReady = false;
  setAuthChrome();
  if ($("#dialog")?.open) $("#dialog").close();
  const chips = $("#head-chips");
  if (chips) chips.innerHTML = "";
  $("#app").innerHTML = `<section class="card pad login-card">
    <h2>登入面試後台</h2>
    <p class="login-hint">請用工具箱帳號登入</p>
    <form id="login-form" autocomplete="on">
      <label class="fld">帳號<input name="username" autocomplete="username" required /></label>
      <label class="fld">密碼<input name="password" type="password" autocomplete="current-password" required /></label>
      <p class="login-msg" role="alert">${esc(msg)}</p>
      <button type="submit" class="btn pri w100">登入</button>
    </form>
  </section>`;
  $("#login-form input[name=username]")?.focus();
}
/** 回 {ok:true} / {ok:false, error}；xinghong_staff_check 不存在（SQL 未套用）時視同有權限 */
async function checkStaff(token, { restored = false } = {}) {
  try {
    const r = await rawRpc("xinghong_staff_check", { p_token: token });
    // owner：只有 staff_check 回傳的姓名是處長才顯示「後台名單」入口（只是 UI，權限在 SQL）
    if (r?.ok) return { ok: true, name: r.name || "", owner: r.name === STAFF_OWNER_NAME };
    return { ok: false, error: r?.error || "沒有面試後台權限" };
  } catch (err) {
    if (!isMissingFn(err)) throw err;
    console.info("[面試後台] 相容模式：資料庫尚未套用登入權限（找不到 xinghong_staff_check），工具箱登入成功即視為有權限。");
    if (restored) {
      // 從 sessionStorage 還原時，至少確認工具箱 token 還有效
      const me = await rawRpc("toolbox_me", { p_token: token });
      if (!me?.ok) return { ok: false, error: me?.error || "登入已失效" };
      return { ok: true, name: me.user?.name || "" };
    }
    return { ok: true, name: "" };
  }
}
function startApp() {
  authed = true;
  setAuthChrome();
  try {
    render();
    loadCloud()
      .then(() => refreshChat(true))
      .then(() => {
        if (chatUserId) {
          chatForceBottom = true;
          chatStickBottom = true;
        }
        render();
        scrollChatPane();
        startChatPoll();
      })
      .catch((err) => toast("讀取雲端失敗：" + rpcError(err)));
  } catch (err) {
    toast("畫面載入失敗，請按 Ctrl+F5：" + rpcError(err));
  }
}
function authExpired(msg) {
  if (!authed && !authToken) return;
  clearAuth();
  showLogin((msg || "請先登入面試後台") + "，請重新登入。");
}
async function doLogin(form) {
  const btn = form.querySelector("button[type=submit]");
  const msgEl = form.querySelector(".login-msg");
  const username = String(form.username.value || "").trim();
  const password = String(form.password.value || "");
  if (btn) btn.disabled = true;
  if (msgEl) msgEl.textContent = "登入中…";
  try {
    const data = await rawRpc("toolbox_enter", { p_username: username, p_password: password });
    if (!data?.ok || !data.token) throw new Error(data?.error || "無法登入");
    form.password.value = "";
    const check = await checkStaff(data.token);
    if (!check.ok) {
      rawRpc("toolbox_logout", { p_token: data.token }).catch(() => {});
      clearAuth();
      if (msgEl) msgEl.textContent = "沒有面試後台權限，請洽處長";
      return;
    }
    authToken = data.token;
    authName = check.name || data.user?.name || "";
    ownerHint = !!check.owner;
    saveAuth();
    startApp();
  } catch (err) {
    if (msgEl) msgEl.textContent = rpcError(err) || "無法登入";
  } finally {
    if (btn) btn.disabled = false;
  }
}
async function doLogout() {
  const token = authToken;
  clearAuth();
  showLogin("已登出");
  if (token) rawRpc("toolbox_logout", { p_token: token }).catch(() => {});
}
document.addEventListener(
  "submit",
  (e) => {
    if (e.target?.id !== "login-form") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    doLogin(e.target);
  },
  true,
);
document.addEventListener("click", (e) => {
  if (e.target.closest?.("#logout-btn")) doLogout();
});

async function boot() {
  const saved = readAuth();
  if (!saved) return showLogin();
  authToken = saved.token;
  authName = saved.name || "";
  try {
    const check = await checkStaff(saved.token, { restored: true });
    if (!check.ok) {
      clearAuth();
      return showLogin("登入已失效或沒有權限，請重新登入。");
    }
    if (check.name) authName = check.name;
    ownerHint = !!check.owner;
    saveAuth();
    startApp();
  } catch (err) {
    // 網路錯誤：保留 token，讓使用者重新整理再試
    $("#app").innerHTML = `<p class="hint-card">連線失敗，請重新整理：${esc(rpcError(err))}</p>`;
  }
}
boot();
