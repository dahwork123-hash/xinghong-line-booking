import assert from "node:assert/strict";
import {
  listDaySlots,
  upsertSlot,
  removeDaySlot,
  slotConflict,
  slotKey,
} from "../src/schedule-slots.mjs";

const officeId = "taichung";
const pool = "general";
const day = 1;
const wenxin = "taichung";
const taichungRoad = "taichung-road";
const directors = {
  "zhong-5": wenxin,
  "zhong-1": taichungRoad,
};
const branchOfDirector = (id) => directors[id] || "";

function apply(state, patch) {
  return { assignments: patch.assignments, isoWeekdays: patch.isoWeekdays };
}

let state = { assignments: {}, isoWeekdays: {} };
state = apply(state, upsertSlot({ ...state, officeId, pool, day, time: "11:00-13:00", branchId: wenxin, directorId: "zhong-5" }));
state = apply(state, upsertSlot({ ...state, officeId, pool, day, time: "11:00-13:00", branchId: taichungRoad, directorId: "zhong-1" }));

const slots = listDaySlots({ ...state, officeId, pool, day, branchOfDirector });
assert.equal(slots.length, 2, "同一 11 點、兩個地點都要留下");
assert.deepEqual(
  slots.map((s) => [s.start, s.branchId, s.directorId]),
  [
    ["11:00", wenxin, "zhong-5"],
    ["11:00", taichungRoad, "zhong-1"],
  ],
);
assert.equal(state.isoWeekdays[day].length, 1, "isoWeekdays 同一開始時間只留一筆，給 LINE 相容");
assert.equal(state.assignments[slotKey(officeId, pool, day, "11:00")], "zhong-5", "舊鍵仍同步（依地點 id 排序的第一個），給正式 webhook 讀");
assert.equal(state.assignments[slotKey(officeId, pool, day, "11:00", wenxin)], "zhong-5");
assert.equal(state.assignments[slotKey(officeId, pool, day, "11:00", taichungRoad)], "zhong-1");

// 同地點同時段覆蓋，不重複
state = apply(state, upsertSlot({ ...state, officeId, pool, day, time: "11:00-13:00", branchId: wenxin, directorId: "zhong-5" }));
assert.equal(listDaySlots({ ...state, officeId, pool, day, branchOfDirector }).length, 2);

// 改台中路時間，文心路仍在
state = apply(
  state,
  upsertSlot({
    ...state,
    officeId,
    pool,
    day,
    time: "14:00-16:00",
    branchId: taichungRoad,
    directorId: "zhong-1",
    oldTime: "11:00-13:00",
    oldBranchId: taichungRoad,
  }),
);
const afterMove = listDaySlots({ ...state, officeId, pool, day, branchOfDirector });
assert.equal(afterMove.length, 2);
assert.ok(afterMove.some((s) => s.branchId === wenxin && s.start === "11:00"));
assert.ok(afterMove.some((s) => s.branchId === taichungRoad && s.start === "14:00"));

// 衝突：同地點重疊才算
assert.equal(
  slotConflict({ ...state, officeId, pool, day, start: "11:00", end: "13:00", branchId: wenxin, branchOfDirector }),
  true,
);
assert.equal(
  slotConflict({ ...state, officeId, pool, day, start: "11:00", end: "13:00", branchId: taichungRoad, branchOfDirector }),
  false,
);

// 刪台中路，文心路留下
state = apply(state, removeDaySlot({ ...state, officeId, pool, day, time: "14:00-16:00", branchId: taichungRoad }));
const afterDel = listDaySlots({ ...state, officeId, pool, day, branchOfDirector });
assert.equal(afterDel.length, 1);
assert.equal(afterDel[0].branchId, wenxin);
assert.equal(afterDel[0].start, "11:00");
assert.ok(!state.isoWeekdays[day].some((t) => t.startsWith("14:00")));

// 舊資料只有舊鍵時，依處長地點顯示一張卡
const legacy = listDaySlots({
  assignments: { "taichung|general|2|11:00": "zhong-5" },
  isoWeekdays: { 2: ["11:00-13:00"] },
  officeId,
  pool,
  day: 2,
  branchOfDirector,
});
assert.equal(legacy.length, 1);
assert.equal(legacy[0].branchId, wenxin);
assert.equal(legacy[0].directorId, "zhong-5");

console.log("schedule-slots tests passed");
