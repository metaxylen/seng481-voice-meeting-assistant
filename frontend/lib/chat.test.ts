import { describe, expect, it } from "vitest";
import { appendChat, CHAT_MAX_CHARS, chatCounter, groupChat, MAX_CHAT_MESSAGES, toggleOriginal } from "@/lib/chat";
import type { ChatServerMessage } from "@/lib/protocol";

const msg = (id: string, from = "p_1", extra: Partial<ChatServerMessage> = {}): ChatServerMessage => ({
  type: "chat",
  id,
  participant_id: from,
  name: from === "p_1" ? "Ayse" : "Bob",
  source_language: "tr",
  original: `orig ${id}`,
  text: `text ${id}`,
  target_language: "en",
  translated: true,
  ts: Number(id.replace("c_", "")),
  ...extra,
});

describe("chat", () => {
  it("append_caps_history", () => {
    let list: ChatServerMessage[] = [];
    for (let i = 1; i <= MAX_CHAT_MESSAGES + 5; i += 1) list = appendChat(list, msg(`c_${i}`));
    expect(list).toHaveLength(MAX_CHAT_MESSAGES);
    expect(list[0].id).toBe("c_6");
    // The same id twice (history after a reconnect) is kept once.
    const again = appendChat(list, msg(`c_${MAX_CHAT_MESSAGES + 5}`));
    expect(again).toBe(list);
  });

  it("groups_consecutive_messages_by_sender", () => {
    const groups = groupChat([msg("c_1"), msg("c_2"), msg("c_3", "p_2"), msg("c_4")]);
    expect(groups.map((g) => [g.participantId, g.messages.map((m) => m.id)])).toEqual([
      ["p_1", ["c_1", "c_2"]],
      ["p_2", ["c_3"]],
      ["p_1", ["c_4"]],
    ]);
    expect(groups[0].name).toBe("Ayse");
  });

  it("original_toggle_is_per_message", () => {
    let open: ReadonlySet<string> = new Set();
    open = toggleOriginal(open, "c_1");
    open = toggleOriginal(open, "c_2");
    expect([...open].sort()).toEqual(["c_1", "c_2"]);
    open = toggleOriginal(open, "c_1");
    expect([...open]).toEqual(["c_2"]);
  });

  it("shows the counter only near the limit", () => {
    expect(chatCounter("hi")).toBeNull();
    expect(chatCounter("x".repeat(CHAT_MAX_CHARS - 50))).toBe(`${CHAT_MAX_CHARS - 50}/${CHAT_MAX_CHARS}`);
    expect(chatCounter("x".repeat(CHAT_MAX_CHARS + 3))).toBe(`${CHAT_MAX_CHARS + 3}/${CHAT_MAX_CHARS}`);
  });
});
