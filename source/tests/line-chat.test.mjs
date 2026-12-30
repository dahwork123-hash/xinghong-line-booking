import test from "node:test";
import assert from "node:assert/strict";
import {
  eventsForAi,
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
