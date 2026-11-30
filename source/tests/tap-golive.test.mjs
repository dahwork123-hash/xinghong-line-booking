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
