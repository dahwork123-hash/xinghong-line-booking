/** LINE 聊天室共用判斷。Edge Function 與測試都讀這份。 */

export const REPLY_TOKEN_MS = 45_000;
export const HUMAN_IDLE_MS = 30 * 60 * 1000;
export const WAITING_NOTICE_MS = 2 * 60 * 1000;

export function replyTokenFresh(replyTokenAt, now = Date.now()) {
  if (!replyTokenAt) return false;
  const at = new Date(replyTokenAt).getTime();
  return Number.isFinite(at) && now - at >= 0 && now - at < REPLY_TOKEN_MS;
}

export function shouldForwardToAi(lineMode) {
  return lineMode !== "human";
}

export function messagePreview(message) {
  const type = message?.type || "";
  if (type === "text") return String(message.text || "").slice(0, 4900);
  if (type === "image") return "[圖片]";
  if (type === "file") return "[檔案] " + String(message.fileName || "").slice(0, 180);
  if (type === "video") return "[影片]";
  if (type === "audio") return "[語音]";
  if (type === "sticker") return "[貼圖]";
  if (type === "location") return "[位置]";
  return type ? "[" + type + "]" : "";
}

export function messageKind(message) {
  if (message?.type === "image") return "image";
  if (message?.type === "file" || message?.type === "video" || message?.type === "audio") return "file";
  return "text";
}

export function eventsForAi(events, humanIds) {
  const blocked = humanIds instanceof Set ? humanIds : new Set(humanIds || []);
  return (events || []).filter((event) => {
    const id = event?.source?.userId || "";
    return id && !blocked.has(id);
  });
}

export const WELCOME_TEXT = [
  "您好，歡迎加入星鴻社會住宅徵才專區😊",
  "",
  "我是星小鴻，協助您預約面試！",
  "",
  "👇 請直接點選下方按鈕",
  "",
  "📅【預約面試】",
  "預約面試、修改時間或取消預約",
  "",
  "🔍【我的面試】",
  "查詢面試時間及地點",
  "",
  "💬【人工服務】",
  "其他問題由專人為您解答",
  "",
  "想預約面試，請點選下方的「預約面試」→「預約」",
  "",
  "依照畫面提示操作，即可完成預約。",
  "",
  "期待與您見面聊聊！",
].join("\n");

export const MENU_TEXT = "請選擇要做什麼：";

const MENU_TEXTS = new Set(["預約面試", "預約", "預約／取消", "預約/取消"]);

function postbackButton(label, data) {
  return {
    type: "action",
    action: { type: "postback", label, data, displayText: label },
  };
}

export function instantReplyKind(event) {
  if (event?.type === "follow") return "welcome";
  if (event?.type === "postback" && String(event.postback?.data || "") === "m:promo") return "welcome";
  if (event?.type === "postback" && String(event.postback?.data || "") === "m:menu") return "menu";
  if (event?.type === "message" && event.message?.type === "text" && MENU_TEXTS.has(String(event.message.text || "").trim())) {
    return "menu";
  }
  return "";
}

export function instantReplyMessage(kind) {
  if (kind === "welcome") {
    return {
      type: "text",
      text: WELCOME_TEXT,
    };
  }
  if (kind === "menu") {
    return {
      type: "text",
      text: MENU_TEXT,
      quickReply: {
        items: [postbackButton("預約", "m:reserve"), postbackButton("修改時間", "m:change"), postbackButton("取消面試", "m:cancel")],
      },
    };
  }
  return null;
}

export function instantReplyMessages(kind) {
  const reply = instantReplyMessage(kind);
  if (!reply) return [];
  if (kind === "welcome") {
    return [
      reply,
      {
        type: "text",
        text: "👇 請直接點選下方按鈕",
        quickReply: {
          items: [postbackButton("預約面試", "m:menu"), postbackButton("我的面試", "m:mine"), postbackButton("人工服務", "m:human")],
        },
      },
    ];
  }
  return [reply];
}

export function inboundLog(event) {
  if (event?.type === "follow") return { text: "加入官方帳號", kind: "text", lineMessageId: "" };
  if (event?.type === "postback") {
    return { text: "按鈕：" + String(event.postback?.data || ""), kind: "text", lineMessageId: "" };
  }
  const message = event?.message;
  return {
    text: messagePreview(message),
    kind: messageKind(message),
    lineMessageId: message?.id ? String(message.id) : "",
  };
}

export function shouldHandleEvent(event) {
  return event?.type === "message" || event?.type === "follow" || event?.type === "postback";
}
