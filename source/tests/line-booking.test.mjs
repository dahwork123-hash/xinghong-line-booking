import test from "node:test";
import assert from "node:assert/strict";
import {
  CITY_ORDER,
  HUMAN_TEXT,
  JOB_TEXT,
  NAME_BAD_TEXT,
  NAME_TEXT,
  PHONE_BAD_TEXT,
  PHONE_TEXT,
  bookableDays,
  planBooking,
} from "../../supabase/functions/line-inbox/booking.mjs";

const today = "2026-12-30";
const nowHm = "09:00";

function schedule(extra = {}) {
  return {
    rules: [
      { officeId: "taichung", pool: "general", capacity: 1, isoWeekdays: { 4: ["14:00-16:00", "16:00-18:00"] } },
      { officeId: "changhua", pool: "general", capacity: 5, isoWeekdays: { 4: ["14:00-16:00"] } },
      { officeId: "nantou", pool: "general", capacity: 5, isoWeekdays: {} },
      { officeId: "kaohsiung", pool: "general", capacity: 5, isoWeekdays: {} },
      { officeId: "hsinchu", pool: "general", capacity: 5, isoWeekdays: { 4: ["14:00-16:00"] } },
    ],
    directors: [
      { id: "d-tc", officeId: "taichung", name: "林", unit: "北屯", branchId: "" },
      { id: "d-road", officeId: "taichung", name: "陳", unit: "東區", branchId: "taichung-extra-1" },
    ],
    assignments: {
      "taichung|general|4|14:00": "d-tc",
      "taichung|general|4|14:00|taichung-extra-1": "d-road",
    },
    officeDetails: {
      taichung: {
        label: "北屯文心路",
        address: "台中市北屯區文心路四段698號6樓之1",
        extras: [{ id: "taichung-extra-1", label: "東區台中路", address: "台中市東區台中路77號" }],
      },
    },
    closedDates: [],
    closedDatesByCity: {},
    ...extra,
  };
}

function candidate(extra = {}) {
  return {
    id: "c1",
    line_user_id: "U1",
    name: "LINE面試者",
    phone: "",
    job: "社宅顧問",
    apply_city: "台中",
    interview_city: "台中",
    interview_office_id: "",
    line_name_picked: false,
    line_job_picked: false,
    line_pending: null,
    ...extra,
  };
}

function ctx(extra = {}) {
  return {
    userId: "U1",
    today,
    nowHm,
    schedule: schedule(),
    candidate: candidate(),
    candidates: [candidate()],
    bookings: [],
    ...extra,
  };
}

function postback(data) {
  return { type: "postback", postback: { data } };
}

function text(value) {
  return { type: "message", message: { type: "text", text: value } };
}

test("縣市按鈕由北到南，且每次新預約都要重選縣市", () => {
  assert.deepEqual(CITY_ORDER, ["基隆", "雙北", "宜蘭", "桃園", "新竹", "台中", "彰化", "南投", "嘉義", "台南", "高雄"]);
  const ready = candidate({
    name: "王小明",
    phone: "0912345678",
    job: "社宅顧問",
    line_name_picked: true,
    line_job_picked: true,
    apply_city: "台中",
    interview_city: "台中",
  });
  const planned = planBooking(postback("m:reserve"), ctx({ candidate: ready, candidates: [ready] }));
  assert.equal(planned.reply.text, "請點選面試縣市。");
  assert.deepEqual(
    planned.reply.quickReplies.map((item) => item.label),
    CITY_ORDER,
  );
  assert.equal(planned.actions.find((item) => item.type === "pending").picked.interviewCity, "");
});

test("已有未來預約時，預約只顯示原預約，不會再走一筆", () => {
  const ready = candidate({ name: "王小明", phone: "0912345678", line_name_picked: true, line_job_picked: true });
  const booking = {
    id: "b1",
    candidate_id: "c1",
    interview_date: "2026-12-31",
    start_time: "14:00",
    end_time: "16:00",
    status: "confirmed",
    office_id: "taichung",
    director_id: "d-tc",
  };
  const planned = planBooking(postback("m:reserve"), ctx({ candidate: ready, candidates: [ready], bookings: [booking] }));
  assert.match(planned.reply.text, /星期/);
  assert.match(planned.reply.text, /14:00/);
  assert.match(planned.reply.text, /文心路/);
  assert.deepEqual(
    planned.reply.quickReplies.map((item) => item.data),
    ["m:change", "m:cancel"],
  );
  assert.equal(planned.actions.some((item) => item.type === "book"), false);
});

test("缺資料時依序問姓名、職缺、手機、縣市", () => {
  const start = planBooking(postback("m:reserve"), ctx());
  assert.equal(start.reply.text, NAME_TEXT);
  const named = planBooking(text("王小明"), ctx({ candidate: candidate({ line_pending: { menu: "book", step: "name" } }) }));
  assert.equal(named.reply.text, JOB_TEXT);
  assert.deepEqual(
    named.reply.quickReplies.map((item) => [item.label, item.data]),
    [
      ["社宅顧問", "m:job:社宅顧問"],
      ["儲備主管", "m:job:儲備主管"],
    ],
  );
  const badName = planBooking(text("預約"), ctx({ candidate: candidate({ line_pending: { menu: "book", step: "name" } }) }));
  assert.equal(badName.reply.text, NAME_BAD_TEXT);
  const job = planBooking(
    postback("m:job:儲備主管"),
    ctx({ candidate: candidate({ name: "王小明", line_name_picked: true, line_pending: { menu: "book", step: "job", name: "王小明" } }) }),
  );
  assert.equal(job.reply.text, PHONE_TEXT);
  const badPhone = planBooking(
    text("123"),
    ctx({ candidate: candidate({ line_pending: { menu: "book", step: "phone", name: "王小明", job: "儲備主管" } }) }),
  );
  assert.equal(badPhone.reply.text, PHONE_BAD_TEXT);
  const phone = planBooking(
    text("0912345678"),
    ctx({
      candidate: candidate({
        name: "王小明",
        line_name_picked: true,
        job: "儲備主管",
        line_job_picked: true,
        line_pending: { menu: "book", step: "phone", name: "王小明", job: "儲備主管" },
      }),
    }),
  );
  assert.equal(phone.reply.text, "請點選面試縣市。");
});

test("已填過的姓名職缺手機可沿用，縣市仍要重選", () => {
  const ready = candidate({
    name: "王小明",
    phone: "0912-345-678",
    job: "儲備主管",
    line_name_picked: true,
    line_job_picked: true,
  });
  const planned = planBooking(postback("m:reserve"), ctx({ candidate: ready }));
  assert.equal(planned.reply.text, "請點選面試縣市。");
  assert.equal(planned.actions.find((item) => item.type === "pending").picked.name, "王小明");
  assert.equal(planned.actions.find((item) => item.type === "pending").picked.job, "儲備主管");
});

test("南投沒有自己的時段時，改問台中或彰化", () => {
  const ready = candidate({
    name: "王小明",
    phone: "0912345678",
    job: "社宅顧問",
    line_name_picked: true,
    line_job_picked: true,
    line_pending: { menu: "book", step: "city", name: "王小明", phone: "0912345678", job: "社宅顧問" },
  });
  const planned = planBooking(postback("m:city:南投"), ctx({ candidate: ready }));
  assert.match(planned.reply.text, /台中或彰化/);
  assert.deepEqual(
    planned.reply.quickReplies.map((item) => item.data),
    ["m:nantou:台中", "m:nantou:彰化"],
  );
});

test("沒有可預約日期時提示改選，並通知 AI", () => {
  const ready = candidate({
    name: "王小明",
    phone: "0912345678",
    line_name_picked: true,
    line_job_picked: true,
    line_pending: { menu: "book", step: "city", name: "王小明", phone: "0912345678", job: "社宅顧問" },
  });
  const planned = planBooking(postback("m:city:高雄"), ctx({ candidate: ready }));
  assert.equal(planned.reply.text, "目前高雄沒有可預約的日期，請改選其他縣市。");
  assert.deepEqual(planned.notices, [{ xinghong_notice: "no_slots", userId: "U1", city: "高雄" }]);
});

test("日期、時段、多地點、核對後才準備寫入", () => {
  const base = {
    name: "王小明",
    phone: "0912345678",
    job: "社宅顧問",
    line_name_picked: true,
    line_job_picked: true,
  };
  const city = planBooking(
    postback("m:city:台中"),
    ctx({ candidate: candidate({ ...base, line_pending: { menu: "book", step: "city", ...base } }) }),
  );
  assert.match(city.reply.text, /請點選台中的面試日期/);
  const date = city.reply.quickReplies[0].data;
  const times = planBooking(
    postback(date),
    ctx({
      candidate: candidate({
        ...base,
        line_pending: { menu: "book", step: "date", ...base, applyCity: "台中", interviewCity: "台中" },
      }),
    }),
  );
  assert.match(times.reply.text, /時段/);
  assert.ok(times.reply.quickReplies.some((item) => item.data === "m:time:14:00-16:00"));
  const places = planBooking(
    postback("m:time:14:00-16:00"),
    ctx({
      candidate: candidate({
        ...base,
        line_pending: {
          menu: "book",
          step: "time",
          ...base,
          applyCity: "台中",
          interviewCity: "台中",
          date: date.slice("m:date:".length),
        },
      }),
    }),
  );
  assert.equal(places.reply.text, "請點選面試地點。");
  assert.equal(places.reply.quickReplies.length, 2);
  const review = planBooking(
    postback("m:place:taichung-extra-1"),
    ctx({
      candidate: candidate({
        ...base,
        line_pending: {
          menu: "book",
          step: "place",
          ...base,
          applyCity: "台中",
          interviewCity: "台中",
          date: date.slice("m:date:".length),
          start: "14:00",
          end: "16:00",
        },
      }),
    }),
  );
  assert.match(review.reply.text, /請核對預約資訊/);
  assert.match(review.reply.text, /台中路77號/);
  const done = planBooking(
    postback("m:ok"),
    ctx({ candidate: candidate({ ...base, line_pending: review.actions.find((item) => item.type === "pending").picked }) }),
  );
  assert.equal(done.actions.find((item) => item.type === "book").picked.branchId, "taichung-extra-1");
  assert.match(done.successText, /已為您完成預約/);
});

test("只有一個地點時，選完時段直接核對", () => {
  const base = { name: "王小明", phone: "0912345678", job: "社宅顧問", applyCity: "新竹", interviewCity: "新竹" };
  const days = bookableDays(schedule(), "新竹", today, nowHm, [], []);
  const planned = planBooking(
    postback("m:time:14:00-16:00"),
    ctx({
      candidate: candidate({
        ...base,
        line_name_picked: true,
        line_job_picked: true,
        line_pending: { menu: "book", step: "time", ...base, date: days[0].date },
      }),
    }),
  );
  assert.match(planned.reply.text, /請核對預約資訊/);
  assert.equal(planned.reply.quickReplies[0].data, "m:ok");
});

test("額滿時段不會出現在可選清單", () => {
  const bookings = [
    {
      id: "other",
      candidate_id: "c2",
      interview_date: "2026-12-31",
      start_time: "14:00",
      end_time: "16:00",
      status: "confirmed",
    },
  ];
  const candidates = [candidate(), candidate({ id: "c2", interview_city: "台中", apply_city: "台中" })];
  const days = bookableDays(schedule(), "台中", today, nowHm, bookings, candidates);
  const day = days.find((item) => item.date === "2026-12-31");
  assert.ok(day);
  assert.equal(day.slots.some((slot) => slot.start === "14:00"), false);
  assert.equal(day.slots.some((slot) => slot.start === "16:00"), true);
});

test("修改時間會重選縣市，確認時更新同一筆預約", () => {
  const ready = candidate({
    name: "王小明",
    phone: "0912345678",
    job: "社宅顧問",
    line_name_picked: true,
    line_job_picked: true,
    interview_city: "台中",
    apply_city: "台中",
  });
  const booking = {
    id: "b1",
    candidate_id: "c1",
    interview_date: "2026-12-31",
    start_time: "14:00",
    end_time: "16:00",
    status: "confirmed",
  };
  const start = planBooking(postback("m:change"), ctx({ candidate: ready, bookings: [booking] }));
  assert.equal(start.reply.text, "請點選面試縣市。");
  assert.equal(start.reply.quickReplies[0].label, "台中");
  assert.equal(start.actions.find((item) => item.type === "pending").picked.bookingId, "b1");
  const days = bookableDays(schedule(), "台中", today, nowHm, [booking], [ready], "b1");
  const pending = {
    menu: "change",
    bookingId: "b1",
    step: "confirm",
    name: "王小明",
    phone: "0912345678",
    job: "社宅顧問",
    applyCity: "台中",
    interviewCity: "台中",
    date: days[0].date,
    start: "16:00",
    end: "18:00",
    officeId: "taichung",
  };
  const done = planBooking(postback("m:ok"), ctx({ candidate: candidate({ ...ready, line_pending: pending }), bookings: [booking] }));
  const change = done.actions.find((item) => item.type === "change");
  assert.equal(change.bookingId, "b1");
  assert.equal(done.actions.some((item) => item.type === "book"), false);
  assert.match(done.successText, /已為您修改面試時間/);
});

test("取消要先確認，我的面試沒有預約時給預約按鈕", () => {
  const ready = candidate({ name: "王小明", interview_city: "台中" });
  const booking = {
    id: "b1",
    candidate_id: "c1",
    interview_date: "2026-12-31",
    start_time: "14:00",
    end_time: "16:00",
    status: "confirmed",
    office_id: "taichung",
  };
  const ask = planBooking(postback("m:cancel"), ctx({ candidate: ready, bookings: [booking] }));
  assert.match(ask.reply.text, /確定要取消/);
  assert.equal(ask.actions.some((item) => item.type === "cancel"), false);
  const done = planBooking(postback("m:cancelok"), ctx({ candidate: ready, bookings: [booking] }));
  assert.equal(done.actions.some((item) => item.type === "cancel"), true);
  assert.equal(done.notices[0].xinghong_notice, "cancelled");
  const mine = planBooking(postback("m:mine"), ctx());
  assert.match(mine.reply.text, /沒有尚未開始/);
  assert.equal(mine.reply.quickReplies[0].data, "m:menu");
});

test("人工服務改用新的官方帳號，並通知 AI", () => {
  const planned = planBooking(postback("m:human"), ctx({ candidate: candidate({ name: "王小明" }) }));
  assert.equal(planned.reply.text, HUMAN_TEXT);
  assert.match(planned.reply.text, /@200wxnyg/);
  assert.doesNotMatch(planned.reply.text, /@064lhzfu/);
  assert.equal(planned.actions[0].type, "human");
  assert.deepEqual(planned.notices[0], { xinghong_notice: "human", userId: "U1", name: "王小明" });
});

test("對不到目前步驟的自由文字交給 AI，薪資問題也不在這裡回答", () => {
  const pending = candidate({
    line_pending: { menu: "book", step: "city", name: "王小明", phone: "0912345678", job: "社宅顧問" },
  });
  assert.equal(planBooking(text("薪水多少"), ctx({ candidate: pending })).handled, false);
  assert.equal(planBooking(text("工作內容"), ctx()).handled, false);
  assert.equal(planBooking(text("你好"), ctx()).handled, false);
});

test("停面日與開場前一小時的時段不能選", () => {
  const closed = schedule({ closedDatesByCity: { 台中: ["2026-12-31"] } });
  const days = bookableDays(closed, "台中", today, nowHm, [], []);
  assert.equal(days.some((item) => item.date === "2026-12-31"), false);
  const late = bookableDays(schedule(), "台中", "2026-12-31", "13:30", [], []);
  const day = late.find((item) => item.date === "2026-12-31");
  assert.equal(day?.slots.some((slot) => slot.start === "14:00") || false, false);
});
