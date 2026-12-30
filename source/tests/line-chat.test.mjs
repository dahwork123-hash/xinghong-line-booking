import test from "node:test";
import assert from "node:assert/strict";
import {
  MENU_TEXT,
  WELCOME_TEXT,
  eventsForAi,
  inboundLog,
  instantReplyKind,
  instantReplyMessage,
  instantReplyMessages,
  messageKind,
  messagePreview,
  replyTokenFresh,
  shouldForwardToAi,
} from "../../supabase/functions/line-inbox/logic.mjs";

test("reply token 超過 45 秒就不能再用", () => {
  const now = Date.parse("2026-12-30T04:00:00Z");
  assert.equal(replyTokenFresh(new Date(now - 10_000).toISOString(), now), true);
  assert.equal(replyTokenFresh(new Date(now - 45_000).toISOString(), now), false);
  assert.equal(replyTokenFresh("", now), false);
});

test("人工模式不把事件轉給 AI", () => {
  assert.equal(shouldForwardToAi("auto"), true);
  assert.equal(shouldForwardToAi("human"), false);
  const events = [
    { source: { userId: "U-ai" }, type: "message" },
    { source: { userId: "U-human" }, type: "message" },
  ];
  assert.deepEqual(
    eventsForAi(events, ["U-human"]).map((event) => event.source.userId),
    ["U-ai"],
  );
});

test("圖片與檔案用簡短文字顯示", () => {
  assert.equal(messagePreview({ type: "text", text: "想約面試" }), "想約面試");
  assert.equal(messagePreview({ type: "image" }), "[圖片]");
  assert.equal(messageKind({ type: "file", fileName: "履歷.pdf" }), "file");
  assert.match(messagePreview({ type: "file", fileName: "履歷.pdf" }), /履歷/);
});

test("加入好友與歡迎按鈕立刻回覆固定歡迎詞", () => {
  assert.equal(instantReplyKind({ type: "follow" }), "welcome");
  assert.equal(instantReplyKind({ type: "postback", postback: { data: "m:promo" } }), "welcome");
  const reply = instantReplyMessage("welcome");
  assert.equal(reply.text, WELCOME_TEXT);
  assert.match(reply.text, /您好，歡迎加入星鴻社會住宅徵才專區😊\n\n我是星小鴻/);
  assert.equal(reply.quickReply, undefined);
  const messages = instantReplyMessages("welcome");
  assert.equal(messages.length, 2);
  assert.equal(messages[0].text, WELCOME_TEXT);
  assert.equal(messages[0].quickReply, undefined);
  assert.equal(messages[1].text, "👇 請直接點選下方按鈕");
  assert.deepEqual(
    messages[1].quickReply.items.map((item) => [item.action.label, item.action.data, item.action.displayText]),
    [
      ["預約面試", "m:menu", "預約面試"],
      ["我的面試", "m:mine", "我的面試"],
      ["人工服務", "m:human", "人工服務"],
    ],
  );
  assert.deepEqual(instantReplyMessages("menu"), [instantReplyMessage("menu")]);
  assert.deepEqual(instantReplyMessages(""), []);
});

test("預約選單只接受指定文字與 m:menu", () => {
  assert.equal(instantReplyKind({ type: "postback", postback: { data: "m:menu" } }), "menu");
  for (const text of ["預約面試", "預約", "預約／取消", "預約/取消", "  預約  "]) {
    assert.equal(instantReplyKind({ type: "message", message: { type: "text", text } }), "menu", text);
  }
  assert.equal(instantReplyKind({ type: "message", message: { type: "text", text: "我想預約" } }), "");
  assert.equal(instantReplyKind({ type: "postback", postback: { data: "m:reserve" } }), "");
  const reply = instantReplyMessage("menu");
  assert.equal(reply.text, MENU_TEXT);
  assert.deepEqual(
    reply.quickReply.items.map((item) => [item.action.label, item.action.data, item.action.displayText]),
    [
      ["預約", "m:reserve", "預約"],
      ["修改時間", "m:change", "修改時間"],
      ["取消面試", "m:cancel", "取消面試"],
    ],
  );
  assert.equal(inboundLog({ type: "postback", postback: { data: "m:menu" } }).text, "按鈕：m:menu");
});
