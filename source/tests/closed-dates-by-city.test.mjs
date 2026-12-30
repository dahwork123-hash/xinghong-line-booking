// T192：暫停面試日期分縣市（closedDatesByCity）＋全域 closedDates 向後相容
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import {
  buildLineReply,
  closedDatesForCity,
  isBookable,
  isClosedDate,
  parseTimeReply,
} from "../src/chat-offer.js";

const ROOT = new URL("../../", import.meta.url);
const CITY_OFFICE = {
  桃園: "taoyuan",
  新竹: "hsinchu",
  台中: "taichung",
  彰化: "changhua",
  嘉義: "chiayi",
  南投: "nantou",
  雙北: "shuangbei",
  基隆: "keelung",
  宜蘭: "yilan",
  台南: "tainan",
  高雄: "kaohsiung",
};
const OPEN_CITIES = ["桃園", "新竹", "台中", "彰化", "嘉義"];
const WEEK = { 4: ["14:00-16:00"], 5: ["14:00-16:00"] }; // 每個縣市禮拜四、五下午各一場
const TODAY = "2026-12-17"; // 禮拜四；2026-12-24 為下禮拜四、2026-11-13 已過

function scheduleWith(extra = {}) {
  return {
    rules: Object.values(CITY_OFFICE).map((officeId) => ({
      officeId,
      pool: "general",
      capacity: 5,
      isoWeekdays: structuredClone(WEEK),
    })),
    directors: [],
    assignments: {},
    ...extra,
  };
}

const profile = { name: "王小明", namePicked: true, phone: "0912345678", job: "社宅顧問", jobPicked: true };

function menuDates(schedule, city, today = TODAY) {
  const reply = buildLineReply({ text: `m:city:${city}`, today, nowHm: "09:00", schedule, profile });
  const items = reply.quickReplies || [];
  return items.map((i) => i.data || "").filter((d) => d.startsWith("m:date:")).map((d) => d.slice(7));
}

function freeTextReply(schedule, city, text, today = TODAY) {
  return buildLineReply({
    text,
    today,
    nowHm: "09:00",
    schedule,
    profile,
    applyCity: city,
    interviewCity: city,
    candidateSource: "LINE",
  });
}

/* ---------- 1. 只有嘉義停 2026-12-24 ---------- */
test("嘉義 closedDatesByCity 只停嘉義", () => {
  const schedule = scheduleWith({ closedDates: [], closedDatesByCity: { 嘉義: ["2026-12-24"] } });

  assert.deepEqual(closedDatesForCity(schedule, "嘉義"), ["2026-12-24"]);
  assert.equal(isClosedDate(schedule, "2026-12-24", "嘉義"), true);
  assert.equal(isBookable("2026-12-24", "14:00", TODAY, "09:00", schedule, "嘉義"), false);
  assert.ok(!menuDates(schedule, "嘉義").includes("2026-12-24"), "嘉義日期按鈕不該有 12/24");
  assert.ok(menuDates(schedule, "嘉義").includes("2026-12-25"), "嘉義其他日期照常");

  const chiayi = freeTextReply(schedule, "嘉義", "下禮拜四下午2點");
  assert.match(chiayi.text, /這天因故暫停面試/);
  assert.ok(!chiayi.actions.some((a) => a.type === "book"));

  const tapped = buildLineReply({
    text: "m:date:2026-12-24",
    today: TODAY,
    nowHm: "09:00",
    schedule,
    profile,
    pending: { menu: "book", step: "date", applyCity: "嘉義", interviewCity: "嘉義", name: "王小明", phone: "0912345678" },
  });
  assert.match(tapped.text, /這天因故暫停面試/);

  for (const city of ["台中", "桃園", "新竹", "彰化"]) {
    assert.equal(isClosedDate(schedule, "2026-12-24", city), false, city);
    assert.equal(isBookable("2026-12-24", "14:00", TODAY, "09:00", schedule, city), true, city);
    assert.ok(menuDates(schedule, city).includes("2026-12-24"), `${city} 日期按鈕仍有 12/24`);
    const reply = freeTextReply(schedule, city, "下禮拜四下午2點");
    const book = reply.actions.find((a) => a.type === "book");
    assert.ok(book, `${city} 應可直接預約：${reply.text}`);
    assert.equal(book.picked.date, "2026-12-24");
  }
});

test("沒傳 city 時 isClosedDate 只看全域（舊呼叫相容）", () => {
  const schedule = scheduleWith({ closedDates: ["2026-11-13"], closedDatesByCity: { 嘉義: ["2026-12-24"] } });
  assert.equal(isClosedDate(schedule, "2026-12-24"), false);
  assert.equal(isClosedDate(schedule, "2026-11-13"), true);
  assert.equal(isClosedDate(["2026-12-24"], "2026-12-24"), true, "陣列維持原行為");
  assert.deepEqual(closedDatesForCity(["2026-12-24"], "台中"), ["2026-12-24"]);
  assert.deepEqual(closedDatesForCity(null, "台中"), []);
});

/* ---------- 2. 全域 closedDates（舊格式） ---------- */
test("全域 closedDates 讓所有縣市都不能約", () => {
  const today = "2026-11-09"; // 2026-11-13 為本週五
  const schedule = scheduleWith({ closedDates: ["2026-11-13"] }); // 沒有 closedDatesByCity
  for (const city of OPEN_CITIES) {
    assert.equal(isClosedDate(schedule, "2026-11-13", city), true, city);
    assert.ok(!menuDates(schedule, city, today).includes("2026-11-13"), city);
    assert.ok(menuDates(schedule, city, today).includes("2026-11-12"), city);
  }
  assert.equal(isClosedDate(schedule, "2026-11-13", "南投"), true);
  const picked = parseTimeReply("禮拜五下午2點", {
    today,
    nowHm: "09:00",
    isoWeekdays: WEEK,
    closedDates: closedDatesForCity(schedule, "台中"),
  });
  assert.equal(picked.date, "2026-11-20", "跳過全域停面日");
});

/* ---------- 3. 全域＋分縣市並存、臺/台 正規化 ---------- */
test("全域 2026-11-13 與嘉義 2026-12-24 互不干擾，臺中/台中 相容", () => {
  const schedule = scheduleWith({ closedDates: ["2026-11-13"], closedDatesByCity: { 嘉義: ["2026-12-24"], 臺中: ["2026-12-25"] } });
  assert.deepEqual(closedDatesForCity(schedule, "嘉義"), ["2026-11-13", "2026-12-24"]);
  assert.deepEqual(closedDatesForCity(schedule, "台中"), ["2026-11-13", "2026-12-25"], "key 是 臺中 也讀得到");
  assert.deepEqual(closedDatesForCity(schedule, "臺中"), ["2026-11-13", "2026-12-25"]);
  assert.deepEqual(closedDatesForCity(schedule, "桃園"), ["2026-11-13"]);

  const normalized = scheduleWith({ closedDates: ["2026-11-13"], closedDatesByCity: { 台中: ["2026-12-25", "2026-12-25"] } });
  assert.equal(isClosedDate(normalized, "2026-12-25", "臺中"), true);
  assert.deepEqual(closedDatesForCity(normalized, "臺中"), ["2026-11-13", "2026-12-25"], "去重排序");

  for (const city of OPEN_CITIES) assert.equal(isClosedDate(schedule, "2026-11-13", city), true, city);
  assert.equal(isClosedDate(schedule, "2026-12-24", "台中"), false);
  assert.equal(isClosedDate(schedule, "2026-12-25", "嘉義"), false);
  assert.ok(menuDates(schedule, "台中").includes("2026-12-24"));
  assert.ok(!menuDates(schedule, "台中").includes("2026-12-25"));
  assert.ok(!menuDates(schedule, "嘉義").includes("2026-12-24"));
  assert.ok(menuDates(schedule, "嘉義").includes("2026-12-25"));
});

test("line-webhook 的 chat-offer.js 與 source 版逐位元一致", () => {
  const a = readFileSync(new URL("source/src/chat-offer.js", ROOT));
  const b = readFileSync(new URL("supabase/functions/line-webhook/chat-offer.js", ROOT));
  assert.ok(a.equals(b));
  assert.doesNotMatch(a.toString(), /schedule\?\.closedDates\s*\|\|/, "不應再直接讀全域 closedDates");
});

/* ---------- 4. board.js ---------- */
const BOARD = readFileSync(new URL("board.js", ROOT), "utf8");

function blockFrom(src, startIdx) {
  const open = src.indexOf("{", startIdx);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(startIdx, i + 1);
  }
  throw new Error("unbalanced block");
}
function fnSource(name) {
  const idx = BOARD.indexOf(`function ${name}(`);
  assert.ok(idx >= 0, `board.js 缺少 function ${name}`);
  return blockFrom(BOARD, idx);
}
function actBody(act) {
  const idx = BOARD.indexOf(`if (a === "${act}") {`);
  assert.ok(idx >= 0, `board.js 缺少 ${act} 處理`);
  return blockFrom(BOARD, idx);
}

const HELPERS = [
  "normCityName",
  "normalizeClosedDateList",
  "normalizeClosedDatesByCity",
  "normalizeClosedDates",
  "addClosedDate",
  "removeClosedDate",
  "closedDateRows",
  "isDateClosedGlobal",
  "isDateClosedCity",
  "isDateClosed",
];

/** 在沙箱裡跑 board.js 的 helper 與點擊處理（用假的 rpc／confirm／markDirty）。 */
function boardSandbox({ board, city = "嘉義", confirmAnswer = true, inputs = {} } = {}) {
  const log = { confirms: [], toasts: [], dirty: [], rpc: [] };
  const ctx = {
    CITIES: ["新竹", "桃園", "台中", "彰化", "嘉義", "南投", "雙北", "基隆", "宜蘭", "台南", "高雄"],
    board,
    bookings: [],
    candidates: [],
    dirty: false,
    KEY: "test",
    DEFAULT_TAICHUNG_WEEK: {},
    DEFAULT_TAICHUNG_ASSIGNMENTS: {},
    localStorage: { setItem() {} },
    currentCity: () => city,
    confirm: (msg) => (log.confirms.push(msg), confirmAnswer),
    toast: (msg) => log.toasts.push(msg),
    markDirty: (msg) => log.dirty.push(msg),
    render() {},
    syncOfferFromSchedule() {},
    loadCloud: async () => {},
    rpc: async (name, args) => log.rpc.push([name, structuredClone(args)]),
    guarded: (fn) => (ctx.pending = fn()),
    $: (sel) => (sel in inputs ? { value: inputs[sel] } : null),
    defaults: () => ({ directors: [], rules: [], assignments: {}, closedDates: [], closedDatesByCity: {}, officeIndex: 0 }),
    log,
  };
  vm.createContext(ctx);
  vm.runInContext(HELPERS.map(fnSource).join("\n") + "\nthis.__h = {" + HELPERS.join(",") + "};", ctx);
  const acts = ["close-day", "open-day", "add-closed-date", "remove-closed-date", "reset"];
  vm.runInContext(
    `this.__click = function (a, v) {\n${acts.map(actBody).join("\n")}\n};`,
    ctx,
  );
  return {
    ctx,
    h: ctx.__h,
    click: async (a, v) => {
      ctx.pending = null;
      ctx.__click(a, v);
      await ctx.pending;
      return ctx.board;
    },
    log,
  };
}

test("board.js 語法與靜態檢查", () => {
  for (const name of HELPERS) assert.match(BOARD, new RegExp(`function ${name}\\(`));
  assert.match(BOARD, /closedDatesByCity: \{\},/, "defaults() 有 closedDatesByCity");
  assert.equal((BOARD.match(/closedDatesByCity: normalizeClosedDatesByCity\(/g) || []).length, 2, "localStorage 還原與 loadCloud 都正規化");
  assert.match(fnSource("renderSchedule"), /const city = OFFICES\[r\.officeId\] \|\| currentCity\(\);[\s\S]*isDateClosed\(ymd, city\)/);
  assert.match(fnSource("renderSlotGrid"), /const city = OFFICES\[r\.officeId\] \|\| currentCity\(\);[\s\S]*isDateClosed\(ymd, city\)/);
  assert.match(fnSource("drawerOptions"), /isDateClosed\(date, city\)/);
  assert.match(fnSource("openDayDetail"), /全部縣市停面[\s\S]*isDateClosed\(date, currentCity\(\)\)/);
  assert.doesNotMatch(BOARD, /isDateClosed\((ymd|date)\)/, "所有 isDateClosed 呼叫都帶縣市");
  const panel = fnSource("renderClosedDates");
  for (const needle of ['id="closed-date-input"', 'type="date"', 'id="closed-date-scope"', 'data-act="add-closed-date"', 'data-act="remove-closed-date"', "全部縣市（颱風假／國定假）"])
    assert.ok(panel.includes(needle), needle);
  assert.match(fnSource("renderSchedule"), /renderClosedDates\(city\)/);
  const closeDay = actBody("close-day");
  assert.doesNotMatch(closeDay, /board\.closedDates\s*=/, "close-day 不寫全域");
  assert.match(closeDay, /addClosedDate\(board, ymd, city\)/);
  assert.match(closeDay, /其他縣市仍可預約/);
});

test("normalizeClosedDatesByCity 過濾非法縣市／日期並去重排序", () => {
  const { h } = boardSandbox({ board: {} });
  const out = h.normalizeClosedDatesByCity({
    嘉義: ["2026-12-24", "2026-12-24", "2026-12-01", "bad", ""],
    臺中: ["2026-12-25"],
    台中: ["2026-12-20"],
    苗栗: ["2026-12-24"],
    彰化: [],
    新竹: "2026-12-24",
  });
  assert.deepEqual(JSON.parse(JSON.stringify(out)), { 嘉義: ["2026-12-01", "2026-12-24"], 台中: ["2026-12-20", "2026-12-25"] });
  assert.deepEqual(JSON.parse(JSON.stringify(h.normalizeClosedDatesByCity(null))), {});
  assert.deepEqual(JSON.parse(JSON.stringify(h.normalizeClosedDatesByCity(["2026-12-24"]))), {});
  assert.deepEqual(Array.from(h.normalizeClosedDateList(["2026-12-24", "2026-11-13", "2026-11-13", 5])), ["2026-11-13", "2026-12-24"]);
});

test("board isDateClosed：全域或該縣市其一即停", () => {
  const board = { closedDates: ["2026-11-13"], closedDatesByCity: { 嘉義: ["2026-12-24"] } };
  const { h } = boardSandbox({ board, city: "嘉義" });
  assert.equal(h.isDateClosed("2026-12-24"), true, "預設用 currentCity()=嘉義");
  assert.equal(h.isDateClosed("2026-12-24", "台中"), false);
  assert.equal(h.isDateClosed("2026-11-13", "台中"), true);
  assert.equal(h.isDateClosedGlobal("2026-12-24"), false);
  assert.equal(h.isDateClosedCity("2026-12-24", "臺中"), false);
  assert.equal(h.isDateClosedCity("2026-12-24", "嘉義"), true);
  const rows = h.closedDateRows({ closedDates: ["2026-12-24"], closedDatesByCity: { 嘉義: ["2026-12-24", "2026-12-01"], 新竹: ["2026-12-24"] } });
  assert.deepEqual(JSON.parse(JSON.stringify(rows.map((r) => [r.date, r.label]))), [
    ["2026-12-01", "嘉義"],
    ["2026-12-24", "全部縣市"],
    ["2026-12-24", "新竹"],
    ["2026-12-24", "嘉義"],
  ]);
});

test("close-day 只寫該縣市，不寫全域", async () => {
  const board = { closedDates: ["2026-11-13"], closedDatesByCity: {} };
  const sb = boardSandbox({ board, city: "嘉義" });
  await sb.click("close-day", "2026-12-24");
  assert.deepEqual(Array.from(board.closedDates), ["2026-11-13"]);
  assert.deepEqual(Array.from(board.closedDatesByCity.嘉義), ["2026-12-24"]);
  assert.match(sb.log.confirms[0], /確定把 2026-12-24 標成「嘉義」停面？其他縣市仍可預約。/);
  assert.equal(sb.log.rpc[0][0], "xinghong_save_schedule");
  assert.deepEqual(sb.log.rpc[0][1].p_value.closedDates, ["2026-11-13"]);

  const cancelled = boardSandbox({ board: { closedDates: [], closedDatesByCity: {} }, confirmAnswer: false });
  await cancelled.click("close-day", "2026-12-24");
  assert.deepEqual(JSON.parse(JSON.stringify(cancelled.ctx.board.closedDatesByCity)), {});
});

test("open-day：只有縣市停面直接恢復；全域停面要先確認", async () => {
  const board = { closedDates: ["2026-11-13"], closedDatesByCity: { 嘉義: ["2026-12-24"], 台中: ["2026-12-24"] } };
  const sb = boardSandbox({ board, city: "嘉義" });
  await sb.click("open-day", "2026-12-24");
  assert.equal(sb.log.confirms.length, 0);
  assert.equal(board.closedDatesByCity.嘉義, undefined);
  assert.deepEqual(Array.from(board.closedDatesByCity.台中), ["2026-12-24"], "其他縣市不受影響");
  assert.equal(sb.log.dirty[0], "已恢復 嘉義 2026-12-24 可預約");

  const global = { closedDates: ["2026-11-13"], closedDatesByCity: { 嘉義: ["2026-11-13"] } };
  const no = boardSandbox({ board: global, city: "嘉義", confirmAnswer: false });
  await no.click("open-day", "2026-11-13");
  assert.match(no.log.confirms[0], /2026-11-13 目前是「全部縣市」停面，確定恢復全部縣市可預約？/);
  assert.deepEqual(Array.from(global.closedDates), ["2026-11-13"], "不同意就不動");

  const yes = boardSandbox({ board: global, city: "嘉義" });
  await yes.click("open-day", "2026-11-13");
  assert.deepEqual(Array.from(global.closedDates), []);
  assert.equal(global.closedDatesByCity.嘉義, undefined, "同時在縣市清單也一併移除");
});

test("新增／移除分縣市與全部縣市暫停日期", async () => {
  const board = { closedDates: [], closedDatesByCity: {} };
  const add = (date, scope) =>
    boardSandbox({ board, inputs: { "#closed-date-input": date, "#closed-date-scope": scope } }).click("add-closed-date");
  await add("2026-12-24", "嘉義");
  await add("2026-11-13", "all");
  await add("2026-12-26", "新竹");
  await add("2026-12-24", "嘉義"); // 重複不新增
  assert.deepEqual(JSON.parse(JSON.stringify(board)), {
    closedDates: ["2026-11-13"],
    closedDatesByCity: { 嘉義: ["2026-12-24"], 新竹: ["2026-12-26"] },
  });

  const bad = boardSandbox({ board, inputs: { "#closed-date-input": "", "#closed-date-scope": "all" } });
  await bad.click("add-closed-date");
  assert.match(bad.log.toasts[0], /請先選/);

  const rm = boardSandbox({ board });
  await rm.click("remove-closed-date", "2026-12-24|嘉義");
  assert.equal(board.closedDatesByCity.嘉義, undefined);
  await rm.click("remove-closed-date", "2026-11-13|all");
  assert.deepEqual(Array.from(board.closedDates), []);
  assert.match(rm.log.confirms.at(-1), /全部縣市/);
  assert.deepEqual(JSON.parse(JSON.stringify(board.closedDatesByCity)), { 新竹: ["2026-12-26"] });
  assert.equal(rm.log.dirty.length, 2, "新增／移除後都呼叫 markDirty 自動儲存");
});

test("reset 保留 closedDates 與 closedDatesByCity", async () => {
  const board = {
    directors: [],
    officeDetails: {},
    closedDates: ["2026-11-13"],
    closedDatesByCity: { 嘉義: ["2026-12-24"] },
    rules: [],
    assignments: {},
    officeIndex: 0,
  };
  const sb = boardSandbox({ board });
  const next = await sb.click("reset");
  assert.notEqual(next, board, "board 被換成 defaults()");
  assert.deepEqual(Array.from(next.closedDates), ["2026-11-13"]);
  assert.deepEqual(JSON.parse(JSON.stringify(next.closedDatesByCity)), { 嘉義: ["2026-12-24"] });
});

test("待套用 SQL 存在且為單一交易", () => {
  for (const f of ["apply.sql", "rollback.sql"]) {
    const sql = readFileSync(new URL(`supabase/pending-t192-closed-dates-by-city/${f}`, ROOT), "utf8");
    assert.equal((sql.match(/^begin;$/gm) || []).length, 1, f);
    assert.equal((sql.match(/^commit;$/gm) || []).length, 1, f);
    assert.match(sql, /'2026-12-24'/);
    assert.match(sql, /'嘉義'/);
    assert.match(sql, /key = 'schedule'/);
  }
});
