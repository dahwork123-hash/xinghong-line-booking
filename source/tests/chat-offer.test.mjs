import test from "node:test";
import assert from "node:assert/strict";
import {
  composeOffer,
  composeConfirm,
  composeReminder,
  composeInterviewNotice,
  composeDirectorNotice,
  composeHumanNotice,
  parseTimeReply,
  buildLineReply,
  classifyLineText,
  classifyBindText,
  extractCity,
  looksLikePersonName,
  parseCityAlias,
  DEFAULT_TAICHUNG_WEEK,
  TAICHUNG_OFFICE,
} from "../src/chat-offer.js";

test("offer text matches the current staff weekly times", () => {
  const text = composeOffer(DEFAULT_TAICHUNG_WEEK, TAICHUNG_OFFICE);
  assert.match(text, /禮拜一，上午11點、下午2點/);
  assert.match(text, /禮拜二，上午11點、下午2點或4點/);
  assert.match(text, /禮拜三，下午2點或4點/);
  assert.match(text, /禮拜四，上午11點、下午2點或4點/);
  assert.match(text, /禮拜五，下午2點或4點/);
  assert.match(text, /請問您哪個時段可以來面試呢\?/);
  assert.doesNotMatch(text, /文心路/);
  assert.doesNotMatch(text, /上午10點/);
});

test("staff interview notice includes time, place, and director", () => {
  const text = composeInterviewNotice({
    date: "2026-11-11",
    start: "14:00",
    end: "16:00",
    office: { address: "桃園市中壢區環北路400號13樓之六", arrival: "13樓進辦公室", weather: "颱風假暫停" },
    directorLabel: "桃一處 簡為倢",
  });
  assert.match(text, /已為您安排面試/);
  assert.match(text, /11\/11（禮拜三）下午2點到下午4點/);
  assert.match(text, /桃園市中壢區環北路400號13樓之六/);
  assert.match(text, /桃一處 簡為倢/);
  assert.match(text, /13樓進辦公室/);
  assert.match(text, /聯絡同仁/);
});

test("confirm reply includes address and arrival notes", () => {
  const text = composeConfirm();
  assert.match(text, /^好的，提供您面試地點:/);
  assert.match(text, /文心路四段698號6樓之1/);
  assert.match(text, /請自備原子筆/);
  assert.match(text, /團體面試/);
});

test("parses natural-language time replies onto the matching slot", () => {
  const picked = parseTimeReply("您好，禮拜一下午2點可以，謝謝", {
    today: "2026-09-11",
    nowHm: "22:00",
    isoWeekdays: DEFAULT_TAICHUNG_WEEK,
  });
  assert.equal(picked.ok, true);
  assert.equal(picked.date, "2026-09-14");
  assert.equal(picked.start, "14:00");
  assert.equal(picked.end, "16:00");
});

test("a half-past or minute reply never books the whole-hour slot", () => {
  const chiayi = { 3: ["16:00-18:00"], 4: ["16:00-18:00"] };
  const opts = { today: "2026-10-14", nowHm: "19:00", isoWeekdays: chiayi };
  for (const text of ["禮拜四，下午4點半", "禮拜四下午四點半", "禮拜四 16:30", "禮拜四下午4點15分", "禮拜四下午4點三十"]) {
    assert.equal(parseTimeReply(text, opts).ok, false, text);
  }
  assert.equal(parseTimeReply("禮拜四下午4點", opts).start, "16:00");
  const half = { 4: ["16:30-18:30"] };
  assert.equal(parseTimeReply("禮拜四下午4點半", { ...opts, isoWeekdays: half }).start, "16:30");
  assert.equal(parseTimeReply("禮拜四下午4點", { ...opts, isoWeekdays: half }).start, "16:30");
  const reply = buildLineReply({
    text: "禮拜四，下午4點半",
    today: "2026-10-14",
    nowHm: "19:00",
    applyCity: "嘉義",
    interviewCity: "嘉義",
    profile: { profileOk: true },
  });
  assert.ok(!reply.actions.some((a) => a.type === "book"));
  assert.match(reply.text, /沒有對到可預約的時段/);
  assert.doesNotMatch(reply.text, /跟您約/);
});

test("thanks or other chat does not resend the weekly offer script", () => {
  const booking = { interview_date: "2026-11-12", start_time: "14:00", end_time: "16:00" };
  const base = {
    today: "2026-11-10",
    nowHm: "17:19",
    applyCity: "台中",
    interviewCity: "台中",
    profile: { profileOk: true },
  };
  const thanks = buildLineReply({ ...base, text: "感謝", booking });
  assert.match(thanks.text, /不客氣/);
  assert.match(thanks.text, /您目前已預約 11\/12（禮拜四）下午2點/);
  assert.doesNotMatch(thanks.text, /跟您約/);
  assert.doesNotMatch(thanks.text, /沒有對到可預約的時段/);

  const missed = buildLineReply({ ...base, text: "禮拜八下午9點", booking });
  assert.match(missed.text, /您目前已預約/);
  assert.doesNotMatch(missed.text, /沒有對到可預約的時段/);
  assert.doesNotMatch(missed.text, /跟您約/);

  const other = buildLineReply({ ...base, text: "我知道了晚點再回", booking });
  assert.match(other.text, /您目前已預約/);
  assert.doesNotMatch(other.text, /跟您約/);

  const waiting = buildLineReply({ ...base, text: "感謝" });
  assert.match(waiting.text, /禮拜一下午2點/);
  assert.doesNotMatch(waiting.text, /跟您約/);
  assert.doesNotMatch(waiting.text, /請問您哪個時段可以來面試呢/);
});

test("accepts weekdays and hours written in Chinese, Arabic or full-width digits", () => {
  const opts = { today: "2026-09-11", nowHm: "22:00", isoWeekdays: DEFAULT_TAICHUNG_WEEK };
  const friday4 = [
    "禮拜5下午4點",
    "禮拜五下午四點",
    "星期5 下午4點",
    "週五 4點",
    "周5下午4點",
    "禮拜５下午４點",
    "禮拜5 4點",
    "禮拜五 16:00",
    "禮拜五下午4:00",
    "禮拜五 4pm",
    "禮拜五下午4时".replace("时", "時"),
  ];
  for (const text of friday4) {
    const picked = parseTimeReply(text, opts);
    assert.equal(picked.ok, true, text);
    assert.equal(picked.date, "2026-09-18", text);
    assert.equal(picked.start, "16:00", text);
  }
  const monday11 = parseTimeReply("禮拜1上午11點", opts);
  assert.equal(monday11.start, "11:00");
  assert.equal(monday11.date, "2026-09-14");
  const sunday = parseTimeReply("禮拜7下午2點", opts);
  assert.equal(sunday.ok, false);
});

test("彰化 single slot: 可以 books the coming one, 預約下周 books next week", () => {
  const schedule = {
    rules: [
      { officeId: "taichung", pool: "general", capacity: 5, isoWeekdays: DEFAULT_TAICHUNG_WEEK },
      { officeId: "changhua", pool: "general", capacity: 5, isoWeekdays: { 4: ["14:00-16:00"] } },
    ],
  };
  const base = { today: "2026-10-13", nowHm: "10:00", applyCity: "彰化", schedule, profile: { profileOk: true } };
  const book = (text, extra = {}) => {
    const r = buildLineReply({ ...base, ...extra, text });
    return r.actions.find((a) => a.type === "book")?.picked;
  };

  const yes = buildLineReply({ ...base, text: "可以" });
  assert.match(yes.text, /10\/15（禮拜四）下午2點/);
  assert.match(yes.text, /華山路37號/);
  assert.equal(book("可以！").date, "2026-10-15");
  assert.equal(book("好").date, "2026-10-15");
  assert.equal(book("預約下周").date, "2026-10-22");
  assert.equal(book("下週").date, "2026-10-22");
  assert.equal(book("下禮拜").date, "2026-10-22");
  assert.equal(book("下週四下午2點").date, "2026-10-22");
  assert.equal(book("禮拜四下午2點").date, "2026-10-15");

  assert.equal(book("可以", { today: "2026-10-15", nowHm: "15:00" }).date, "2026-10-22");

  const taichung = buildLineReply({ ...base, applyCity: "台中", text: "可以" });
  assert.equal(taichung.actions.find((a) => a.type === "book"), undefined);
});

test("uses this week's weekday when that slot is still upcoming", () => {
  const picked = parseTimeReply("禮拜三下午2點", {
    today: "2026-09-07",
    nowHm: "09:00",
    isoWeekdays: DEFAULT_TAICHUNG_WEEK,
  });
  assert.equal(picked.ok, true);
  assert.equal(picked.date, "2026-09-09");
  assert.equal(picked.start, "14:00");
});

test("reminder uses tomorrow's short date and start time", () => {
  const text = composeReminder("2026-09-12", "14:00");
  assert.match(text, /明天（9\/12）下午2點面試/);
  assert.match(text, /文心路四段698號6樓之1/);
});

test("reminder template placeholders are filled per city copy", () => {
  const text = composeReminder("2026-09-12", "11:00", TAICHUNG_OFFICE, "提醒：{{date}} {{time}}\n{{address}}");
  assert.equal(text, "提醒：9/12 上午11點\n台中市北屯區文心路四段698號6樓之1");
});

test("skips today's slot after the one-hour cutoff", () => {
  const picked = parseTimeReply("禮拜一下午2點", {
    today: "2026-09-14",
    nowHm: "13:00",
    isoWeekdays: DEFAULT_TAICHUNG_WEEK,
  });
  assert.equal(picked.ok, true);
  assert.equal(picked.date, "2026-09-21");
});

test("keeps today's slot before the one-hour cutoff", () => {
  const picked = parseTimeReply("禮拜一下午2點", {
    today: "2026-09-14",
    nowHm: "12:30",
    isoWeekdays: DEFAULT_TAICHUNG_WEEK,
  });
  assert.equal(picked.date, "2026-09-14");
});

test("combines rich-menu commands with natural-language booking", () => {
  assert.equal(classifyLineText("常見問題").kind, "faq");
  assert.equal(classifyLineText("聯絡同仁").kind, "human");
  const contact = buildLineReply({ text: "聯絡同仁", today: "2026-09-13" });
  assert.deepEqual(contact.actions, [{ type: "notify_human" }]);
  assert.match(contact.text, /已通知招募同仁/);
  const faq = buildLineReply({ text: "工作內容", today: "2026-09-13" });
  assert.match(faq.text, /社會住宅/);
  const paused = buildLineReply({ text: "請問薪水多少", today: "2026-09-13", humanMode: true });
  assert.equal(paused.silent, true);
  const resumed = buildLineReply({ text: "預約面試", today: "2026-09-13", humanMode: true });
  assert.match(resumed.text, /哪個縣市/);
  assert.equal(resumed.actions[0].type, "auto");
  const mineResumed = buildLineReply({ text: "我的預約", today: "2026-09-13", humanMode: true });
  assert.equal(mineResumed.actions[0].type, "auto");
  const ask = buildLineReply({ text: "預約面試", today: "2026-09-13" });
  assert.match(ask.text, /哪個縣市/);
  assert.equal(ask.actions.length, 0);
  const custom = buildLineReply({
    text: "台中",
    today: "2026-09-13",
    customOffer: "自訂約訪文案",
    profile: { profileOk: true },
  });
  assert.match(custom.text, /自訂約訪文案/);
  assert.equal(custom.actions[0].type, "touch");
  assert.equal(custom.actions[0].city, "台中");
});

test("asks for city before booking a timeslot", () => {
  const missing = buildLineReply({
    text: "您好，禮拜一下午2點可以，謝謝",
    today: "2026-09-11",
    nowHm: "22:00",
  });
  assert.match(missing.text, /哪個縣市/);
  assert.equal(missing.actions.length, 0);

  const book = buildLineReply({
    text: "您好，禮拜一下午2點可以，謝謝",
    today: "2026-09-11",
    nowHm: "22:00",
    applyCity: "台中",
    profile: { profileOk: true },
  });
  assert.equal(book.actions[0].type, "book");
  assert.equal(book.actions[0].picked.start, "14:00");
  assert.equal(book.actions[0].picked.officeId, "taichung");
});

test("shows that city's slots after the applicant picks a city", () => {
  const chiayi = buildLineReply({
    text: "嘉義",
    today: "2026-09-13",
    schedule: {
      rules: [{ officeId: "chiayi", pool: "general", capacity: 5, isoWeekdays: { 3: ["16:00-18:00"], 4: ["16:00-18:00"] } }],
    },
    profile: { profileOk: true },
  });
  assert.match(chiayi.text, /禮拜三，下午4點/);
  assert.doesNotMatch(chiayi.text, /上海路/);
  assert.doesNotMatch(chiayi.text, /禮拜一/);

  const hsinchu = buildLineReply({
    text: "禮拜四下午2點",
    today: "2026-09-14",
    nowHm: "10:00",
    applyCity: "新竹",
    profile: { profileOk: true },
  });
  assert.equal(hsinchu.actions[0].type, "book");
  assert.equal(hsinchu.actions[0].picked.date, "2026-09-17");
  assert.equal(hsinchu.actions[0].picked.officeId, "hsinchu");
  assert.match(hsinchu.text, /光明五街342號2樓/);

  const nantou = buildLineReply({ text: "南投", today: "2026-09-13", profile: { profileOk: true } });
  assert.match(nantou.text, /台中或彰化面試/);
  assert.equal(nantou.actions[0].interviewCity, "");

  const nantouToChanghua = buildLineReply({
    text: "2",
    today: "2026-09-13",
    applyCity: "南投",
    profile: { profileOk: true },
  });
  assert.equal(nantouToChanghua.actions[0].interviewCity, "彰化");
  assert.match(nantouToChanghua.text, /禮拜四/);

  const nantouSwitch = buildLineReply({
    text: "新竹",
    today: "2026-09-13",
    applyCity: "南投",
    profile: { profileOk: true },
  });
  assert.equal(nantouSwitch.actions[0].city, "新竹");
  assert.equal(nantou.actions[0].city, "南投");

  const nantouToTaichung = buildLineReply({
    text: "1",
    today: "2026-09-13",
    applyCity: "南投",
    profile: { profileOk: true },
    customOffer: "台中約訪文案",
  });
  assert.match(nantouToTaichung.text, /台中約訪文案/);
  assert.equal(nantouToTaichung.actions[0].interviewCity, "台中");

  const taoyuan = buildLineReply({ text: "桃園", today: "2026-09-13", profile: { profileOk: true } });
  assert.match(taoyuan.text, /尚未排可預約時段/);
  assert.equal(taoyuan.actions[0].city, "桃園");
});

test("uses a staff-edited interview address when confirming a booking", () => {
  const reply = buildLineReply({
    text: "禮拜一下午2點",
    today: "2026-09-14",
    nowHm: "10:00",
    applyCity: "台中",
    profile: { profileOk: true },
    schedule: {
      officeDetails: { taichung: { address: "自訂面試地點123號" } },
    },
  });
  assert.match(reply.text, /自訂面試地點123號/);
});

test("sends that city's address only after the applicant books a slot", () => {
  const schedule = {
    rules: [{ officeId: "taoyuan", pool: "general", capacity: 5, isoWeekdays: { 1: ["14:00-16:00"], 3: ["14:00-16:00"] } }],
    lineOffers: {
      taoyuan: "您好，以下為可預約時段\n\n禮拜一，下午2點\n禮拜三，下午2點\n\n請直接回覆可以面試時段",
    },
    officeDetails: { taoyuan: { address: "桃園市中壢區環北路400號13樓之六" } },
  };
  const offer = buildLineReply({ text: "桃園", today: "2026-09-14", schedule, profile: { profileOk: true } });
  assert.match(offer.text, /禮拜一，下午2點/);
  assert.doesNotMatch(offer.text, /環北路/);
  assert.doesNotMatch(offer.text, /文心路/);

  const book = buildLineReply({
    text: "禮拜三下午兩點",
    today: "2026-09-14",
    nowHm: "10:00",
    applyCity: "桃園",
    profile: { profileOk: true },
    schedule,
  });
  const booked = book.actions.find((a) => a.type === "book");
  assert.equal(booked.picked.officeId, "taoyuan");
  assert.equal(booked.picked.city, "桃園");
  assert.match(book.text, /環北路400號13樓之六/);
  assert.doesNotMatch(book.text, /文心路/);
});

test("asks for name and phone, then shows slots without asking for a job", () => {
  const city = buildLineReply({ text: "台中", today: "2026-09-14" });
  assert.match(city.text, /真實姓名/);
  assert.doesNotMatch(city.text, /哪個時段/);

  const name = buildLineReply({
    text: "王小明",
    today: "2026-09-14",
    applyCity: "台中",
    profile: { namePicked: false },
  });
  assert.equal(name.actions[0].name, "王小明");
  assert.match(name.text, /手機號碼/);

  const phone = buildLineReply({
    text: "0912-345-678",
    today: "2026-09-14",
    applyCity: "台中",
    profile: { namePicked: true, name: "王小明" },
  });
  assert.equal(phone.actions[0].phone, "0912345678");
  assert.match(phone.text, /請問您哪個時段可以來面試呢/);
  assert.doesNotMatch(phone.text, /應徵哪個職位/);

  const numbered = buildLineReply({
    text: "2",
    today: "2026-09-14",
    applyCity: "台中",
    profile: { namePicked: true, name: "王小明", phone: "0912345678" },
  });
  assert.notEqual(numbered.actions[0]?.type, "touch");
  assert.doesNotMatch(numbered.text, /應徵哪個職位/);

  const job = buildLineReply({
    text: "儲備主管",
    today: "2026-09-14",
    applyCity: "台中",
    profile: { namePicked: true, name: "王小明", phone: "0912345678" },
  });
  assert.equal(job.actions[0].job, "儲備主管");
  assert.match(job.text, /請問您哪個時段可以來面試呢/);
  assert.equal(classifyLineText("社宅顧問").value, "社宅顧問");

  const tooSoon = buildLineReply({
    text: "禮拜一下午2點",
    today: "2026-09-14",
    nowHm: "10:00",
    applyCity: "台中",
  });
  assert.equal(tooSoon.actions[0].type, "pending");
  assert.match(tooSoon.text, /真實姓名/);
});

test("我的預約 shows the live slot and ignores leftover past bookings", () => {
  assert.equal(classifyLineText("我的面試").kind, "mine");
  assert.equal(classifyLineText("我的預約\u200b").kind, "mine");
  const past = { interview_date: "2026-09-21", start_time: "14:00" };
  const empty = buildLineReply({
    text: "我的預約",
    today: "2026-09-22",
    nowHm: "21:59",
    booking: past,
    applyCity: "桃園",
  });
  assert.match(empty.text, /沒有尚未開始的有效預約/);
  assert.doesNotMatch(empty.text, /哪個縣市/);

  const live = buildLineReply({
    text: "我的預約",
    today: "2026-09-22",
    nowHm: "21:59",
    booking: { interview_date: "2026-09-28", start_time: "14:00" },
    applyCity: "桃園",
  });
  assert.match(live.text, /您目前已預約 9\/28（禮拜一）下午2點/);
});

test("expired bookings do not block a new 預約面試", () => {
  const past = {
    interview_date: "2026-09-21",
    start_time: "14:00",
  };
  const retry = buildLineReply({
    text: "預約面試",
    today: "2026-09-22",
    nowHm: "21:45",
    booking: past,
    applyCity: "桃園",
    profile: { profileOk: true },
  });
  assert.match(retry.text, /哪個縣市/);
  assert.doesNotMatch(retry.text, /您目前已預約/);

  const stillOn = buildLineReply({
    text: "預約面試",
    today: "2026-09-21",
    nowHm: "13:00",
    booking: past,
  });
  assert.match(stillOn.text, /您目前已預約/);
});

test("closedDates skip typhoon days when booking a weekday", () => {
  const closed = ["2026-09-15"]; // Tuesday
  const picked = parseTimeReply("禮拜二下午2點", {
    today: "2026-09-14",
    nowHm: "10:00",
    isoWeekdays: DEFAULT_TAICHUNG_WEEK,
    closedDates: closed,
  });
  assert.equal(picked.ok, true);
  assert.equal(picked.date, "2026-09-22");
});

test("the slot's director decides which Taichung office the applicant goes to", () => {
  const schedule = {
    rules: [
      {
        officeId: "taichung",
        pool: "general",
        capacity: 5,
        isoWeekdays: { 2: ["11:00-13:00", "14:00-16:00", "16:00-18:00"] },
      },
    ],
    officeDetails: {
      taichung: {
        label: "文心路",
        extras: [{ id: "taichung-extra-1", label: "台中路", address: "台中市東區台中路77號" }],
      },
    },
    directors: [
      { id: "d-wx", name: "童翊桓", officeId: "taichung", branchId: "taichung" },
      { id: "d-tz", name: "蘇睿雅", officeId: "taichung", branchId: "taichung-extra-1" },
      { id: "d-none", name: "吳震", officeId: "taichung" },
    ],
    assignments: {
      "taichung|general|2|11:00": "d-wx",
      "taichung|general|2|14:00": "d-tz",
      "taichung|general|2|16:00": "d-none",
    },
  };
  const offer = buildLineReply({ text: "台中", today: "2026-09-14", schedule, profile: { profileOk: true } });
  assert.doesNotMatch(offer.text, /哪一間|請回：1/);
  assert.match(offer.text, /禮拜二，上午11點\(文心路-童翊桓\)、下午2點\(台中路-蘇睿雅\)或4點\(文心路-吳震\)/);

  const book = buildLineReply({
    text: "禮拜二下午2點",
    today: "2026-09-14",
    nowHm: "10:00",
    applyCity: "台中",
    interviewCity: "台中",
    schedule,
    profile: { profileOk: true },
  });
  assert.match(book.text, /台中路77號/);
  assert.equal(book.actions.find((a) => a.type === "touch").officeId, "taichung-extra-1");
  assert.equal(book.actions.find((a) => a.type === "book").picked.branchId, "taichung-extra-1");

  const later = buildLineReply({
    text: "禮拜二下午4點",
    today: "2026-09-14",
    nowHm: "10:00",
    applyCity: "台中",
    interviewCity: "台中",
    schedule,
    profile: { profileOk: true, officeId: "taichung-extra-1" },
  });
  assert.match(later.text, /文心路四段698號/);

  const mine = buildLineReply({
    text: "我的預約",
    today: "2026-09-14",
    nowHm: "10:00",
    applyCity: "台中",
    interviewCity: "台中",
    schedule,
    profile: { profileOk: true },
    booking: { interview_date: "2026-09-15", start_time: "11:00", director_id: "d-tz" },
  });
  assert.match(mine.text, /台中路77號/);

  const pendingDone = buildLineReply({
    text: "社宅顧問",
    today: "2026-09-14",
    nowHm: "10:00",
    applyCity: "台中",
    interviewCity: "台中",
    schedule,
    profile: { name: "王小明", namePicked: true, phone: "0912345678" },
    pending: { date: "2026-09-15", start: "14:00", end: "16:00", officeId: "taichung", city: "台中" },
  });
  assert.match(pendingDone.text, /台中路77號/);
  assert.equal(pendingDone.actions.find((a) => a.type === "book").picked.branchId, "taichung-extra-1");
});

test("tap menu walks through city, date, time, place, then confirm", () => {
  const schedule = {
    rules: [{ officeId: "taichung", pool: "general", capacity: 5, isoWeekdays: DEFAULT_TAICHUNG_WEEK }],
  };
  const today = "2026-11-16";
  const profile = { namePicked: true, name: "王小明", phone: "0912345678" };
  const hello = buildLineReply({ text: "m:hello", today });
  assert.deepEqual(
    hello.quickReplies.map((item) => item.label),
    ["預約／取消", "我的面試", "人工服務"],
  );

  const menu = buildLineReply({ text: "預約／取消", today });
  assert.deepEqual(
    menu.quickReplies.map((item) => item.data),
    ["m:reserve", "m:cancel"],
  );

  const cities = buildLineReply({ text: "m:reserve", today, nowHm: "09:00", profile, schedule });
  assert.deepEqual(
    cities.quickReplies.map((item) => item.label),
    ["台中", "彰化", "南投", "桃園", "新竹", "嘉義", "雙北", "基隆", "宜蘭", "台南", "高雄"],
  );

  const nantou = buildLineReply({
    text: "m:city:南投",
    today,
    nowHm: "09:00",
    profile,
    schedule,
    pending: { menu: "book", step: "city", name: "王小明", phone: "0912345678" },
  });
  assert.match(nantou.text, /台中或彰化/);
  assert.deepEqual(
    nantou.quickReplies.map((item) => item.label),
    ["台中", "彰化"],
  );

  const dates = buildLineReply({
    text: "m:city:台中",
    today,
    nowHm: "09:00",
    profile,
    schedule,
    pending: { menu: "book", step: "city", name: "王小明", phone: "0912345678" },
  });
  const dateData = dates.quickReplies.find((item) => item.data.startsWith("m:date:"))?.data;
  assert.ok(dateData);
  const times = buildLineReply({
    text: dateData,
    today,
    nowHm: "09:00",
    profile,
    schedule,
    pending: { menu: "book", step: "date", name: "王小明", phone: "0912345678", applyCity: "台中", interviewCity: "台中" },
  });
  assert.ok(times.quickReplies.some((item) => item.data === "m:time:14:00-16:00"));
  const places = buildLineReply({
    text: "m:time:14:00-16:00",
    today,
    nowHm: "09:00",
    profile,
    schedule,
    pending: {
      menu: "book",
      step: "time",
      name: "王小明",
      phone: "0912345678",
      applyCity: "台中",
      interviewCity: "台中",
      date: dateData.slice("m:date:".length),
    },
  });
  assert.deepEqual(
    places.quickReplies.map((item) => item.label),
    ["北屯文心路", "東區台中路"],
  );
  assert.deepEqual(
    places.quickReplies.map((item) => item.data),
    ["m:place:taichung", "m:place:taichung-road"],
  );
  assert.deepEqual(
    places.quickReplies.map((item) => item.displayText),
    ["台中市北屯區文心路四段698號6樓之1", "台中市東區台中路77號R樓（7樓）"],
  );
  const review = buildLineReply({
    text: "m:place:taichung-road",
    today,
    nowHm: "09:00",
    profile,
    schedule,
    pending: {
      menu: "book",
      step: "place",
      name: "王小明",
      phone: "0912345678",
      applyCity: "台中",
      interviewCity: "台中",
      date: dateData.slice("m:date:".length),
      start: "14:00",
      end: "16:00",
    },
  });
  assert.match(review.text, /請核對預約資訊/);
  assert.match(review.text, /台中路77號/);
  assert.deepEqual(
    review.quickReplies.map((item) => item.label),
    ["確認", "修改日期"],
  );
  const done = buildLineReply({
    text: "m:ok",
    today,
    nowHm: "09:00",
    profile,
    schedule,
    pending: review.actions.find((item) => item.type === "pending").picked,
  });
  assert.equal(done.actions.find((item) => item.type === "book").picked.start, "14:00");
  assert.match(done.text, /已為您完成預約/);
  assert.doesNotMatch(done.text, /沒有對到可預約的時段/);

  const again = buildLineReply({
    text: "m:redate",
    today,
    nowHm: "09:00",
    profile,
    schedule,
    pending: review.actions.find((item) => item.type === "pending").picked,
  });
  assert.match(again.text, /面試日期/);
  assert.ok(again.quickReplies[0].data.startsWith("m:date:"));

  const staff = buildLineReply({ text: "m:human", today });
  assert.equal(staff.actions[0].type, "human");
  assert.match(staff.text, /@064lhzfu/);
});

test("foreign applicants booking an interview still go to staff", () => {
  const english = buildLineReply({
    text: "Hi, I want to book an interview",
    today: "2026-11-17",
    applyCity: "台中",
    profile: { profileOk: true },
  });
  assert.equal(english.actions[0].type, "human");
  assert.match(english.text, /招募同仁/);
  assert.doesNotMatch(english.text, /沒有對到可預約的時段/);

  const stated = buildLineReply({
    text: "我是外籍，想預約面試",
    today: "2026-11-17",
    applyCity: "台中",
    profile: { profileOk: true },
  });
  assert.equal(stated.actions[0].type, "human");

  const local = buildLineReply({
    text: "禮拜一下午2點",
    today: "2026-11-17",
    nowHm: "10:00",
    applyCity: "台中",
    profile: { profileOk: true },
  });
  assert.equal(local.actions.find((a) => a.type === "book")?.picked.start, "14:00");
});

test("questions go to staff as pending", () => {
  const q = buildLineReply({
    text: "請問面試要帶什麼嗎",
    today: "2026-09-22",
    applyCity: "台中",
    profile: { profileOk: true },
  });
  assert.equal(q.actions[0].type, "human");
  assert.match(q.text, /招募同仁/);
  const book = buildLineReply({
    text: "請問可以預約面試嗎",
    today: "2026-09-22",
    profile: { profileOk: true },
  });
  assert.notEqual(book.actions[0]?.type, "human");
});

test("binds a director LINE account from a six-digit code", () => {
  assert.deepEqual(classifyBindText("綁定 123456"), { kind: "bind", code: "123456" });
  assert.deepEqual(classifyBindText("解除綁定"), { kind: "unbind" });
});

test("director notices include applicant name phone and job", () => {
  const text = composeDirectorNotice(
    "booked",
    {
      name: "王小明",
      phone: "0912345678",
      job: "社宅顧問",
      apply_city: "桃園",
      interview_date: "2026-09-16",
      start_time: "14:00",
      director_label: "中一處 黃岳澤",
    },
    { address: "桃園市中壢區環北路400號13樓之六" },
  );
  assert.match(text, /【新面試預約】/);
  assert.match(text, /王小明/);
  assert.match(text, /0912345678/);
  assert.match(text, /社宅顧問/);
  assert.match(text, /環北路400號13樓之六/);
  assert.match(composeDirectorNotice("twoh", { name: "王小明", interview_date: "2026-09-16", start_time: "14:00" }), /兩小時後/);
});

test("轉人工 notice tells staff who asked and what they said", () => {
  const text = composeHumanNotice(
    { name: "王小明", phone: "0912345678", line_name: "小明", apply_city: "台中" },
    "請問面試要帶什麼嗎",
  );
  assert.match(text, /【面試者轉人工】/);
  assert.match(text, /王小明/);
  assert.match(text, /0912345678/);
  assert.match(text, /LINE名稱：小明/);
  assert.match(text, /訊息：請問面試要帶什麼嗎/);
  assert.match(composeHumanNotice({}, ""), /姓名：未填/);
});

// 模擬 line-webhook/index.ts：city 意圖先 rememberCity，再依 touch 動作更新候選人。
function lineSession(candidate) {
  const state = { applyCity: "", interviewCity: "", source: "其他", name: "", phone: "", namePicked: false, ...candidate };
  const send = (text, opts = {}) => {
    const intent = classifyLineText(text);
    const applyingNantou = state.applyCity === "南投" && !state.interviewCity;
    if (intent.kind === "city" && !(applyingNantou && (intent.value === "台中" || intent.value === "彰化"))) {
      state.applyCity = intent.value;
    }
    const reply = buildLineReply({
      text,
      today: "2026-12-21",
      nowHm: "09:00",
      applyCity: state.applyCity,
      interviewCity: state.interviewCity,
      candidateSource: state.source,
      profile: { name: state.name, phone: state.phone, namePicked: state.namePicked },
      ...opts,
    });
    for (const action of reply.actions || []) {
      if (action.type !== "touch") continue;
      if (action.city) state.applyCity = action.city;
      if (action.interviewCity !== undefined) state.interviewCity = action.interviewCity;
      if (action.name) Object.assign(state, { name: action.name, namePicked: true });
      if (action.phone) state.phone = action.phone;
    }
    return reply;
  };
  return { state, send };
}

const HSINCHU_OFFER = buildLineReply({
  text: "新竹",
  today: "2026-12-21",
  nowHm: "09:00",
  profile: { profileOk: true },
}).text.replace("好的，已記下新竹。\n\n", "");

test("Ada Chiu：預約面試 → 竹北 → 姓名 → 手機，吐新竹時段且不出現台中", () => {
  // 第一次傳訊息時 LINE 自動建立候選人，資料庫把 apply_city 預設成「台中」。
  const { state, send } = lineSession({ applyCity: "台中", source: "其他" });

  const ask = send("預約面試");
  assert.match(ask.text, /哪個縣市/);

  const city = send("竹北");
  assert.deepEqual(classifyLineText("竹北"), { kind: "city", value: "新竹" });
  assert.match(city.text, /已記下新竹/);
  assert.match(city.text, /真實姓名/);
  assert.deepEqual(city.actions, [{ type: "touch", city: "新竹", interviewCity: "新竹", officeId: "" }]);
  assert.equal(state.applyCity, "新竹");
  assert.equal(state.interviewCity, "新竹");
  assert.equal(state.namePicked, false, "竹北不可被當成姓名");
  assert.equal(state.name, "", "竹北不可寫入姓名");
  assert.doesNotMatch(city.text, /已記下姓名/);

  const name = send("Ada Chiu");
  assert.deepEqual(name.actions, [{ type: "touch", name: "Ada Chiu" }], "Ada Chiu 要存成姓名，不轉人工");
  assert.equal(state.name, "Ada Chiu");
  assert.equal(state.namePicked, true);
  assert.match(name.text, /已記下姓名/);
  assert.match(name.text, /手機號碼/);
  assert.equal(state.interviewCity, "新竹");

  const phone = send("0912345678");
  assert.equal(state.phone, "0912345678");
  assert.ok(phone.text.endsWith(HSINCHU_OFFER), phone.text);
  assert.match(phone.text, /請問您哪個時段可以來面試呢/);
  assert.match(phone.text, /禮拜二，下午2點/);
  assert.match(phone.text, /禮拜四，下午2點/);
  assert.doesNotMatch(phone.text, /台中|臺中|北屯|東區|文心路|台中路|禮拜一|上午11點/);
});

test("各縣市鄉鎮市區別名單獨回覆都辨識成縣市", () => {
  const cases = {
    竹北: "新竹", 竹北市: "新竹", 新竹竹北: "新竹", 新竹縣竹北市: "新竹", 湖口鄉: "新竹", 新竹市: "新竹", 新竹東區: "新竹",
    中壢: "桃園", 中壢區: "桃園", 桃園市中壢區: "桃園", 青埔: "桃園", 南崁: "桃園",
    北屯: "台中", 北屯區: "台中", 臺中: "台中", 臺中北屯: "台中", 台中市: "台中", 東區: "台中", 大安區: "台中",
    員林: "彰化", 員林市: "彰化", 鹿港鎮: "彰化", 彰化縣: "彰化",
    草屯: "南投", 草屯鎮: "南投", 埔里: "南投", 信義鄉: "南投",
    民雄: "嘉義", 民雄鄉: "嘉義", 阿里山: "嘉義", 嘉義市: "嘉義",
    雙北: "雙北", 台北: "雙北", 臺北: "雙北", 台北市: "雙北", 新北: "雙北", 新北市: "雙北", 板橋: "雙北", 板橋區: "雙北",
    基隆: "基隆", 基隆市: "基隆", 七堵: "基隆",
    宜蘭: "宜蘭", 宜蘭縣: "宜蘭", 羅東: "宜蘭",
    台南: "台南", 臺南: "台南", 台南市: "台南", 永康: "台南",
    高雄: "高雄", 高雄市: "高雄", 鳳山: "高雄",
  };
  for (const [text, city] of Object.entries(cases)) {
    assert.deepEqual(classifyLineText(text), { kind: "city", value: city }, text);
    assert.equal(parseCityAlias(text), city, text);
    assert.equal(extractCity(text), city, text);
    assert.equal(looksLikePersonName(text), false, text);
  }
});

test("帶地點意圖的短句也能辨識縣市並直接記下", () => {
  const cases = {
    我在竹北: "新竹",
    想在竹北面試: "新竹",
    我想在中壢面試: "桃園",
    想在中壢面試: "桃園",
    中壢可以嗎: "桃園",
    預約北屯: "台中",
    我住員林: "彰化",
    在草屯面試可以嗎: "南投",
    我在臺中北屯: "台中",
    我住中壢區附近想約面試: "桃園",
  };
  for (const [text, city] of Object.entries(cases)) {
    assert.equal(extractCity(text), city, text);
    assert.equal(looksLikePersonName(text), false, text);
  }

  const reply = buildLineReply({ text: "我在竹北", today: "2026-12-21", nowHm: "09:00" });
  assert.match(reply.text, /已記下新竹/);
  assert.deepEqual(reply.actions[0], { type: "touch", city: "新竹", interviewCity: "新竹", officeId: "" });

  const question = buildLineReply({ text: "中壢可以嗎", today: "2026-12-21", nowHm: "09:00", profile: { profileOk: true } });
  assert.equal(question.actions[0].city, "桃園");
  assert.ok(!question.actions.some((a) => a.type === "human"), "中壢可以嗎 不是要轉人工的問題");

  const nantou = buildLineReply({ text: "北屯", today: "2026-12-21", applyCity: "南投", profile: { profileOk: true } });
  assert.deepEqual(nantou.actions[0], { type: "touch", interviewCity: "台中", officeId: "" });
});

test("姓名防呆：地名不是姓名，含地名字的真實姓名照常存下", () => {
  const places = ["竹北", "竹北市", "中壢區", "台北", "臺北市", "高雄市", "新北", "台南", "屏東縣", "花蓮", "金門縣", "馬祖", "大安", "和平區"];
  for (const place of places) assert.equal(looksLikePersonName(place), false, place);

  for (const name of ["陳大安", "林和平", "王清水", "張大雅", "李竹山", "吳中埔", "趙永靖"]) {
    assert.equal(looksLikePersonName(name), true, name);
    assert.equal(classifyLineText(name).kind, "chat", name);
    assert.equal(parseCityAlias(name), "", name);
    assert.equal(extractCity(name), "", name);

    const { state, send } = lineSession({ applyCity: "台中", interviewCity: "台中" });
    const reply = send(name);
    assert.equal(state.name, name);
    assert.equal(state.applyCity, "台中");
    assert.match(reply.text, /已記下姓名/);
  }
  assert.equal(extractCity("王清水可以嗎"), "");
});

test("LINE 自動建立候選人的預設台中不算數：填完姓名手機後先問縣市", () => {
  const fresh = lineSession({ applyCity: "台中", interviewCity: "", source: "其他" });
  assert.match(fresh.send("陳大安").text, /手機號碼/);
  const phone = fresh.send("0912345678");
  assert.match(phone.text, /哪個縣市/);
  assert.doesNotMatch(phone.text, /請問您哪個時段/);
  assert.doesNotMatch(phone.text, /禮拜一/);

  const time = buildLineReply({
    text: "禮拜二下午2點",
    today: "2026-12-21",
    nowHm: "09:00",
    applyCity: "台中",
    candidateSource: "其他",
    profile: { profileOk: true },
  });
  assert.match(time.text, /哪個縣市/);
  assert.ok(!time.actions.some((a) => a.type === "book"));

  // 透過 LINE 選過台中，或 104 匯入／舊資料（無 source）的台中候選人，照常吐台中時段。
  const kept = [
    { applyCity: "台中", interviewCity: "台中", source: "其他" },
    { applyCity: "台中", interviewCity: "", source: "104" },
    { applyCity: "台中", interviewCity: "", source: "" },
  ];
  for (const candidate of kept) {
    const s = lineSession(candidate);
    s.send("陳大安");
    const offer = s.send("0912345678");
    assert.match(offer.text, /請問您哪個時段可以來面試呢/, JSON.stringify(candidate));
    assert.match(offer.text, /禮拜一，上午11點、下午2點/, JSON.stringify(candidate));
  }
});

test("問姓名時英文姓名照常存下；英文句子仍轉人工", () => {
  const opts = { today: "2026-12-21", nowHm: "09:00", interviewCity: "新竹", applyCity: "新竹" };
  const ada = buildLineReply({ text: " Ada  Chiu ", ...opts });
  assert.deepEqual(ada.actions, [{ type: "touch", name: "Ada Chiu" }]);
  assert.match(ada.text, /手機號碼/);

  const sentence = buildLineReply({ text: "Hi, I want to book an interview", ...opts });
  assert.equal(sentence.actions[0].type, "human");

  const done = buildLineReply({ text: "Ada Chiu", ...opts, profile: { profileOk: true } });
  assert.equal(done.actions[0].type, "human", "不是在問姓名時，英文訊息維持轉人工");
});

test("新增面試區域預設沒有每週時段，容量與其他縣市相同", async () => {
  const { DEFAULT_CITY_RULES, CITY_TO_OFFICE, OFFICES, officeForCity } = await import("../src/chat-offer.js");
  for (const [city, officeId] of [
    ["雙北", "shuangbei"],
    ["基隆", "keelung"],
    ["宜蘭", "yilan"],
    ["台南", "tainan"],
    ["高雄", "kaohsiung"],
  ]) {
    const rule = DEFAULT_CITY_RULES.find((item) => item.officeId === officeId);
    assert.ok(rule, officeId);
    assert.equal(rule.capacity, 5);
    assert.deepEqual(rule.isoWeekdays, {});
    assert.equal(CITY_TO_OFFICE[city], officeId);
    assert.equal(OFFICES[officeId].city, city);
    assert.match(OFFICES[officeId].address, /請依招募同仁通知/);
    assert.equal(officeForCity(city).id, officeId);
  }
  assert.equal(officeForCity("台北").id, "shuangbei");
  assert.equal(officeForCity("新北").id, "shuangbei");
  assert.equal(officeForCity("台中").id, "taichung");
  assert.equal(parseCityAlias("大安區"), "台中");
  assert.equal(parseCityAlias("信義鄉"), "南投");
});

test("新區域尚無時段時，按鈕流程提示改選其他縣市", () => {
  const reply = buildLineReply({
    text: "m:city:高雄",
    today: "2026-12-21",
    nowHm: "09:00",
    profile: { name: "王小明", namePicked: true, phone: "0912345678", job: "社宅顧問", jobPicked: true },
    pending: { menu: "book", step: "city", name: "王小明", phone: "0912345678" },
    schedule: { rules: [], directors: [], assignments: {} },
  });
  assert.match(reply.text, /目前高雄沒有可預約的日期/);
});
