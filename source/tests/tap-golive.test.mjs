import test from "node:test";
import assert from "node:assert/strict";
import { buildLineReply, replyForMenu } from "../src/chat-offer.js";

const today = "2026-12-07";
const nowHm = "09:00";

test("default buildLineReply uses tap menu for rich-menu taps", () => {
  const menu = buildLineReply({ text: "m:menu", today, nowHm });
  assert.match(menu.text, /預約或取消/);
  const human = buildLineReply({ text: "m:human", today, nowHm });
  assert.match(human.text, /專人服務/);
  assert.doesNotMatch(human.text, /064lhzfu/);
  assert.equal(human.actions?.[0]?.type, "human");
  const mine = buildLineReply({ text: "m:mine", today, nowHm });
  assert.match(mine.text, /目前沒有尚未開始的面試預約/);
});

test("old text keywords still work as fallback", () => {
  const offer = buildLineReply({ text: "預約面試", today, nowHm });
  assert.ok(offer.text);
  assert.equal(offer.actions?.some((a) => a.type === "human") || false, false);
  const cancel = buildLineReply({ text: "取消預約", today, nowHm, booking: null });
  assert.ok(cancel.text);
  const staff = buildLineReply({ text: "聯絡同仁", today, nowHm });
  assert.ok(staff.actions?.some((a) => a.type === "human" || a.type === "notify_human"));
});

test("replyForMenu is used for button labels typed as text", () => {
  assert.equal(replyForMenu({ text: "我要預約", today, nowHm })?.text.includes("姓名") || replyForMenu({ text: "我要預約", today, nowHm }) != null, true);
  const mine = replyForMenu({ text: "我的面試", today, nowHm });
  assert.ok(mine);
});
