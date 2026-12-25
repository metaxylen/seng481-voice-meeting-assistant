// Text chat (T-60) as pure functions: the list, its cap, groups by sender, the original toggle.
import type { ChatServerMessage } from "@/lib/protocol";

/** Messages kept in the browser; the server keeps MAX_CHAT_HISTORY (200) for late joiners. */
export const MAX_CHAT_MESSAGES = 200;
/** The server's limit after trimming (DESIGN.md section 6). */
export const CHAT_MAX_CHARS = 500;
/** The counter appears when this close to the limit. */
const COUNTER_FROM = CHAT_MAX_CHARS - 100;

/** Add a message at the end (once per id) and drop the oldest past the cap. */
export function appendChat(list: readonly ChatServerMessage[], message: ChatServerMessage): ChatServerMessage[] {
  if (list.some((m) => m.id === message.id)) return list as ChatServerMessage[];
  const next = [...list, message];
  return next.length > MAX_CHAT_MESSAGES ? next.slice(next.length - MAX_CHAT_MESSAGES) : next;
}

export type ChatGroup = { key: string; participantId: string; name: string; messages: ChatServerMessage[] };

/** Consecutive messages of one sender share one name line. */
export function groupChat(list: readonly ChatServerMessage[]): ChatGroup[] {
  const groups: ChatGroup[] = [];
  for (const message of list) {
    const last = groups.at(-1);
    if (last && last.participantId === message.participant_id) last.messages.push(message);
    else groups.push({ key: message.id, participantId: message.participant_id, name: message.name, messages: [message] });
  }
  return groups;
}

/** Show or hide the original under one message; the others keep their state. */
export function toggleOriginal(open: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(open);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** "430/500" near the limit, otherwise null. */
export function chatCounter(text: string): string | null {
  const length = text.trim().length;
  return length >= COUNTER_FROM ? `${length}/${CHAT_MAX_CHARS}` : null;
}
