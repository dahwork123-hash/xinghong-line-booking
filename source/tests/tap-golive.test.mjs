import test from "node:test";
import assert from "node:assert/strict";
import { buildLineReply, replyForMenu } from "../src/chat-offer.js";

const today = "2026-12-07";
const nowHm = "09:00";

test("default buildLineReply uses tap menu for rich-menu taps", () => {
  const menu = buildLineReply({ text: "m:menu", today, nowHm });
  assert.match(menu.text, /預約或取消/);
  assert.deepEqual(menu.quickReplies.map((item) => item.label), ["預約面試", "取消面試"]);
  const human = buildLineReply({ text: "m:human", today, nowHm });
  assert.match(human.text, /專人服務/);
  assert.doesNotMatch(human.text, /064lhzfu/);
  assert.equal(human.actions?.[0]?.type, "human");
  const mine = buildLineReply({ text: "m:mine", today, nowHm });
  assert.match(mine.text, /目前沒有尚未開始的面試預約/);
  assert.match(mine.text, /預約面試/);
  assert.doesNotMatch(mine.text, /預約／取消/);
});

test("預約面試 and 取消面試 are first-class taps; old 預約／取消 still works", () => {
  const reserve = buildLineReply({ text: "預約面試", today, nowHm });
  assert.match(reserve.text, /姓名/);
  const reservePb = buildLineReply({ text: "m:reserve", today, nowHm });
  assert.match(reservePb.text, /姓名/);
  const cancel = buildLineReply({ text: "取消面試", today, nowHm });
  assert.match(cancel.text, /目前沒有尚未開始的預約/);
  const cancelPb = buildLineReply({ text: "m:cancel", today, nowHm });
  assert.match(cancelPb.text, /目前沒有尚未開始的預約/);
  const legacy = buildLineReply({ text: "m:menu", today, nowHm });
  assert.match(legacy.text, /預約或取消/);
  const legacyText = buildLineReply({ text: "預約／取消", today, nowHm });
  assert.match(legacyText.text, /預約或取消/);
});

test("promo taps reply with a generic recruiting message and do not book", () => {
  for (const text of ["m:promo", "m:promo:join", "m:promo:train"]) {
    const out = buildLineReply({ text, today, nowHm });
    assert.match(out.text, /社宅推廣員招募中/);
    assert.match(out.text, /無經驗可/);
    assert.match(out.text, /教育訓練/);
    assert.doesNotMatch(out.text, /薪|萬|元|獎金|保障/);
    assert.equal((out.actions || []).length, 0);
  }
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
  assert.deepEqual(
    hello.quickReplies.map((item) => item.label),
    ["預約面試", "取消面試", "我的面試", "人工服務"],
  );
});

test("replyForMenu is used for button labels typed as text", () => {
  assert.ok(replyForMenu({ text: "我要預約", today, nowHm }));
  assert.ok(replyForMenu({ text: "預約面試", today, nowHm }));
  const mine = replyForMenu({ text: "我的面試", today, nowHm });
  assert.ok(mine);
});
