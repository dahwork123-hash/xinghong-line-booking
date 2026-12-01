/**
 * 面試時段唯一鍵：地點（branchId）＋星期/日期＋時間。
 * isoWeekdays 仍保存各縣市「有哪些開始時間」（給 LINE 相容），
 * 同一時間不同地點的處長記錄在 assignments 的分支鍵：
 *   officeId|pool|day|HH:MM|branchId
 * 舊鍵 officeId|pool|day|HH:MM 會同步成其中一個地點，避免正式 LINE webhook 讀不到。
 */
export function addMinutes(hhmm, minutes) {
  const [h, m] = String(hhmm).split(":").map(Number);
  const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
}

export function parseRange(value) {
  const s = String(value || "").trim();
  const m = s.match(/^(([01]\d|2[0-3]):[0-5]\d)(?:\s*[-–~到至]\s*(([01]\d|2[0-3]):[0-5]\d))?$/);
  if (!m) return { start: "", end: "" };
  return { start: m[1], end: m[3] || addMinutes(m[1], 120) };
}

export function slotStart(value) {
  return parseRange(value).start || "";
}

export function rangeToken(start, end) {
  return start + "-" + (end || addMinutes(start, 120));
}

export function slotKey(officeId, pool, day, time, branchId = "") {
  const base = `${officeId}|${pool}|${day}|${slotStart(time) || time}`;
  return branchId ? `${base}|${branchId}` : base;
}

export function parseSlotKey(key) {
  const parts = String(key || "").split("|");
  return {
    officeId: parts[0] || "",
    pool: parts[1] || "",
    day: parts[2] || "",
    start: parts[3] || "",
    branchId: parts.slice(4).join("|"),
  };
}

export function parseSlotRef(value) {
  const parts = String(value || "").split("|");
  return { day: Number(parts[0]), time: parts[1] || "", branchId: parts.slice(2).join("|") };
}

export function slotRef(day, time, branchId = "") {
  return branchId ? `${day}|${time}|${branchId}` : `${day}|${time}`;
}

function timeByStartMap(isoWeekdays, day) {
  const times = [...(isoWeekdays?.[day] || isoWeekdays?.[String(day)] || [])];
  const map = new Map();
  for (const time of times) {
    const start = slotStart(time);
    if (start && !map.has(start)) map.set(start, time);
  }
  return map;
}

export function listDaySlots({ assignments = {}, isoWeekdays = {}, officeId, pool, day, branchOfDirector } = {}) {
  const timeByStart = timeByStartMap(isoWeekdays, day);
  const prefix = `${officeId}|${pool}|${day}|`;
  const branched = [];
  const legacy = new Map();
  for (const [key, directorId] of Object.entries(assignments || {})) {
    if (!key.startsWith(prefix)) continue;
    const parsed = parseSlotKey(key);
    if (!parsed.start) continue;
    if (parsed.branchId) {
      branched.push({
        time: timeByStart.get(parsed.start) || rangeToken(parsed.start),
        start: parsed.start,
        branchId: parsed.branchId,
        directorId: directorId || "",
      });
    } else {
      legacy.set(parsed.start, directorId || "");
    }
  }
  const startsWithBranch = new Set(branched.map((s) => s.start));
  for (const [start, time] of timeByStart) {
    if (startsWithBranch.has(start)) continue;
    const directorId = legacy.get(start) || "";
    const branchId = directorId && typeof branchOfDirector === "function" ? branchOfDirector(directorId) || "" : "";
    branched.push({ time, start, branchId, directorId });
  }
  return branched.sort((a, b) => a.start.localeCompare(b.start) || a.branchId.localeCompare(b.branchId));
}

export function slotsOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

export function slotConflict({ assignments, isoWeekdays, officeId, pool, day, start, end, branchId = "", ignoreTime = "", ignoreBranchId = "", branchOfDirector } = {}) {
  return listDaySlots({ assignments, isoWeekdays, officeId, pool, day, branchOfDirector }).some((slot) => {
    if (ignoreTime && slot.time === ignoreTime && (slot.branchId || "") === (ignoreBranchId || branchId || "")) return false;
    if ((slot.branchId || "") !== (branchId || "")) return false;
    const p = parseRange(slot.time);
    return slotsOverlap(start, end, p.start, p.end);
  });
}

function ensureTime(isoWeekdays, day, time) {
  const next = { ...(isoWeekdays || {}) };
  const list = [...(next[day] || next[String(day)] || [])];
  const start = slotStart(time);
  const idx = list.findIndex((t) => slotStart(t) === start);
  if (idx >= 0) list[idx] = time;
  else list.push(time);
  list.sort((a, b) => slotStart(a).localeCompare(slotStart(b)));
  next[String(day)] = list;
  return next;
}

function hasAssignmentAt(assignments, officeId, pool, day, start) {
  const prefix = `${officeId}|${pool}|${day}|${start}`;
  return Object.keys(assignments || {}).some((k) => k === prefix || k.startsWith(prefix + "|"));
}

function dropTimeIfUnused(isoWeekdays, assignments, officeId, pool, day, start) {
  const nextDays = { ...(isoWeekdays || {}) };
  if (hasAssignmentAt(assignments, officeId, pool, day, start)) return nextDays;
  const dayKey = String(day);
  nextDays[dayKey] = (nextDays[day] || nextDays[dayKey] || []).filter((t) => slotStart(t) !== start);
  return nextDays;
}

export function syncLegacyAssignment(assignments, officeId, pool, day, start) {
  const next = { ...assignments };
  const prefix = `${officeId}|${pool}|${day}|${start}`;
  const branched = Object.keys(next)
    .filter((k) => k.startsWith(prefix + "|"))
    .sort();
  if (branched.length) next[prefix] = next[branched[0]] || "";
  return next;
}

function deleteAssignment(assignments, officeId, pool, day, time, branchId) {
  const next = { ...assignments };
  const start = slotStart(time);
  const prefix = slotKey(officeId, pool, day, start);
  delete next[slotKey(officeId, pool, day, start, branchId)];
  if (!branchId) delete next[prefix];
  const stillBranch = Object.keys(next).some((k) => k.startsWith(prefix + "|"));
  if (!stillBranch) {
    delete next[prefix];
    return next;
  }
  return syncLegacyAssignment(next, officeId, pool, day, start);
}

export function upsertSlot({
  assignments = {},
  isoWeekdays = {},
  officeId,
  pool,
  day,
  time,
  branchId = "",
  directorId = "",
  oldTime = "",
  oldBranchId = "",
} = {}) {
  const start = slotStart(time);
  if (!start) throw new Error("INVALID_TIME");
  let nextAsg = { ...assignments };
  let nextDays = { ...(isoWeekdays || {}) };
  const same = oldTime && slotStart(oldTime) === start && (oldBranchId || "") === (branchId || "");
  if (oldTime && !same) {
    nextAsg = deleteAssignment(nextAsg, officeId, pool, day, oldTime, oldBranchId);
    nextDays = dropTimeIfUnused(nextDays, nextAsg, officeId, pool, day, slotStart(oldTime));
  }
  nextDays = ensureTime(nextDays, day, time);
  const key = slotKey(officeId, pool, day, start, branchId);
  nextAsg[key] = directorId || "";
  nextAsg = syncLegacyAssignment(nextAsg, officeId, pool, day, start);
  return { assignments: nextAsg, isoWeekdays: nextDays };
}

export function removeDaySlot({ assignments = {}, isoWeekdays = {}, officeId, pool, day, time, branchId = "" } = {}) {
  const start = slotStart(time);
  const nextAsg = deleteAssignment({ ...assignments }, officeId, pool, day, time, branchId);
  const nextDays = dropTimeIfUnused({ ...(isoWeekdays || {}) }, nextAsg, officeId, pool, day, start);
  return { assignments: nextAsg, isoWeekdays: nextDays };
}
