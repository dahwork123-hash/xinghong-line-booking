// 乾跑：不連網、不發 LINE。讀 input.json（唯讀 SQL 匯出的排班＋未來預約），
// 用「舊算法」與「新算法」各算一次前一天提醒要寫的地點，並模擬三種狀況：
//   A 只部署新 line-remind（SQL 還沒套用，預約沒有 office_id）
//   B SQL 套用後（office_id 為回填值 sim_office_id）
import fs from "node:fs";
import { officeForSlot, officeForBooking, composeReminder, reminderTemplateFor } from "../../functions/line-remind/chat-offer.js";

const { schedule, bookings } = JSON.parse(fs.readFileSync(process.env.DRYRUN_INPUT || new URL("./input.json", import.meta.url)));
const rows = [];
for (const b of bookings) {
  if (!["2026-12-09", "2026-12-16"].includes(b.interview_date)) continue;
  const city = b.interview_city || b.apply_city || "台中";
  const old = officeForSlot(city, schedule, b.interview_date, b.start_time, b.director_id);
  const a = officeForBooking(city, schedule, {
    date: b.interview_date, start: b.start_time, directorId: b.director_id,
    bookingOfficeId: "", candidateOfficeId: b.interview_office_id,
  });
  const n = officeForBooking(city, schedule, {
    date: b.interview_date, start: b.start_time, directorId: b.director_id,
    bookingOfficeId: b.sim_office_id, candidateOfficeId: b.interview_office_id,
  });
  const label = (o) => (o?.label || "?") + "｜" + (o?.address || "").slice(0, 16);
  rows.push({
    date: b.interview_date, time: b.start_time, name: b.name, city,
    candidate_office: b.interview_office_id || "-", booking_office_after_backfill: b.sim_office_id || "-",
    old: label(old), A_only_new_remind: label(a), B_after_sql: label(n),
    changed: old.id !== n.id,
  });
}
console.table(rows.map((r) => ({ ...r, old: r.old.slice(0, 14), A_only_new_remind: r.A_only_new_remind.slice(0, 14), B_after_sql: r.B_after_sql.slice(0, 14) })));
fs.writeFileSync((process.env.DRYRUN_OUT || "result.json"), JSON.stringify(rows, null, 1));
// 完整一則訊息範例（東區）
const east = bookings.find((b) => b.name === "楊大器");
const city = east.interview_city || "台中";
const o = officeForBooking(city, schedule, { date: east.interview_date, start: east.start_time, directorId: east.director_id, bookingOfficeId: east.sim_office_id, candidateOfficeId: east.interview_office_id });
console.log("\n--- 楊大器 訊息預覽（不發送） ---\n" + composeReminder(east.interview_date, east.start_time, o, reminderTemplateFor(schedule, o?.id || "taichung")));
const bad = rows.filter((r) => r.changed).map((r) => r.name);
console.log("\n地點有變的人：", bad.join("、"));
