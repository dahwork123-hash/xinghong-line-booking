// 點選式面試預約「測試模式」：只對白名單 LINE userId 開啟。
// 這個檔案只做純邏輯（不連網路、不寫資料庫），由 index.ts 負責實際讀寫。
// 測試模式下：不寫入正式預約、不取消正式預約、不轉人工、不通知處長或同仁。

export const DEFAULT_TEST_USERS = ["U612b1379e00435f65395cdf2b73343b2"];
export const START_WORDS = ["測試面試", "開始測試", "面試測試"];
export const END_WORDS = ["結束測試", "m:endtest"];
export const TIMEOUT_MS = 30 * 60 * 1000;

const END_BUTTON = { label: "結束測試", data: "m:endtest", displayText: "結束測試" };
const HOME_BUTTONS = [
  { label: "預約／取消", data: "m:menu", displayText: "預約／取消" },
  { label: "我的面試", data: "m:mine", displayText: "我的面試" },
  { label: "人工服務", data: "m:human", displayText: "人工服務" },
];

export function parseTestUsers(raw) {
  const list = String(raw || "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^U[0-9a-f]{32}$/.test(s));
  return new Set(list.length ? list : DEFAULT_TEST_USERS);
}

function clean(text) {
  return String(text || "").trim();
}

export function isStart(text) {
  return START_WORDS.includes(clean(text));
}

export function isEnd(text) {
  return END_WORDS.includes(clean(text));
}

function withEnd(buttons) {
  const list = (buttons || []).filter((b) => b && b.data !== END_BUTTON.data).slice(0, 12);
  return [...list, END_BUTTON];
}

function reply(text, buttons) {
  return { text, quickReplies: withEnd(buttons) };
}

// state：{ on, startedAt, touchedAt, pending, name, phone, officeId, interviewCity, booking }
export function freshState(now) {
  return { on: true, startedAt: now, touchedAt: now, pending: null, name: "", phone: "", officeId: "", interviewCity: "", booking: null };
}

/**
 * @returns {{ handled: boolean, reply?: object, state?: object|null, richMenu?: "link"|"unlink"|null }}
 * state === null 代表刪除測試狀態。
 */
export function handleTapTest({ text, state, schedule, today, nowHm, now = Date.now(), chat }) {
  if (isEnd(text)) {
    return {
      handled: true,
      richMenu: "unlink",
      state: null,
      reply: { text: "已結束測試。下方選單已恢復原本的樣子，測試中的預約都沒有寫入正式名單。" },
    };
  }
  if (isStart(text)) {
    const next = freshState(now);
    return {
      handled: true,
      richMenu: "link",
      state: next,
      reply: reply(
        "【面試預約點選流程｜測試模式】\n下方選單已換成：預約／取消、我的面試、人工服務。\n測試中不會寫入正式名單，也不會通知處長或同仁。測完請點「結束測試」。",
        HOME_BUTTONS,
      ),
    };
  }
  if (!state?.on) return { handled: false };

  if (now - Number(state.touchedAt || state.startedAt || 0) > TIMEOUT_MS) {
    return {
      handled: true,
      richMenu: "unlink",
      state: null,
      reply: { text: "測試流程已逾時，請輸入「測試面試」重新開始。" },
    };
  }

  const next = { ...state, touchedAt: now };
  const booking = next.booking && chat.isActiveBooking(next.booking, today, nowHm) ? next.booking : null;
  const result = chat.replyForMenu({
    text,
    today,
    nowHm,
    schedule,
    booking,
    profile: { name: next.name, phone: next.phone, namePicked: false, officeId: next.officeId },
    pending: next.pending,
  });

  if (!result) {
    return {
      handled: true,
      state: next,
      reply: reply("測試模式請點選下方按鈕操作；要離開請點「結束測試」。", HOME_BUTTONS),
    };
  }

  let text2 = result.text || "";
  let buttons = result.quickReplies || [];
  for (const action of result.actions || []) {
    if (action.type === "pending") next.pending = action.picked;
    if (action.type === "clear_pending") next.pending = null;
    if (action.type === "touch") {
      if (action.name) next.name = action.name;
      if (action.phone) next.phone = action.phone;
      if (action.officeId !== undefined) next.officeId = action.officeId;
      if (action.interviewCity !== undefined) next.interviewCity = action.interviewCity;
    }
    if (action.type === "book") {
      const p = action.picked;
      next.booking = { interview_date: p.date, start_time: p.start, end_time: p.end, office_id: p.branchId, city: p.city };
      next.officeId = p.branchId;
      text2 = "【測試】" + text2 + "\n（測試模式：沒有寫入正式名單，也沒有通知處長。）";
    }
    if (action.type === "cancel") {
      next.booking = null;
      text2 = "【測試】" + text2 + "\n（測試模式：只取消測試中的預約。）";
    }
    if (action.type === "human") {
      text2 = "【測試】" + text2 + "\n（測試模式：沒有真的轉專人，也沒有通知同仁。正式版會走現有的人工接手並通知招募同仁。）";
    }
  }
  if (clean(text) === "m:mine" || clean(text) === "我的面試") {
    buttons = HOME_BUTTONS.filter((b) => b.data !== "m:mine");
    if (next.booking) buttons = [{ label: "取消這次面試", data: "m:cancel", displayText: "我要取消" }, ...buttons];
  }
  const typing = ["name", "phone"].includes(next.pending?.step);
  if (!buttons.length && !typing) buttons = HOME_BUTTONS;
  return { handled: true, state: next, reply: { text: text2, quickReplies: withEnd(buttons) } };
}
