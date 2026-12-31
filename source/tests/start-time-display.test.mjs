import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const board = readFileSync(new URL("../../board.js", import.meta.url), "utf8");
const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

function extract(src, name) {
  const start = src.indexOf(`const ${name} =`);
  assert.ok(start >= 0, name);
  let i = start;
  let depth = 0;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{" || ch === "(") depth++;
    else if (ch === "}" || ch === ")") depth--;
    else if (ch === ";" && depth === 0) return src.slice(start, i + 1);
  }
  throw new Error("unterminated " + name);
}

test("後台時段顯示只留開始時間", () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(
    `
    const addMinutes = (hhmm, minutes) => {
      const [h, m] = String(hhmm).split(":").map(Number);
      const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
      return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
    };
    const parseRange = (value) => {
      const s = String(value || "").trim();
      const m = s.match(/^(([01]\\d|2[0-3]):[0-5]\\d)(?:\\s*[-–~到至]\\s*(([01]\\d|2[0-3]):[0-5]\\d))?$/);
      if (!m) return { start: "", end: "" };
      return { start: m[1], end: m[3] || addMinutes(m[1], 120) };
    };
    ${extract(board, "rangeLabel")}
    ${extract(board, "startLabel")}
    ${extract(board, "displayChatText")}
    this.rangeLabel = rangeLabel;
    this.startLabel = startLabel;
    this.displayChatText = displayChatText;
    `,
    ctx,
  );
  assert.equal(ctx.rangeLabel("11:00-14:00"), "11:00");
  assert.equal(ctx.rangeLabel("11:00"), "11:00");
  assert.equal(ctx.startLabel("11:00:00"), "11:00");
  assert.equal(ctx.displayChatText("時間：11:00–14:00"), "時間：11:00");
  assert.match(board, /中|rangeLabel\(time\)/);
  assert.doesNotMatch(board, /start_time\}–\$\{/);
  assert.doesNotMatch(board, /\$\{r\.start \|\| ""\}–\$\{r\.end/);
  assert.match(board, /slot-start/);
  assert.match(board, /slot-end/);
  assert.match(board, /name="end"/);
});

test("聊天室開啟後會捲到最新訊息", () => {
  assert.match(board, /function scrollChatPane\(/);
  assert.match(board, /chatForceBottom = true/);
  assert.match(board, /requestAnimationFrame/);
  assert.match(board, /chatLogNearBottom/);
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(html, /board\.js\?v=chatbottom20261231/);
});

test("舊版後台畫面的時段也只顯示開始時間", () => {
  assert.match(app, /return p \? p\.start : String\(value \|\| ""\)/);
  assert.doesNotMatch(app, /p\.start \+ "–" \+ p\.end/);
  assert.match(app, /結束時間（名額與時段長度仍會用到）/);
});
