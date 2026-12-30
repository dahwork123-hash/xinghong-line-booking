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
