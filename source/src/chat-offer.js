const WEATHER = "(如遇到國定假/颱風假會暫停面試，請再主動來訊預約)";
const ARRIVAL_RESUME =
  "告知面試會先填寫履歷(請自備原子筆)，再由主管面試，如人數較多將採用團體面試。";

export const OFFICES = {
  taichung: {
    id: "taichung",
    city: "台中",
    label: "台中分公司",
    address: "台中市北屯區文心路四段698號6樓之1",
    arrival: "來請直接上電梯六樓進辦公室，" + ARRIVAL_RESUME,
    weather: WEATHER,
  },
  changhua: {
    id: "changhua",
    city: "彰化",
    label: "彰化分公司",
    address: "彰化市華山路37號11樓之4",
    arrival: "來請直接上電梯11樓進辦公室，" + ARRIVAL_RESUME,
    weather: WEATHER,
  },
  chiayi: {
    id: "chiayi",
    city: "嘉義",
    label: "嘉義分公司",
    address: "嘉義市西區上海路175號2樓",
    arrival: "來請直接上走樓梯2樓右轉進辦公室，" + ARRIVAL_RESUME,
    weather: WEATHER,
  },
  hsinchu: {
    id: "hsinchu",
    city: "新竹",
    label: "新竹分公司",
    address: "新竹縣竹北市光明五街342號2樓",
    arrival: "來請直接上電梯二樓進辦公室，" + ARRIVAL_RESUME,
    weather: WEATHER,
  },
  nantou: {
    id: "nantou",
    city: "南投",
    label: "南投",
    address: "南投面試地點請依招募同仁通知",
    arrival: "目前南投面試地點請依招募同仁通知。之後可在南投辦公。",
    weather: WEATHER,
  },
  taoyuan: {
    id: "taoyuan",
    city: "桃園",
    label: "桃園分公司",
    address: "桃園面試地點請依招募同仁通知",
    arrival: "目前桃園面試地點請依招募同仁通知。",
    weather: WEATHER,
  },
};

export const TAICHUNG_OFFICE = OFFICES.taichung;
export const CITIES = ["新竹", "桃園", "台中", "彰化", "嘉義", "南投"];
export const JOBS = ["社宅顧問", "儲備主管"];

function cleanLineText(text) {
  return String(text || "").replace(/[\s\u200b\u200c\u200d\ufeff]/g, "");
}

export function parseJob(text) {
  const t = cleanLineText(text);
  if (JOBS.includes(t)) return t;
  if (/^[1１]$/.test(t)) return JOBS[0];
  if (/^[2２]$/.test(t)) return JOBS[1];
  return "";
}
export const CITY_TO_OFFICE = {
  新竹: "hsinchu",
  桃園: "taoyuan",
  台中: "taichung",
  彰化: "changhua",
  嘉義: "chiayi",
  南投: "nantou",
};

export const DEFAULT_TAICHUNG_WEEK = {
  1: ["11:00-13:00", "14:00-16:00"],
  2: ["11:00-13:00", "14:00-16:00", "16:00-18:00"],
  3: ["14:00-16:00", "16:00-18:00"],
  4: ["11:00-13:00", "14:00-16:00", "16:00-18:00"],
  5: ["14:00-16:00", "16:00-18:00"],
};

export const DEFAULT_CITY_WEEKS = {
  taichung: DEFAULT_TAICHUNG_WEEK,
  changhua: { 4: ["14:00-16:00"] },
  chiayi: { 3: ["16:00-18:00"], 4: ["16:00-18:00"] },
  hsinchu: { 2: ["14:00-16:00"], 4: ["14:00-16:00"] },
  taoyuan: {},
  nantou: {},
};

export const DEFAULT_CITY_RULES = [
  { officeId: "taichung", pool: "general", capacity: 5, isoWeekdays: DEFAULT_TAICHUNG_WEEK },
  { officeId: "hsinchu", pool: "general", capacity: 5, isoWeekdays: DEFAULT_CITY_WEEKS.hsinchu },
  { officeId: "taoyuan", pool: "general", capacity: 5, isoWeekdays: DEFAULT_CITY_WEEKS.taoyuan },
  { officeId: "changhua", pool: "general", capacity: 5, isoWeekdays: DEFAULT_CITY_WEEKS.changhua },
  { officeId: "chiayi", pool: "general", capacity: 5, isoWeekdays: DEFAULT_CITY_WEEKS.chiayi },
  { officeId: "nantou", pool: "general", capacity: 5, isoWeekdays: DEFAULT_CITY_WEEKS.nantou },
];

export function officeForCity(city) {
  return OFFICES[CITY_TO_OFFICE[city]] || OFFICES.taichung;
}

export function cityOfOffice(officeId) {
  const id = String(officeId || "").replace(/-extra-.*$/, "");
  return Object.values(OFFICES).find((o) => o.id === id)?.city || "";
}

export function applyOfficeDetails(office, schedule) {
  const base = office || TAICHUNG_OFFICE;
  const extra = schedule?.officeDetails?.[base.id] || {};
  return {
    ...base,
    label: String(extra.label || base.label || ""),
    address: String(extra.address || base.address || ""),
    arrival: String(extra.arrival || base.arrival || ""),
  };
}

export function extraOfficesOf(city, schedule) {
  const base = officeForCity(city);
  const extras = schedule?.officeDetails?.[base.id]?.extras;
  if (!Array.isArray(extras)) return [];
  return extras
    .filter((item) => String(item?.address || "").trim())
    .map((item, i) => ({
      id: String(item.id || base.id + "-extra-" + (i + 1)),
      city: base.city,
      label: String(item.label || base.city + "第二辦公室").trim() || base.city + "第二辦公室",
      address: String(item.address).trim(),
      arrival: String(item.arrival || "").trim() || applyOfficeDetails(base, schedule).arrival,
      weather: base.weather,
      parentId: base.id,
    }));
}

export function officesForCity(city, schedule) {
  return [applyOfficeDetails(officeForCity(city), schedule), ...extraOfficesOf(city, schedule)];
}

export function resolveOffice(city, schedule, officeId) {
  const list = officesForCity(city, schedule);
  return list.find((item) => item.id === officeId) || list[0];
}

export function slotDirectorId(schedule, officeId, day, start) {
  return schedule?.assignments?.[`${officeId}|general|${day}|${start}`] || "";
}

export function officeOfDirector(city, schedule, directorId) {
  return resolveOffice(city, schedule, directorById(schedule, directorId)?.branchId || "");
}

export function officeForSlot(city, schedule, date, start, directorId = "") {
  const base = officeForCity(city);
  const id = directorId || (date && start ? slotDirectorId(schedule, base.id, weekday(date), start) : "");
  return officeOfDirector(city, schedule, id);
}

export function slotPlaceLabeler(city, schedule) {
  if (officesForCity(city, schedule).length < 2) return null;
  const base = officeForCity(city);
  return (day, start) => {
    const directorId = slotDirectorId(schedule, base.id, day, start);
    const place = officeOfDirector(city, schedule, directorId).label;
    const name = String(directorById(schedule, directorId)?.name || "").trim();
    return name ? `${place}-${name}` : place;
  };
}

export function composeAskNantouInterview() {
  return [
    "南投應徵可以到台中或彰化面試，之後可在南投辦公。",
    "請問您方便到哪裡面試？",
    "請回：1 台中，或 2 彰化。",
  ].join("\n");
}

export function parseNantouInterview(text) {
  const t = cleanLineText(text);
  if (t === "台中" || t === "1" || t === "１") return "台中";
  if (t === "彰化" || t === "2" || t === "２") return "彰化";
  return "";
}

export function looksLikeStaffQuestion(text) {
  const t = cleanLineText(text);
  if (t.length < 4) return false;
  if (CITIES.includes(t) || parseJob(t)) return false;
  if (/禮拜|星期|[週周][一二三四五六日1-7]|上午|下午|晚上|預約|時段|取消/.test(t)) return false;
  return /[嗎呢]|請問|想問|想了解|怎麼|如何|有問題|詢問|可以問/.test(t);
}

export function composeAskCity() {
  return "請問您要在哪個縣市面試？\n請回：" + CITIES.slice(0, -1).join("、") + "或" + CITIES.at(-1) + "。";
}

export function composeAskName() {
  return "請回覆您的真實姓名，方便主管聯絡。";
}

export function composeAskPhone() {
  return "請回覆您的手機號碼，例如：0912345678。";
}

export function composeAskJob() {
  return "請問您要應徵哪個職位？\n請回：1 社宅顧問，或 2 儲備主管。";
}

export function composeAskProfile(gap) {
  if (gap === "phone") return composeAskPhone();
  if (gap === "job") return composeAskJob();
  if (gap === "name") return composeAskName();
  return "";
}

export function normalizePhone(text) {
  const digits = String(text || "").replace(/\D/g, "");
  if (/^09\d{8}$/.test(digits)) return digits;
  if (/^8869\d{8}$/.test(digits)) return "0" + digits.slice(3);
  return "";
}

export function looksLikePersonName(text) {
  const t = String(text || "").replace(/\s+/g, "");
  if (t.length < 2 || t.length > 20) return false;
  if (CITIES.includes(t) || parseJob(t)) return false;
  if (/預約|面試|取消|聯絡|常見|綁定|工作內容|薪資|工時|禮拜|星期|[週周][一二三四五六日1-7]|上午|下午|晚上|可以|下個?[週周]/.test(t)) return false;
  if (YES_REPLY.test(t) || looksLikeCourtesy(t)) return false;
  if (normalizePhone(t)) return false;
  if (/[A-Za-z0-9]{8,}/.test(t)) return false;
  return true;
}

export function nextProfileGap(profile = {}) {
  const p = profile || {};
  if (p.profileOk) return "";
  if (!p.namePicked) return "name";
  if (!normalizePhone(p.phone)) return "phone";
  return "";
}

export function classifyBindText(text) {
  const t = String(text || "").replace(/\s+/g, "");
  const bind = t.match(/^(?:綁定主管|綁定)(\d{6})$/);
  if (bind) return { kind: "bind", code: bind[1] };
  if (/^(解除綁定|取消綁定)$/.test(t)) return { kind: "unbind" };
  return null;
}

export function directorById(schedule, id) {
  return (schedule?.directors || []).find((d) => d.id === id) || null;
}

export function extractCity(text) {
  const t = String(text || "").replace(/\s+/g, "");
  const hits = CITIES.filter((city) => t.includes(city));
  return hits.length === 1 ? hits[0] : "";
}

export function hasBookableSlots(isoWeekdays) {
  for (let day = 1; day <= 7; day++) {
    if (slotsOf(isoWeekdays, day).length) return true;
  }
  return false;
}

export function ruleForCity(schedule, city) {
  const officeId = officeForCity(city).id;
  const found = (schedule?.rules || []).find((r) => r.officeId === officeId);
  if (found) return found;
  return DEFAULT_CITY_RULES.find((r) => r.officeId === officeId) || DEFAULT_CITY_RULES[0];
}

const DAY_ZH = ["", "一", "二", "三", "四", "五", "六", "日"];
const ZH_DAY = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7 };
const ZH_NUM = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  兩: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

export function addDays(ymd, n) {
  const [y, m, d] = String(ymd).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function weekday(ymd) {
  return new Date(`${ymd}T12:00:00+08:00`).getUTCDay() || 7;
}

export function shortDate(ymd) {
  const [, m, d] = String(ymd).split("-");
  return Number(m) + "/" + Number(d);
}

export function parseSlotTime(value) {
  const s = String(value || "").trim();
  const m = s.match(
    /^(([01]\d|2[0-3]):[0-5]\d)(?:\s*[-–~到至]\s*(([01]\d|2[0-3]):[0-5]\d))?$/,
  );
  if (!m) return null;
  return { start: m[1], end: m[3] || addMinutes(m[1], 120) };
}

export function addMinutes(hhmm, minutes) {
  const [h, m] = String(hhmm).split(":").map(Number);
  const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return (
    String(Math.floor(t / 60)).padStart(2, "0") +
    ":" +
    String(t % 60).padStart(2, "0")
  );
}

export function isClosedDate(scheduleOrDates, date) {
  const list = Array.isArray(scheduleOrDates)
    ? scheduleOrDates
    : scheduleOrDates?.closedDates || [];
  return Boolean(date) && list.map(String).includes(String(date));
}

export const DEFAULT_BOOKING_HORIZON_DAYS = 42;

export function bookingHorizonDays(schedule) {
  const raw = Number(schedule && !Array.isArray(schedule) ? schedule.horizonDaysIncludingToday : NaN);
  const days = Number.isFinite(raw) && raw > 14 ? Math.floor(raw) : DEFAULT_BOOKING_HORIZON_DAYS;
  return Math.min(90, Math.max(28, days));
}

export function isBookable(date, start, today, nowHm, closedDates, horizonDays) {
  if (!date || !start || !today) return false;
  if (date < today) return false;
  const rawHorizon = Number(horizonDays);
  const horizon =
    Number.isFinite(rawHorizon) && rawHorizon >= 1 ? Math.floor(rawHorizon) : bookingHorizonDays(closedDates);
  if (date > addDays(today, horizon - 1)) return false;
  if (isClosedDate(closedDates, date)) return false;
  if (date === today && nowHm && nowHm >= addMinutes(start, -60)) return false;
  return true;
}

export function isActiveBooking(booking, today, nowHm = "00:00") {
  if (!booking) return false;
  const date = String(booking.interview_date || booking.date || "").slice(0, 10);
  const start = String(booking.start_time || booking.start || "").slice(0, 5);
  if (!date || !today) return false;
  if (date > today) return true;
  if (date < today) return false;
  if (!start) return true;
  return !nowHm || nowHm < start;
}

export function zhClock(hhmm) {
  const [h, m] = String(hhmm).split(":").map(Number);
  const min = m ? m + "分" : "";
  if (h === 0) return "上午12點" + min;
  if (h < 12) return "上午" + h + "點" + min;
  if (h === 12) return "中午12點" + min;
  return "下午" + (h - 12) + "點" + min;
}

function slotsOf(isoWeekdays, day) {
  const raw = isoWeekdays?.[day] || isoWeekdays?.[String(day)] || [];
  return raw.map(parseSlotTime).filter(Boolean);
}

function compactClocks(labels) {
  if (!labels.length) return "";
  const rest = labels.slice(1).map((label) => label.replace(/^(上午|下午|中午)/, ""));
  if (!rest.length) return labels[0];
  if (rest.length === 1) return labels[0] + "或" + rest[0];
  return labels[0] + "、" + rest.slice(0, -1).join("、") + "或" + rest.at(-1);
}

function formatDayTimes(starts, day, placeOf) {
  const label = (t) => zhClock(t) + (placeOf ? `(${placeOf(day, t)})` : "");
  const morning = starts.filter((t) => t < "12:00").map(label);
  const afternoon = starts.filter((t) => t >= "12:00").map(label);
  const parts = [];
  if (morning.length) parts.push(compactClocks(morning));
  if (afternoon.length) parts.push(compactClocks(afternoon));
  return parts.join("、");
}

export function composeOffer(isoWeekdays = DEFAULT_TAICHUNG_WEEK, office = TAICHUNG_OFFICE, placeOf = null) {
  const lines = ["您好，", "跟您約"];
  for (let day = 1; day <= 7; day++) {
    const starts = slotsOf(isoWeekdays, day).map((s) => s.start);
    if (!starts.length) continue;
    lines.push(`禮拜${DAY_ZH[day]}，${formatDayTimes(starts, day, placeOf)}`);
  }
  lines.push("");
  lines.push(office.weather);
  lines.push("");
  lines.push("請問您哪個時段可以來面試呢?");
  return lines.join("\n");
}

export function composeConfirm(office = TAICHUNG_OFFICE, slot = null) {
  const when =
    slot?.date && slot?.start
      ? `好的，已幫您預約 ${shortDate(slot.date)}（禮拜${DAY_ZH[weekday(slot.date)]}）${zhClock(slot.start)}。`
      : "好的，提供您面試地點:";
  return [when, office.address, "", office.arrival, office.weather].join("\n");
}

export const DEFAULT_REMINDER_TEMPLATE = [
  "您好，提醒您明天（{{date}}）{{time}}面試。",
  "地點：{{address}}",
  "",
  "{{arrival}}",
  "{{weather}}",
].join("\n");

export function reminderTemplateFor(schedule, officeId) {
  const id = String(officeId || "taichung").replace(/-extra-.*$/, "") || "taichung";
  const custom = schedule?.lineReminders?.[id] || schedule?.lineReminders?.[officeId] || "";
  return String(custom || "").trim() || DEFAULT_REMINDER_TEMPLATE;
}

export function composeReminder(date, start, office = TAICHUNG_OFFICE, template = "") {
  const vars = {
    date: shortDate(date),
    time: zhClock(start),
    address: office?.address || "",
    arrival: office?.arrival || "",
    weather: office?.weather || WEATHER,
  };
  const raw = String(template || "").trim() || DEFAULT_REMINDER_TEMPLATE;
  return raw.replace(/\{\{(date|time|address|arrival|weather)\}\}/g, (_, key) => vars[key] ?? "");
}

/** Staff-arranged interview. Same fields the bot already sends after a LINE booking. */
export function composeInterviewNotice({ date, start, end, office = TAICHUNG_OFFICE, directorLabel = "" } = {}) {
  const when =
    date && start
      ? `${shortDate(date)}（禮拜${DAY_ZH[weekday(date)]}）${zhClock(start)}${end ? "到" + zhClock(end) : ""}`
      : "";
  return [
    "您好，已為您安排面試。",
    when ? `時間：${when}` : "",
    office?.address ? `地點：${office.address}` : "",
    directorLabel ? `面試主管：${directorLabel}` : "",
    office?.arrival || "",
    office?.weather || "",
    "若要改時間，請回「聯絡同仁」。",
  ]
    .filter(Boolean)
    .join("\n");
}

export function looksLikeOfferRequest(text) {
  const t = String(text || "").replace(/\s+/g, "");
  if (!t) return true;
  return /您好|哈囉|你好|預約|面試|時段|請問|想約|可以面試/.test(t);
}

const COURTESY_REPLY =
  /^(感謝|謝謝|謝謝你|謝謝您|感謝你|感謝您|感恩|謝啦|thanks|thankyou|thx|3q|收到|了解|瞭解|知道了|沒問題|嗯+|恩+|哦+|喔+|好的?|好喔|好哦|掰掰|拜拜|再見|辛苦了|麻煩了|ok|okay)$/i;

export function looksLikeCourtesy(text) {
  return COURTESY_REPLY.test(cleanLineText(text).replace(/[!！。.～~]+$/, ""));
}

export function looksLikeTimeAttempt(text) {
  const t = cleanLineText(text);
  return /禮拜|星期|[週周]|今天|明天|後天|上午|下午|晚上|點|時段|\d{1,2}:\d{2}/.test(t);
}

export function looksLikeForeignApplicant(text) {
  const t = cleanLineText(text);
  if (!t || looksLikeCourtesy(t)) return false;
  if (/外籍|外國人|外國籍|foreigner|foreign national|不是台灣|非本國|居留證|工作許可/i.test(t)) return true;
  const letters = (t.match(/[A-Za-z]/g) || []).length;
  const cjk = (t.match(/[\u4e00-\u9fff]/g) || []).length;
  return letters >= 4 && letters > cjk;
}

function parseZhInt(s) {
  const raw = String(s || "").trim();
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === "十") return 10;
  if (raw.startsWith("十")) return 10 + (ZH_NUM[raw[1]] || 0);
  if (raw.endsWith("十") && raw.length === 2) return (ZH_NUM[raw[0]] || 0) * 10;
  if (raw.includes("十")) {
    const [a, b] = raw.split("十");
    return (ZH_NUM[a] || 0) * 10 + (ZH_NUM[b] || 0);
  }
  if (raw.length === 1 && raw in ZH_NUM) return ZH_NUM[raw];
  return null;
}

function hourToStart(hour, period) {
  if (hour == null || hour < 0 || hour > 23) return null;
  if (period === "am") {
    if (hour === 12) return "00:00";
    return String(hour).padStart(2, "0") + ":00";
  }
  if (period === "pm") {
    if (hour === 12) return "12:00";
    if (hour < 12) return String(hour + 12).padStart(2, "0") + ":00";
    return String(hour).padStart(2, "0") + ":00";
  }
  if (hour <= 9) return String(hour + 12).padStart(2, "0") + ":00";
  return String(hour).padStart(2, "0") + ":00";
}

function upcomingDate(isoDay, today, start, nowHm, closedDates) {
  let delta = isoDay - weekday(today);
  if (delta < 0) delta += 7;
  let date = addDays(today, delta);
  for (let i = 0; i < 3; i++) {
    if (isBookable(date, start, today, nowHm, closedDates)) return date;
    date = addDays(date, 7);
  }
  return date;
}

function nextWeekDate(isoDay, today) {
  return addDays(today, 7 - weekday(today) + isoDay);
}

const YES_REPLY = /^(可以|可|好|好的|好喔|好唷|ok|okay|沒問題|行|可以的|可以喔|可以唷|可以呀|可以啊|確定)$/i;
const NEXT_WEEK_REPLY = /^(預約)?下個?(周|週|禮拜|星期)(的)?(可以|好)?$/;

export function parseQuickReply(text, { today, nowHm = "00:00", isoWeekdays = {}, closedDates } = {}) {
  if (!today) return null;
  const slots = [];
  for (let day = 1; day <= 7; day++) {
    for (const s of slotsOf(isoWeekdays, day)) slots.push({ ...s, day });
  }
  if (slots.length !== 1) return null;
  const [slot] = slots;
  const t = cleanLineText(text).replace(/[!！。.～~]+$/, "");
  let date = null;
  if (YES_REPLY.test(t)) date = upcomingDate(slot.day, today, slot.start, nowHm, closedDates);
  else if (NEXT_WEEK_REPLY.test(t)) date = nextWeekDate(slot.day, today);
  if (!date || (YES_REPLY.test(t) && !isBookable(date, slot.start, today, nowHm, closedDates))) return null;
  if (NEXT_WEEK_REPLY.test(t) && isClosedDate(closedDates, date)) return null;
  return {
    ok: true,
    isoDay: slot.day,
    date,
    start: slot.start,
    end: slot.end,
    label: `禮拜${DAY_ZH[slot.day]} ${zhClock(slot.start)}`,
  };
}

function matchSlot(slots, wanted) {
  const exact = slots.find((s) => s.start === wanted);
  if (exact) return exact;
  if (!wanted.endsWith(":00")) return null;
  const hour = wanted.slice(0, 2);
  const sameHour = slots.filter((s) => s.start.startsWith(hour + ":"));
  if (sameHour.length === 1) return sameHour[0];
  return null;
}

export function parseTimeReply(
  text,
  {
    today,
    nowHm = "00:00",
    isoWeekdays = DEFAULT_TAICHUNG_WEEK,
    closedDates,
  } = {},
) {
  const raw = String(text || "")
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/：/g, ":")
    .replace(/\s+/g, "");
  if (!today) return { ok: false, reason: "NO_TIME" };

  let isoDay = null;
  if (/今天|今日/.test(raw)) isoDay = weekday(today);
  else if (/明天|明日/.test(raw)) isoDay = weekday(addDays(today, 1));
  else if (/後天/.test(raw)) isoDay = weekday(addDays(today, 2));
  else {
    const dayHit = raw.match(/(?:禮拜|星期|週|周)([一二三四五六日天1-7])/);
    if (dayHit) isoDay = ZH_DAY[dayHit[1]];
  }

  let period = null;
  if (/早上|上午|am/i.test(raw)) period = "am";
  else if (/下午|晚上|pm/i.test(raw)) period = "pm";

  const timeText = raw.replace(/(?:禮拜|星期|週|周)[一二三四五六日天1-7]/, "");
  let hour = null;
  let minute = 0;
  const clock = timeText.match(/(\d{1,2}):(\d{2})/);
  let wanted = null;
  const withMinute = (start) => (start ? start.slice(0, 3) + String(minute).padStart(2, "0") : null);
  if (clock) {
    let h = Number(clock[1]);
    if (period === "pm" && h < 12) h += 12;
    wanted = String(h).padStart(2, "0") + ":" + clock[2];
  } else {
    const point =
      timeText.match(/([0-9一二三四五六七八九十兩]{1,3})[點点時](半|[0-9一二三四五六七八九十]{1,3}分?)?/) ||
      timeText.match(/(\d{1,2})(?:am|pm)/i);
    if (point) {
      hour = parseZhInt(point[1]);
      const tail = point[2] || "";
      minute = tail === "半" ? 30 : tail ? parseZhInt(tail.replace("分", "")) : 0;
    }
    wanted = minute != null && minute < 60 ? withMinute(hourToStart(hour, period)) : null;
  }

  if (isoDay == null || !wanted) return { ok: false, reason: "NO_TIME" };

  const slots = slotsOf(isoWeekdays, isoDay);
  if (!slots.length) return { ok: false, reason: "NO_SLOT" };

  let slot = matchSlot(slots, wanted);
  if (!slot && !period && hour != null && hour <= 9) {
    slot = matchSlot(slots, withMinute(hourToStart(hour, "am")));
  }
  if (!slot) return { ok: false, reason: "NO_SLOT" };

  const date = /下個?(?:禮拜|星期|週|周)/.test(raw)
    ? nextWeekDate(isoDay, today)
    : upcomingDate(isoDay, today, slot.start, nowHm, closedDates);
  if (!isBookable(date, slot.start, today, nowHm, closedDates) && /下個?(?:禮拜|星期|週|周)/.test(raw)) {
    return { ok: false, reason: "CLOSED" };
  }
  if (!isBookable(date, slot.start, today, nowHm, closedDates)) {
    const next = upcomingDate(isoDay, today, slot.start, nowHm, closedDates);
    if (!isBookable(next, slot.start, today, nowHm, closedDates)) return { ok: false, reason: "CLOSED" };
    return {
      ok: true,
      isoDay,
      date: next,
      start: slot.start,
      end: slot.end,
      label: `禮拜${DAY_ZH[isoDay]} ${zhClock(slot.start)}`,
    };
  }
  return {
    ok: true,
    isoDay,
    date,
    start: slot.start,
    end: slot.end,
    label: `禮拜${DAY_ZH[isoDay]} ${zhClock(slot.start)}`,
  };
}

export function unclearTimeHelp() {
  return "抱歉，沒有對到可預約的時段。請直接回覆例如：禮拜一下午2點，謝謝。";
}

export function alreadyBookedText(date, start, office = TAICHUNG_OFFICE) {
  return [
    `您目前已預約 ${shortDate(date)}（禮拜${DAY_ZH[weekday(date)]}）${zhClock(start)}。`,
    `地點：${office.address}`,
    "若要改時間，請直接回覆新的時段，例如：禮拜一下午2點。",
  ].join("\n");
}

export const FAQ_TEXTS = {
  work: "您好，\n我們是政府合法委託社會住宅包租代管業者，致力於推廣社會住宅政策\n服務過程不收仲介費服務費，都是由政府經費撥款\n\n工作內容\n1.社會住宅推廣解說\n2.協助民眾辦理社會住宅相關補助\n3.評估房屋市場行情\n4.協助客戶處理糾紛\n5.電話拜訪客戶了解客戶案例\n\n現場會有面試主管向您說明",
  salary: "您好，我們有底薪制(儲備培訓)、高獎金論件計酬及兼職，現場會有面試主管向您說明\n0900-1800，周休二日 見紅休",
  office: "您好，我們面試和上課主要在台中辦公室，實際面試地址請看預約成功後的確認訊息。之後上班可以選就近的辦公室。",
  nantou: "南投應徵可以到台中或彰化面試，之後可在南投辦公。",
};

export function composeFaqMenu() {
  return [
    "您好，請問想了解哪一項？",
    "請回：工作內容、薪資與工時、台中辦公室、南投辦公室",
    "也可以直接回面試時段，例如：禮拜一下午2點。",
    "其他問題請回「聯絡同仁」。",
  ].join("\n");
}

export function composeHuman() {
  return "好的，這個問題由招募同仁協助您，請稍候。";
}

export function composeContactStaff() {
  return "好的，已通知招募同仁，會盡快與您聯絡。\n要預約面試也可以直接回「預約面試」。";
}

export function composeHumanNotice(person = {}, message = "", { paused = true } = {}) {
  return [
    "【面試者轉人工】",
    `姓名：${person.name || "未填"}`,
    `手機：${person.phone || "未填"}`,
    person.line_name ? `LINE名稱：${person.line_name}` : "",
    person.apply_city ? `縣市：${person.apply_city}` : "",
    message ? `訊息：${String(message).slice(0, 300)}` : "",
    paused ? "機器人已暫停，請到星小鴻官方帳號聊天室回覆。" : "面試者按了聯絡同仁，請到星小鴻官方帳號聊天室回覆。",
  ]
    .filter(Boolean)
    .join("\n");
}

export function composeDirectorNotice(kind, row = {}, office = TAICHUNG_OFFICE) {
  const title =
    kind === "day" ? "【明天面試提醒】" : kind === "twoh" ? "【兩小時後面試】" : "【新面試預約】";
  const date = row.interview_date || row.date || "";
  const start = row.start_time || row.start || "";
  const when = date && start ? `${shortDate(date)}（禮拜${DAY_ZH[weekday(date)]}）${zhClock(start)}` : "";
  return [
    title,
    row.director_label ? `面試官：${row.director_label}` : "",
    `姓名：${row.name || "未填"}`,
    `手機：${row.phone || "未填"}`,
    `應徵：${row.job || "未填"}`,
    row.apply_city || row.city ? `縣市：${row.apply_city || row.city}` : "",
    when ? `時間：${when}` : "",
    office?.address ? `地點：${office.address}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function composeMine(booking, office = TAICHUNG_OFFICE) {
  if (!booking) {
    return "目前沒有尚未開始的有效預約。\n要預約請回「預約面試」。";
  }
  return [
    alreadyBookedText(booking.interview_date || booking.date, booking.start_time || booking.start, office),
    "若要取消，請回「取消預約」。",
  ].join("\n");
}

function customOfferFor(office, schedule, fallback) {
  const offers = schedule?.lineOffers || {};
  return String(offers[office.id] || (office.id === "taichung" ? schedule?.lineOffer || fallback : "") || fallback || "").trim();
}

function contextForCity(city, { schedule, isoWeekdays, office, customOffer } = {}) {
  const chosen = applyOfficeDetails(city ? officeForCity(city) : office || TAICHUNG_OFFICE, schedule);
  const rule = ruleForCity(schedule, chosen.city);
  return {
    office: chosen,
    isoWeekdays: rule?.isoWeekdays || isoWeekdays || DEFAULT_CITY_WEEKS[chosen.id] || {},
    custom: customOfferFor(chosen, schedule, customOffer),
    capacity: Number(rule?.capacity) || 5,
    placeOf: slotPlaceLabeler(chosen.city, schedule),
  };
}

function offerForContext(ctx) {
  if (!hasBookableSlots(ctx.isoWeekdays)) {
    return `目前${ctx.office.city}尚未排可預約時段。請改選其他縣市，或回「聯絡同仁」。`;
  }
  return ctx.custom || composeOfferGuide(ctx.isoWeekdays, ctx.office, ctx.placeOf);
}

export function composeOfferGuide(isoWeekdays = DEFAULT_TAICHUNG_WEEK, office = TAICHUNG_OFFICE, placeOf = null) {
  return [composeOffer(isoWeekdays, office, placeOf), "", "圖文選單：預約面試／我的預約／常見問題／聯絡同仁。"].join("\n");
}

export function classifyLineText(text) {
  const t = cleanLineText(text);
  if (/我的預約|查詢預約|我的面試/.test(t)) return { kind: "mine" };
  if (!t || /^(預約面試|開始預約|面試預約|預約)$/.test(t)) return { kind: "offer" };
  if (/^(常見問題)$/.test(t)) return { kind: "faq" };
  if (/^(工作內容)$/.test(t)) return { kind: "faq-work" };
  if (/^(薪資與工時|薪資|工時)$/.test(t)) return { kind: "faq-salary" };
  if (/^(台中辦公室)$/.test(t)) return { kind: "faq-office" };
  if (/^(南投辦公室)$/.test(t)) return { kind: "faq-nantou" };
  if (/^(聯絡同仁|轉人工)$/.test(t)) return { kind: "human" };
  if (/^(取消預約|不能來了)$/.test(t)) return { kind: "cancel" };
  if (JOBS.includes(t)) return { kind: "job", value: t };
  if (CITIES.includes(t)) return { kind: "city", value: t };
  if (/^0\d{8,12}$/.test(t)) return { kind: "phone", value: t };
  return { kind: "chat" };
}

const RESUME_KINDS = ["offer", "mine", "cancel"];

export const TAP_PLACES = {
  桃園: [{ id: "taoyuan", label: "中壢環北路", address: "桃園市中壢區環北路400號13樓之6" }],
  新竹: [{ id: "hsinchu", label: "竹北光明五街", address: "新竹縣竹北市光明五街342號2樓" }],
  台中: [
    { id: "taichung", label: "文心路", address: "台中市北屯區文心路四段698號6樓之1" },
    { id: "taichung-road", label: "台中路", address: "台中市東區台中路77號R樓（7樓）" },
  ],
  彰化: [{ id: "changhua", label: "華山路", address: "彰化縣彰化市華山路37號11樓之4" }],
  嘉義: [{ id: "chiayi", label: "上海路", address: "嘉義市西區上海路175號2樓" }],
};
const TAP_CITIES = ["台中", "彰化", "南投", "桃園", "新竹", "嘉義"];

export function placeById(id) {
  for (const list of Object.values(TAP_PLACES)) {
    const found = list.find((item) => item.id === id);
    if (found) return found;
  }
  return null;
}

function quickReplies(items) {
  return items.filter(Boolean).slice(0, 13).map((item) => ({
    label: String(item.label).slice(0, 20),
    data: String(item.data).slice(0, 300),
    displayText: String(item.displayText || item.label).slice(0, 300),
  }));
}

const HOME_CHIP_ITEMS = [
  { label: "預約面試", data: "m:reserve" },
  { label: "取消面試", data: "m:cancel" },
  { label: "我的面試", data: "m:mine" },
  { label: "人工服務", data: "m:human" },
];

function homeQuickReplies() {
  return quickReplies(HOME_CHIP_ITEMS);
}

function helloReply(text = "您好，請點選下方功能。") {
  return {
    text,
    quickReplies: homeQuickReplies(),
    actions: [],
    allowInHuman: true,
  };
}

function withHomeChips(reply) {
  if (!reply || reply.silent) return reply;
  if (reply.quickReplies && reply.quickReplies.length) return reply;
  return { ...reply, quickReplies: homeQuickReplies() };
}

function cityButtons() {
  return quickReplies(TAP_CITIES.map((city) => ({ label: city, data: "m:city:" + city })));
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

function menuCommand(text) {
  const raw = String(text || "").trim();
  if (/^m:(hello|menu|reserve|cancel|mine|human|ok|redate)$/.test(raw)) return raw;
  if (/^m:promo(?::[a-z]+)?$/.test(raw)) return raw;
  if (/^m:(city|nantou):[\u4e00-\u9fff]{2}$/.test(raw)) return raw;
  if (/^m:date:\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  if (/^m:week:\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  if (/^m:time:\d{2}:\d{2}-\d{2}:\d{2}$/.test(raw)) return raw;
  if (/^m:place:[a-z0-9-]+$/i.test(raw)) return raw;
  const t = cleanLineText(raw);
  if (/^(預約\/取消|預約／取消)$/.test(t)) return "m:menu";
  if (/^(我要預約|預約面試)$/.test(t)) return "m:reserve";
  if (/^(我要取消|取消面試)$/.test(t)) return "m:cancel";
  if (/^(我的面試)$/.test(t)) return "m:mine";
  if (/^(人工服務)$/.test(t)) return "m:human";
  return "";
}

function weekMonday(ymd) {
  return addDays(ymd, 1 - weekday(ymd));
}

function bookableDays(schedule, city, today, nowHm) {
  const rule = ruleForCity(schedule, city);
  const closed = schedule?.closedDates || [];
  const horizon = bookingHorizonDays(schedule);
  const last = addDays(today, horizon - 1);
  const out = [];
  for (let i = 0; ; i++) {
    const date = addDays(today, i);
    if (date > last) break;
    const day = weekday(date);
    const slots = slotsOf(rule.isoWeekdays, day).filter((slot) =>
      isBookable(date, slot.start, today, nowHm, closed, horizon),
    );
    if (slots.length) out.push({ date, day, slots });
  }
  return out;
}

function datePage(days, today, schedule, requestedMonday) {
  const firstMonday = weekMonday(today);
  const lastMonday = weekMonday(addDays(today, bookingHorizonDays(schedule) - 1));
  let monday = requestedMonday && /^\d{4}-\d{2}-\d{2}$/.test(requestedMonday) ? weekMonday(requestedMonday) : firstMonday;
  if (monday < firstMonday) monday = firstMonday;
  if (monday > lastMonday) monday = lastMonday;
  const weekEnd = addDays(monday, 6);
  const pageDays = days.filter((item) => item.date >= monday && item.date <= weekEnd);
  return {
    monday,
    pageDays,
    hasPrev: monday > firstMonday,
    hasNext: monday < lastMonday,
  };
}

function dateButtons(days, page = null) {
  const items = [];
  if (page?.hasPrev) items.push({ label: "← 上一週", data: "m:week:" + addDays(page.monday, -7) });
  for (const item of days) {
    items.push({
      label: `${shortDate(item.date)}(${DAY_ZH[item.day]})`,
      data: "m:date:" + item.date,
    });
  }
  if (page?.hasNext) items.push({ label: "下一週 →", data: "m:week:" + addDays(page.monday, 7) });
  return quickReplies(items);
}

function emptyWeekText(city, page) {
  const hints = [];
  if (page.hasPrev) hints.push("「上一週」");
  if (page.hasNext) hints.push("「下一週」");
  const hint = hints.length ? `請點${hints.join("或")}查看其他週次。` : "請改選其他縣市。";
  return `這一週沒有可預約的${city}面試日期，${hint}`;
}

function askDates(city, applyCity, schedule, today, nowHm, restart, requestedMonday = "", autoFirst = false) {
  const days = bookableDays(schedule, city, today, nowHm);
  if (!days.length) {
    return {
      text: `目前${city}沒有可預約的日期，請改選其他縣市。`,
      quickReplies: cityButtons(),
      actions: [{ type: "pending", picked: restart("city", { applyCity, interviewCity: city }) }],
    };
  }
  const startMonday = autoFirst && !requestedMonday ? weekMonday(days[0].date) : requestedMonday;
  const page = datePage(days, today, schedule, startMonday);
  return {
    text: page.pageDays.length ? `請點選${city}的面試日期。` : emptyWeekText(city, page),
    quickReplies: dateButtons(page.pageDays, page),
    actions: [
      {
        type: "pending",
        picked: restart("date", { applyCity, interviewCity: city, date: "", start: "", end: "", officeId: "" }),
      },
      { type: "touch", city: applyCity, interviewCity: city },
    ],
  };
}

function timeButtons(slots) {
  return quickReplies(
    slots.map((slot) => ({
      label: `${slot.start}-${slot.end}`,
      data: `m:time:${slot.start}-${slot.end}`,
    })),
  );
}

function placeButtons(city) {
  return quickReplies(
    (TAP_PLACES[city] || []).map((place) => ({
      label: place.label,
      data: "m:place:" + place.id,
      displayText: place.address,
    })),
  );
}

function draftFrom(pending, profile) {
  const saved = asPending(pending) || {};
  return {
    menu: "book",
    name: saved.name || profile?.name || "",
    phone: normalizePhone(saved.phone || profile?.phone || ""),
    applyCity: saved.applyCity || "",
    interviewCity: saved.interviewCity || "",
    date: saved.date || "",
    start: saved.start || "",
    end: saved.end || "",
    officeId: saved.officeId || "",
    step: saved.step || "",
  };
}

function summaryText(draft) {
  const place = placeById(draft.officeId);
  return [
    "請核對預約資訊",
    `姓名：${draft.name}`,
    `電話：${draft.phone}`,
    `縣市：${draft.applyCity || draft.interviewCity}`,
    `日期：${shortDate(draft.date)}（禮拜${DAY_ZH[weekday(draft.date)]}）`,
    `時間：${draft.start}–${draft.end}`,
    place ? `地點：${place.address}` : "",
    "",
    "資訊正確請點「確認」。要修改請點「修改日期」，會從面試日期重新選。",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export function composeTapMine(booking, address = "") {
  if (!booking) return "目前沒有尚未開始的面試預約。\n要預約請點「預約面試」。";
  const date = String(booking.interview_date || booking.date || "").slice(0, 10);
  const start = String(booking.start_time || booking.start || "").slice(0, 5);
  const end = String(booking.end_time || booking.end || "").slice(0, 5);
  return [
    "您目前的面試預約",
    `日期：${shortDate(date)}（禮拜${DAY_ZH[weekday(date)]}）`,
    `時間：${start}${end ? "–" + end : ""}`,
    address ? `地點：${address}` : "",
    "",
    "要取消請點「取消面試」；要改時間請點「預約面試」重新預約。",
  ]
    .filter((line, i, all) => line !== "" || (i > 0 && all[i - 1] !== ""))
    .join("\n");
}

export function replyForMenu({
  text,
  today,
  nowHm = "00:00",
  schedule = null,
  booking = null,
  profile = null,
  pending = null,
} = {}) {
  const command = menuCommand(text);
  const saved = asPending(pending);
  const inFlow = saved?.menu === "book";
  if (!command && !inFlow) return null;
  if (!today) return null;

  const profileData = profile || {};
  const draft = draftFrom(saved, profileData);
  const interviewCity = draft.interviewCity || (draft.applyCity === "南投" ? "" : draft.applyCity);
  const restart = (step, extra = {}) => ({ ...draft, ...extra, menu: "book", step });
  const human = {
    text: "已為您轉接專人服務，請直接在這裡留言，同仁會盡快回覆您。",
    actions: [{ type: "human" }],
    quickReplies: homeQuickReplies(),
    allowInHuman: true,
  };
  const menu = helloReply("請點選下方功能。");
  const askName = {
    text: "請輸入您的姓名。",
    actions: [{ type: "pending", picked: restart("name") }, { type: "touch", name: draft.name || undefined }].filter(
      (item) => item.type !== "touch" || item.name,
    ),
    quickReplies: homeQuickReplies(),
    allowInHuman: true,
  };
  const askPhone = (name) => ({
    text: "請輸入您的手機號碼，例如：0912345678。",
    actions: [{ type: "pending", picked: restart("phone", { name }) }, { type: "touch", name }],
    quickReplies: homeQuickReplies(),
    allowInHuman: true,
  });
  const askCities = (name, phone) => ({
    text: "請點選面試縣市。",
    quickReplies: cityButtons(),
    actions: [
      { type: "pending", picked: restart("city", { name, phone }) },
      { type: "touch", name, phone },
    ],
    allowInHuman: true,
  });

  if (command === "m:hello") return helloReply();
  if (command === "m:promo" || command.startsWith("m:promo:")) {
    return helloReply("星鴻社宅推廣員招募中，幫助大家安心住。無經驗可，會有教育訓練。歡迎點「預約面試」。");
  }
  if (command === "m:menu") return menu;
  if (command === "m:human") return human;
  if (command === "m:mine") {
    const place = placeById(profileData.officeId);
    const address = (place || officeForCity(interviewCity || draft.applyCity || "台中")).address;
    return { text: composeTapMine(booking, address), actions: [], quickReplies: homeQuickReplies(), allowInHuman: true };
  }
  if (command === "m:cancel") {
    if (!booking) return { text: "目前沒有尚未開始的預約。", quickReplies: homeQuickReplies(), actions: [], allowInHuman: true };
    return { text: "已幫您取消這次面試。若要再約，請點「預約面試」。", actions: [{ type: "cancel" }, { type: "clear_pending" }], quickReplies: homeQuickReplies(), allowInHuman: true };
  }

  const begin = () => {
    if (looksLikeForeignApplicant(text) && command !== "m:reserve") return human;
    const name = profileData.namePicked ? profileData.name : draft.name;
    const phone = normalizePhone(profileData.phone || draft.phone);
    if (!profileData.namePicked && !draft.name) return askName;
    if (!phone) return askPhone(name || draft.name);
    return askCities(name || draft.name, phone);
  };
  if (command === "m:reserve") return begin();

  if (command.startsWith("m:city:") || command.startsWith("m:nantou:")) {
    const city = command.split(":").pop();
    if (!TAP_CITIES.includes(city) && city !== "台中" && city !== "彰化") {
      return { text: "請點選下方的縣市。", quickReplies: cityButtons(), actions: [] };
    }
    if (command.startsWith("m:city:") && city === "南投") {
      return {
        text: "目前南投的面試會在台中或彰化。請問您方便到台中或彰化面試呢？",
        quickReplies: quickReplies([
          { label: "台中", data: "m:nantou:台中" },
          { label: "彰化", data: "m:nantou:彰化" },
        ]),
        actions: [
          { type: "pending", picked: restart("nantou", { applyCity: "南投", interviewCity: "" }) },
          { type: "touch", city: "南投", interviewCity: "" },
        ],
      };
    }
    const applyCity = command.startsWith("m:nantou:") ? "南投" : city;
    return askDates(city, applyCity, schedule, today, nowHm, restart, "", true);
  }

  if (command.startsWith("m:week:") || command === "m:redate") {
    const city = interviewCity;
    if (!city) {
      return {
        text: "請先點選縣市。",
        quickReplies: cityButtons(),
        actions: [{ type: "pending", picked: restart("city", { start: "", end: "", officeId: "" }) }],
      };
    }
    const requested = command.startsWith("m:week:") ? command.slice("m:week:".length) : "";
    return askDates(city, draft.applyCity || city, schedule, today, nowHm, restart, requested, command === "m:redate");
  }

  if (command.startsWith("m:date:")) {
    const city = interviewCity;
    const days = city ? bookableDays(schedule, city, today, nowHm) : [];
    const date = command.slice("m:date:".length);
    const pickedDay = days.find((item) => item.date === date);
    if (!pickedDay) {
      if (!city || !days.length) {
        return {
          text: "請先點選縣市。",
          quickReplies: cityButtons(),
          actions: [{ type: "pending", picked: restart("city", { start: "", end: "", officeId: "" }) }],
        };
      }
      return askDates(city, draft.applyCity || city, schedule, today, nowHm, restart, date, false);
    }
    return {
      text: `請點選 ${shortDate(date)}（禮拜${DAY_ZH[pickedDay.day]}）的時段。`,
      quickReplies: timeButtons(pickedDay.slots),
      actions: [{ type: "pending", picked: restart("time", { date, start: "", end: "", officeId: "" }) }],
    };
  }

  if (command.startsWith("m:time:")) {
    const range = command.slice("m:time:".length);
    const [start, end] = range.split("-");
    const days = interviewCity ? bookableDays(schedule, interviewCity, today, nowHm) : [];
    const pickedDay = days.find((item) => item.date === draft.date);
    const slot = pickedDay?.slots.find((item) => item.start === start && item.end === end);
    if (!slot) {
      return {
        text: "請點選下方的時段。",
        quickReplies: pickedDay
          ? timeButtons(pickedDay.slots)
          : interviewCity
            ? askDates(interviewCity, draft.applyCity || interviewCity, schedule, today, nowHm, restart, "", true).quickReplies
            : cityButtons(),
        actions: [{ type: "pending", picked: restart(pickedDay ? "time" : "date") }],
      };
    }
    return {
      text: "請點選面試地點。",
      quickReplies: placeButtons(interviewCity),
      actions: [{ type: "pending", picked: restart("place", { start: slot.start, end: slot.end }) }],
    };
  }

  if (command.startsWith("m:place:")) {
    const place = placeById(command.slice("m:place:".length));
    const allowed = TAP_PLACES[interviewCity] || [];
    if (!place || !allowed.some((item) => item.id === place.id) || !draft.date || !draft.start) {
      return {
        text: "請點選下方的面試地點。",
        quickReplies: placeButtons(interviewCity),
        actions: [{ type: "pending", picked: restart("place") }],
      };
    }
    const next = restart("confirm", { officeId: place.id });
    return {
      text: summaryText(next),
      quickReplies: quickReplies([
        { label: "確認", data: "m:ok" },
        { label: "修改日期", data: "m:redate" },
      ]),
      actions: [{ type: "pending", picked: next }, { type: "touch", officeId: place.id }],
    };
  }

  if (command === "m:ok") {
    const place = placeById(draft.officeId);
    const days = interviewCity ? bookableDays(schedule, interviewCity, today, nowHm) : [];
    const pickedDay = days.find((item) => item.date === draft.date);
    const slot = pickedDay?.slots.find((item) => item.start === draft.start && item.end === draft.end);
    if (!place || !slot) {
      return {
        text: "這筆預約還不完整，請從面試日期重新選擇。",
        quickReplies: dateButtons(days),
        actions: [{ type: "pending", picked: restart("date", { start: "", end: "", officeId: "" }) }],
      };
    }
    return {
      text: [
        "已為您完成預約。",
        `姓名：${draft.name}`,
        `電話：${draft.phone}`,
        `縣市：${draft.applyCity || interviewCity}`,
        `日期：${shortDate(draft.date)}（禮拜${DAY_ZH[weekday(draft.date)]}）`,
        `時間：${draft.start}–${draft.end}`,
        `地點：${place.address}`,
        "若要改時間，請點「預約面試」重新預約。",
      ].join("\n"),
      actions: [
        {
          type: "book",
          picked: {
            date: draft.date,
            start: draft.start,
            end: draft.end,
            isoDay: weekday(draft.date),
            officeId: interviewCity === "台中" ? "taichung" : place.id,
            city: interviewCity,
            branchId: place.id,
          },
        },
        { type: "clear_pending" },
        { type: "touch", name: draft.name, phone: draft.phone, city: draft.applyCity, interviewCity, officeId: place.id },
      ],
      quickReplies: homeQuickReplies(),
    };
  }

  if (inFlow && draft.step === "name" && !command) {
    if (looksLikeForeignApplicant(text)) return human;
    if (!looksLikePersonName(text)) return { text: "請輸入您的真實姓名。", actions: [{ type: "pending", picked: restart("name") }], quickReplies: homeQuickReplies() };
    const name = cleanLineText(text);
    return askPhone(name);
  }
  if (inFlow && draft.step === "phone" && !command) {
    const phone = normalizePhone(text);
    if (!phone) {
      return { text: "手機號碼請用 09 開頭的 10 碼，例如：0912345678。", actions: [{ type: "pending", picked: restart("phone") }], quickReplies: homeQuickReplies() };
    }
    return askCities(draft.name, phone);
  }
  if (inFlow) {
    const days = interviewCity ? bookableDays(schedule, interviewCity, today, nowHm) : [];
    const buttons =
      draft.step === "time" && draft.date
        ? timeButtons(days.find((item) => item.date === draft.date)?.slots || [])
        : draft.step === "place"
          ? placeButtons(interviewCity)
          : draft.step === "confirm"
            ? quickReplies([
                { label: "確認", data: "m:ok" },
                { label: "修改日期", data: "m:redate" },
              ])
            : draft.step === "nantou"
              ? quickReplies([
                  { label: "台中", data: "m:nantou:台中" },
                  { label: "彰化", data: "m:nantou:彰化" },
                ])
              : draft.step === "date"
                ? dateButtons(days)
                : cityButtons();
    return { text: "請點選下方按鈕。", quickReplies: buttons, actions: [{ type: "pending", picked: restart(draft.step || "city") }] };
  }
  return null;
}

export function buildLineReply(options = {}) {
  // tapMenu:false 時完全走舊的文字對話流程（正式帳號一般使用者）。
  const menu = options.tapMenu === false ? null : replyForMenu(options);
  if (menu) {
    if (!options.humanMode || menu.allowInHuman) {
      if (!options.humanMode) return withHomeChips(menu);
      return withHomeChips({ ...menu, actions: [{ type: "auto" }, ...(menu.actions || [])] });
    }
    return { text: "", silent: true, actions: [] };
  }
  if (options.tapMenu === false) {
    if (!options.humanMode) return replyFor(options);
    if (!RESUME_KINDS.includes(classifyLineText(options.text).kind)) return { text: "", silent: true, actions: [] };
    const reply = replyFor(options);
    return { ...reply, actions: [{ type: "auto" }, ...(reply.actions || [])] };
  }
  // 點選模式：無法辨識的話回到歡迎訊息與四個功能按鈕。
  // 人工模式仍保持沉默，讓同仁直接對話。舊關鍵字、提問、外籍與時段文字仍走原本流程。
  if (options.humanMode) {
    if (!RESUME_KINDS.includes(classifyLineText(options.text).kind)) return { text: "", silent: true, actions: [] };
    const reply = replyFor(options);
    return withHomeChips({ ...reply, actions: [{ type: "auto" }, ...(reply.actions || [])] });
  }
  const raw = String(options.text || "").trim();
  const intent = classifyLineText(raw);
  const reply = replyFor(options);
  const hasWork = (reply.actions || []).some((a) =>
    ["book", "touch", "pending", "human", "notify_human", "cancel", "auto"].includes(a.type),
  );
  const clockLike = /禮拜|星期|[週周]|上午|下午|晚上|時段|\d{1,2}:\d{2}|\d{1,2}\s*點|[一二三四五六七八九十兩]\s*點/.test(raw);
  if (
    intent.kind === "chat"
    && !hasWork
    && !options.booking
    && !looksLikeCourtesy(raw)
    && !clockLike
    && !looksLikeStaffQuestion(raw)
    && !looksLikeForeignApplicant(raw)
  ) {
    return helloReply();
  }
  return withHomeChips(reply);
}

function replyFor({
  text,
  today,
  nowHm = "00:00",
  isoWeekdays = DEFAULT_TAICHUNG_WEEK,
  office = TAICHUNG_OFFICE,
  booking = null,
  customOffer = "",
  applyCity = "",
  interviewCity = "",
  schedule = null,
  profile = null,
  pending = null,
} = {}) {
  if (!isActiveBooking(booking, today, nowHm)) booking = null;

  const intent = classifyLineText(text);
  const args = { schedule, isoWeekdays, office, customOffer };
  const p = profile || {};
  const waitingNantou = applyCity === "南投" && !interviewCity;
  const slotCity = interviewCity || (applyCity === "南投" ? "" : applyCity);
  const knownCity = slotCity || (intent.kind === "city" && intent.value !== "南投" ? intent.value : extractCity(text) || "");
  const ctx = contextForCity(knownCity || applyCity, args);
  const branches = knownCity ? officesForCity(knownCity, schedule) : [];
  const cityOffice = resolveOffice(knownCity || applyCity || "台中", schedule, "");
  const bookingOffice = booking
    ? officeForSlot(
        knownCity || applyCity || "台中",
        schedule,
        booking.interview_date || booking.date,
        booking.start_time || booking.start,
        booking.director_id,
      )
    : cityOffice;
  const gap = nextProfileGap(profile);
  const askCity = () => ({ text: composeAskCity(), actions: [] });
  const askGap = (next, extra = "") => ({
    text: extra + composeAskProfile(next || "name"),
    actions: [],
  });
  const afterCityPicked = (city, extra, actions) => {
    const cityCtx = contextForCity(city, args);
    if (gap) return { text: extra + composeAskProfile(gap), actions };
    return { text: extra + offerForContext(cityCtx), actions };
  };
  const afterProfile = (actions, extra, nextProfile) => {
    const next = nextProfileGap(nextProfile);
    if (next) return { text: extra + composeAskProfile(next), actions };
    if (pending) {
      const city = pending.city || ctx.office.city;
      const branch = officeForSlot(city, schedule, pending.date, pending.start);
      const picked = {
        ...pending,
        officeId: pending.officeId || ctx.office.id,
        city,
        branchId: branch.id,
      };
      return {
        text: extra + composeConfirm(branch, picked),
        actions: [
          ...actions,
          ...(officesForCity(city, schedule).length > 1 ? [{ type: "touch", officeId: branch.id }] : []),
          { type: "book", picked },
          { type: "clear_pending" },
        ],
      };
    }
    if (waitingNantou) return { text: extra + composeAskNantouInterview(), actions };
    if (!knownCity) return { text: extra + composeAskCity(), actions };
    return { text: extra + offerForContext(ctx), actions };
  };

  if (intent.kind === "offer") {
    return booking ? { text: composeMine(booking, bookingOffice), actions: [] } : askCity();
  }
  if (intent.kind === "mine") return { text: composeMine(booking, bookingOffice), actions: [] };
  if (intent.kind === "faq") return { text: composeFaqMenu(), actions: [] };
  if (intent.kind === "faq-work") return { text: FAQ_TEXTS.work, actions: [] };
  if (intent.kind === "faq-salary") return { text: FAQ_TEXTS.salary, actions: [] };
  if (intent.kind === "faq-office") return { text: FAQ_TEXTS.office, actions: [] };
  if (intent.kind === "faq-nantou") return { text: FAQ_TEXTS.nantou, actions: [] };
  if (intent.kind === "human") return { text: composeContactStaff(), actions: [{ type: "notify_human" }] };
  if (looksLikeForeignApplicant(text)) return { text: composeHuman(), actions: [{ type: "human" }] };
  if (intent.kind === "cancel") {
    if (!booking) return { text: composeMine(null, cityOffice), actions: [] };
    return { text: "已幫您取消這次面試。若要再約，請回「預約面試」。", actions: [{ type: "cancel" }] };
  }

  if (waitingNantou) {
    const dest = parseNantouInterview(text);
    if (dest) {
      return afterCityPicked(dest, `好的，已記下到${dest}面試。\n\n`, [
        { type: "touch", interviewCity: dest, officeId: "" },
      ]);
    }
    if (intent.kind === "chat") return { text: composeAskNantouInterview(), actions: [] };
  }

  if (intent.kind === "city") {
    if (intent.value === "南投") {
      return {
        text: composeAskNantouInterview(),
        actions: [{ type: "touch", city: "南投", interviewCity: "", officeId: "" }],
      };
    }
    return afterCityPicked(intent.value, `好的，已記下${intent.value}。\n\n`, [
      { type: "touch", city: intent.value, interviewCity: intent.value, officeId: "" },
    ]);
  }

  const jobValue = intent.kind === "job" ? intent.value : gap === "job" ? parseJob(text) : "";
  if (jobValue) {
    const nextProfile = { ...p, job: jobValue, jobPicked: true };
    return afterProfile(
      [{ type: "touch", job: jobValue, jobPicked: true }],
      `好的，已記下應徵${jobValue}。\n\n`,
      nextProfile,
    );
  }
  if (intent.kind === "phone") {
    const phone = normalizePhone(intent.value);
    const nextProfile = { ...p, phone, namePicked: p.namePicked };
    return afterProfile([{ type: "touch", phone }], `好的，已記下電話。\n\n`, nextProfile);
  }

  if (gap === "name" && looksLikePersonName(text) && intent.kind === "chat") {
    const name = String(text || "").replace(/\s+/g, "");
    return afterProfile(
      [{ type: "touch", name }],
      "好的，已記下姓名。\n\n",
      { ...p, name, namePicked: true },
    );
  }
  if (gap === "phone" && intent.kind === "chat") {
    const phone = normalizePhone(text);
    if (phone) {
      return afterProfile([{ type: "touch", phone }], "好的，已記下電話。\n\n", { ...p, phone });
    }
    return askGap("phone", "手機號碼格式請用 09 開頭的 10 碼。\n\n");
  }
  const closedDates = schedule?.closedDates || [];
  const picked =
    (knownCity && parseQuickReply(text, { today, nowHm, isoWeekdays: ctx.isoWeekdays, closedDates })) ||
    parseTimeReply(text, { today, nowHm, isoWeekdays: ctx.isoWeekdays, closedDates });
  if (picked.ok) {
    if (waitingNantou || !knownCity) return waitingNantou ? { text: composeAskNantouInterview(), actions: [] } : askCity();
    if (!isBookable(picked.date, picked.start, today, nowHm, closedDates)) {
      const why = isClosedDate(closedDates, picked.date)
        ? "這天因故暫停面試，請改選其他日期。"
        : `目前只開放含今天共${bookingHorizonDays(schedule)}天、且開場前1小時可預約。請改選其他時段。`;
      if (booking) return { text: why + "\n" + composeMine(booking, bookingOffice), actions: [] };
      return {
        text: why + "\n\n" + (gap ? composeAskProfile(gap) : offerForContext(ctx)),
        actions: [],
      };
    }
    const branch = officeForSlot(knownCity, schedule, picked.date, picked.start);
    const slot = { ...picked, officeId: ctx.office.id, city: ctx.office.city, branchId: branch.id };
    if (gap) {
      return {
        text: composeAskProfile(gap),
        actions: [{ type: "pending", picked: slot }],
      };
    }
    const actions = [{ type: "book", picked: slot }];
    const touch = {};
    if (ctx.office.city && ctx.office.city !== applyCity) touch.interviewCity = ctx.office.city;
    if (branches.length > 1) touch.officeId = branch.id;
    if (Object.keys(touch).length) actions.unshift({ type: "touch", ...touch });
    return { text: composeConfirm(branch, slot), actions };
  }
  if (looksLikeStaffQuestion(text)) return { text: composeHuman(), actions: [{ type: "human" }] };
  if (booking) {
    return {
      text: (looksLikeCourtesy(text) ? "不客氣。\n" : "") + composeMine(booking, bookingOffice),
      actions: [],
    };
  }
  if (looksLikeOfferRequest(text)) return askCity();
  if (waitingNantou) return { text: composeAskNantouInterview(), actions: [] };
  const triedTime = looksLikeTimeAttempt(text);
  const courtesy = looksLikeCourtesy(text);
  if (courtesy) {
    if (gap) return askGap(gap, "不客氣。\n\n");
    if (!knownCity) return { text: "不客氣。若要預約面試，請回「預約面試」。", actions: [] };
    return { text: "不客氣。若要預約，請直接回覆時段，例如：禮拜一下午2點。", actions: [] };
  }
  if (!triedTime) {
    if (!knownCity) return { text: composeAskCity(), actions: [] };
    if (gap) return askGap(gap);
    return {
      text: "請直接回覆想面試的時段，例如：禮拜一下午2點。\n其他問題請回「聯絡同仁」。",
      actions: [],
    };
  }
  if (!knownCity) return { text: unclearTimeHelp() + "\n\n" + composeAskCity(), actions: [] };
  if (gap) return askGap(gap, unclearTimeHelp() + "\n\n");
  return { text: unclearTimeHelp(), actions: [] };
}
