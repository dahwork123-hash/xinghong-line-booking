// 驗證 line-webhook 的 directorFor：依面試者選的地點找排班裡的面試官（不連網）。
import fs from "node:fs";
import { parseSlotTime, findOffice, officesForCity } from "../../functions/line-webhook/chat-offer.js";
const src = fs.readFileSync(new URL("../../functions/line-webhook/index.ts", import.meta.url), "utf8");
const body = src.slice(src.indexOf("function directorFor("), src.indexOf("function lineTextMessage"));
const directorFor = new Function(body + "; return directorFor;")();
const { schedule } = JSON.parse(fs.readFileSync(process.env.DRYRUN_INPUT || new URL("./input.json", import.meta.url)));
const cases = [
  ["台中", "taichung-road", 3, "11:00"], ["台中", "taichung", 3, "11:00"],
  ["台中", "taichung-road", 3, "14:00"], ["台中", "taichung", 3, "14:00"],
  ["台中", "taichung-road", 3, "16:00"], ["台中", "taichung", 3, "16:00"],
  ["台中", "taichung-road", 4, "11:00"], ["台中", "taichung", 4, "11:00"],
  ["台中", "taichung-road", 4, "14:00"], ["台中", "taichung", 4, "14:00"],
  ["台中", "taichung-road", 4, "16:00"], ["台中", "taichung", 4, "16:00"],
  ["新竹", "hsinchu", 2, "14:00"], ["桃園", "taoyuan", 3, "14:00"], ["彰化", "changhua", 4, "14:00"], ["嘉義", "chiayi", 3, "16:00"],
];
const rows = cases.map(([city, place, day, start]) => {
  const placeOffice = findOffice(city, schedule, place);
  const multi = officesForCity(city, schedule).length > 1;
  const officeRule = { 台中: "taichung", 新竹: "hsinchu", 桃園: "taoyuan", 彰化: "changhua", 嘉義: "chiayi" }[city];
  const r = directorFor(schedule, officeRule, day, start, parseSlotTime, multi ? placeOffice?.id || "" : "");
  const old = directorFor(schedule, officeRule, day, start, parseSlotTime);
  return { city, 按鈕地點: place, 星期: day, 時間: start, 存入地點代號: placeOffice?.id, 新_面試官: r.label, 舊_面試官: old.label };
});
console.table(rows);
