import test from "node:test";
import assert from "node:assert/strict";
import * as chat from "../src/chat-offer.js";
import { handleTapTest, parseTestUsers, TIMEOUT_MS } from "../src/tap-test.js";

const schedule = {
  rules: chat.DEFAULT_CITY_RULES.map((r) => (r.officeId === "taoyuan" ? { ...r, isoWeekdays: { 2: ["14:00-16:00"] } } : r)),
};
const today = "2026-11-30"; // 禮拜一
const base = { schedule, today, nowHm: "09:00", chat };

function run(steps) {
  let state = null;
  let now = 1_000_000;
  const outs = [];
  for (const text of steps) {
    now += 1000;
    const out = handleTapTest({ ...base, text, state, now });
    outs.push(out);
    if (out.handled) state = out.state;
  }
  return { outs, state };
}
const labels = (out) => out.reply.quickReplies.map((b) => b.label);
const pick = (out, label) => out.reply.quickReplies.find((b) => b.label.startsWith(label)).data;

test("non-test state is not handled (live flow untouched)", () => {
  assert.equal(handleTapTest({ ...base, text: "預約面試", state: null }).handled, false);
  assert.equal(handleTapTest({ ...base, text: "m:menu", state: null }).handled, false);
});

test("whitelist defaults to owner and rejects junk", () => {
  assert.ok(parseTestUsers("").has("U612b1379e00435f65395cdf2b73343b2"));
  assert.ok(parseTestUsers("Uabc, x").has("U612b1379e00435f65395cdf2b73343b2"));
});

test("full booking flow: name → phone → county → date → slot → place → confirm", () => {
  let { outs, state } = run(["測試面試", "m:menu", "m:reserve", "王小明", "0912345678", "m:city:桃園"]);
  assert.equal(outs[0].richMenu, "link");
  assert.deepEqual(labels(outs[1]), ["預約面試", "取消面試", "我的面試", "人工服務", "結束測試"]);
  assert.match(outs[2].reply.text, /姓名/);
  assert.match(outs[3].reply.text, /手機/);
  assert.deepEqual(labels(outs[4]).slice(0, 6), ["台中", "彰化", "南投", "桃園", "新竹", "嘉義"]);
  const dateOut = outs[5];
  assert.match(dateOut.reply.text, /桃園的面試日期/);
  const step = (text) => {
    const out = handleTapTest({ ...base, text, state, now: 2_000_000 });
    state = out.state;
    return out;
  };
  const timeOut = step(dateOut.reply.quickReplies[0].data);
  assert.match(timeOut.reply.text, /時段/);
  const placeOut = step(timeOut.reply.quickReplies[0].data);
  assert.deepEqual(labels(placeOut), ["中壢環北路", "結束測試"]);
  const sum = step(pick(placeOut, "中壢"));
  assert.match(sum.reply.text, /請核對預約資訊/);
  assert.match(sum.reply.text, /桃園市中壢區環北路400號13樓之6/);
  assert.deepEqual(labels(sum), ["確認", "修改日期", "結束測試"]);
  const redo = step("m:redate");
  assert.match(redo.reply.text, /面試日期/);
  const t2 = step(redo.reply.quickReplies[0].data);
  const p2 = step(t2.reply.quickReplies[0].data);
  step(pick(p2, "中壢"));
  const ok = step("m:ok");
  assert.match(ok.reply.text, /^【測試】已為您完成預約/);
  assert.match(ok.reply.text, /沒有寫入正式名單/);
  assert.ok(state.booking);
  const mine = step("m:mine");
  assert.match(mine.reply.text, /禮拜/);
  assert.ok(labels(mine).includes("取消這次面試"));
  const cancel = step("m:cancel");
  assert.match(cancel.reply.text, /已幫您取消/);
  assert.equal(state.booking, null);
  const end = step("結束測試");
  assert.equal(end.richMenu, "unlink");
  assert.equal(end.state, null);
});

test("南投 asks 台中 or 彰化; 台中 offers two places", () => {
  let { outs, state } = run(["測試面試", "m:reserve", "王小明", "0912345678", "m:city:南投"]);
  const n = outs[4];
  assert.match(n.reply.text, /南投的面試會在台中或彰化/);
  assert.deepEqual(labels(n), ["台中", "彰化", "結束測試"]);
  let out = handleTapTest({ ...base, text: "m:nantou:台中", state, now: 2_000_000 });
  state = out.state;
  out = handleTapTest({ ...base, text: out.reply.quickReplies[0].data, state, now: 2_000_001 });
  state = out.state;
  out = handleTapTest({ ...base, text: out.reply.quickReplies[0].data, state, now: 2_000_002 });
  assert.deepEqual(labels(out), ["文心路", "台中路", "結束測試"]);
});

test("human service is simulated, not forwarded", () => {
  const { outs } = run(["測試面試", "m:human"]);
  assert.match(outs[1].reply.text, /【測試】/);
  assert.match(outs[1].reply.text, /沒有真的轉專人/);
});

test("free text inside test mode shows buttons; timeout ends test", () => {
  let { outs, state } = run(["測試面試", "測試地址"]);
  assert.match(outs[1].reply.text, /請點選下方按鈕/);
  assert.ok(labels(outs[1]).includes("結束測試"));
  const late = handleTapTest({ ...base, text: "m:menu", state, now: state.touchedAt + TIMEOUT_MS + 1 });
  assert.match(late.reply.text, /逾時/);
  assert.equal(late.richMenu, "unlink");
});

test("live replies ignore tap menu when tapMenu is false", () => {
  const out = chat.buildLineReply({ tapMenu: false, text: "m:menu", today, nowHm: "09:00", schedule });
  assert.notEqual(out.text, "請選擇要預約或取消。");
});
