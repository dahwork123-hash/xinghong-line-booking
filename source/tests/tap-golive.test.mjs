import test from "node:test";
import assert from "node:assert/strict";
import { buildLineReply, replyForMenu } from "../src/chat-offer.js";

const today = "2026-12-07";
const nowHm = "09:00";
const HOME = ["預約面試", "取消面試", "我的面試", "人工服務"];

function chipLabels(reply) {
  return (reply.quickReplies || []).map((item) => item.label);
}

test("default buildLineReply uses tap menu for rich-menu taps", () => {
  const menu = buildLineReply({ text: "m:menu", today, nowHm });
  assert.deepEqual(chipLabels(menu), HOME);
  const human = buildLineReply({ text: "m:human", today, nowHm });
  assert.match(human.text, /專人服務/);
  assert.doesNotMatch(human.text, /064lhzfu/);
  assert.equal(human.actions?.[0]?.type, "human");
  assert.deepEqual(chipLabels(human), HOME);
  const mine = buildLineReply({ text: "m:mine", today, nowHm });
  assert.match(mine.text, /目前沒有尚未開始的面試預約/);
  assert.match(mine.text, /要預約請點「預約面試」/);
  assert.doesNotMatch(mine.text, /預約／取消|預約 \/ 取消|我要預約/);
  assert.deepEqual(chipLabels(mine), HOME);
});

test("預約面試 and 取消面試 are first-class taps; old 預約／取消 still works", () => {
  const reserve = buildLineReply({ text: "預約面試", today, nowHm });
  assert.match(reserve.text, /姓名/);
  assert.deepEqual(chipLabels(reserve), HOME);
  const reservePb = buildLineReply({ text: "m:reserve", today, nowHm });
  assert.match(reservePb.text, /姓名/);
  const cancel = buildLineReply({ text: "取消面試", today, nowHm });
  assert.match(cancel.text, /目前沒有尚未開始的預約/);
  assert.deepEqual(chipLabels(cancel), HOME);
  const legacy = buildLineReply({ text: "預約／取消", today, nowHm });
  assert.deepEqual(chipLabels(legacy), HOME);
});

test("promo taps reply with recruiting text plus the four chips", () => {
  for (const text of ["m:promo", "m:promo:join", "m:promo:train"]) {
    const out = buildLineReply({ text, today, nowHm });
    assert.match(out.text, /社宅推廣員招募中/);
    assert.match(out.text, /無經驗可/);
    assert.match(out.text, /教育訓練/);
    assert.doesNotMatch(out.text, /薪|萬|元|獎金|保障/);
    assert.equal((out.actions || []).length, 0);
    assert.deepEqual(chipLabels(out), HOME);
  }
});

test("unrecognized text shows the welcome with the four chips", () => {
  for (const text of ["這是面試相關的官方帳號我進來看看", "先看一下這裡的面試說明文字再決定要不要約", "我想先看看這邊面試相關的說明再決定"]) {
    const out = buildLineReply({ text, today, nowHm });
    assert.match(out.text, /請點選下方功能/);
    assert.deepEqual(chipLabels(out), HOME);
    assert.equal((out.actions || []).length, 0);
  }
  const paused = buildLineReply({ text: "隨便說一句", today, nowHm, humanMode: true });
  assert.equal(paused.silent, true);
});

test("old text keywords still work as fallback", () => {
  const offer = buildLineReply({ text: "開始預約", today, nowHm });
  assert.ok(offer.text);
  assert.equal(offer.actions?.some((a) => a.type === "human") || false, false);
  const cancel = buildLineReply({ text: "取消預約", today, nowHm, booking: null });
  assert.ok(cancel.text);
  const staff = buildLineReply({ text: "聯絡同仁", today, nowHm });
  assert.ok(staff.actions?.some((a) => a.type === "human" || a.type === "notify_human"));
});

test("welcome chips use the new button names", () => {
  const hello = buildLineReply({ text: "m:hello", today, nowHm });
  assert.deepEqual(chipLabels(hello), HOME);
});

test("replyForMenu is used for button labels typed as text", () => {
  assert.ok(replyForMenu({ text: "我要預約", today, nowHm }));
  assert.ok(replyForMenu({ text: "預約面試", today, nowHm }));
  const mine = replyForMenu({ text: "我的面試", today, nowHm });
  assert.ok(mine);
  assert.deepEqual(chipLabels(mine), HOME);
});

test("date step pages by week, shows next week, and can book beyond 14 days", () => {
  const schedule = {
    rules: [{ officeId: "taoyuan", pool: "general", capacity: 5, isoWeekdays: { 3: ["14:00-16:00"] } }],
    closedDates: ["2026-12-16"],
  };
  const today = "2026-11-30";
  const nowHm = "09:00";
  const profile = { namePicked: true, name: "王小明", phone: "0912345678" };
  const pending = { menu: "book", step: "city", name: "王小明", phone: "0912345678" };
  const flow = (text, extra = {}) =>
    buildLineReply({
      text,
      today,
      nowHm,
      profile,
      schedule,
      pending: { menu: "book", step: "date", name: "王小明", phone: "0912345678", applyCity: "桃園", interviewCity: "桃園" },
      ...extra,
    });

  const first = buildLineReply({ text: "m:city:桃園", today, nowHm, profile, schedule, pending });
  assert.match(first.text, /桃園的面試日期/);
  assert.deepEqual(chipLabels(first), ["12/2(三)", "下一週 →"]);
  assert.equal(first.quickReplies.at(-1).data, "m:week:2026-12-07");
  assert.ok(first.quickReplies.length <= 13);

  const week2 = flow("m:week:2026-12-07");
  assert.deepEqual(chipLabels(week2), ["← 上一週", "12/9(三)", "下一週 →"]);
  assert.equal(week2.quickReplies[0].data, "m:week:2026-11-30");
  assert.equal(week2.quickReplies.at(-1).data, "m:week:2026-12-14");

  const empty = flow("m:week:2026-12-14");
  assert.match(empty.text, /這一週沒有可預約的桃園面試日期/);
  assert.match(empty.text, /上一週/);
  assert.match(empty.text, /下一週/);
  assert.deepEqual(chipLabels(empty), ["← 上一週", "下一週 →"]);

  const late = flow("m:date:2026-12-23");
  assert.match(late.text, /12\/23（禮拜三）的時段/);
  assert.ok(late.quickReplies.some((item) => item.data === "m:time:14:00-16:00"));

  const last = flow("m:week:2027-01-04");
  assert.ok(chipLabels(last).includes("1/6(三)"));
  assert.ok(chipLabels(last).includes("← 上一週"));
  assert.ok(!chipLabels(last).includes("下一週 →"));
  assert.ok(last.quickReplies.length <= 13);

  const wide = flow("m:week:2027-01-11", {
    schedule: { ...schedule, horizonDaysIncludingToday: 56, closedDates: [] },
  });
  assert.ok(chipLabels(wide).includes("1/13(三)"));
  assert.ok(chipLabels(wide).includes("← 上一週"));
});
