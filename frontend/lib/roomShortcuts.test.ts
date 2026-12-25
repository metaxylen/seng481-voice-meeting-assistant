import { describe, expect, it } from "vitest";
import { isInteractiveTarget, resolveShortcut, topmostLayer } from "./roomShortcuts";

const base = { interactive: false, modalOpen: false };

describe("resolveShortcut", () => {
  it("maps the room keys, ignoring case", () => {
    expect(resolveShortcut({ ...base, key: "z" })).toBe("zen");
    expect(resolveShortcut({ ...base, key: "Z" })).toBe("zen");
    expect(resolveShortcut({ ...base, key: "t" })).toBe("transcript");
    expect(resolveShortcut({ ...base, key: "a" })).toBe("assistant");
    expect(resolveShortcut({ ...base, key: "o" })).toBe("original");
    expect(resolveShortcut({ ...base, key: "?" })).toBe("shortcuts");
  });

  it("maps v and V to the camera", () => {
    expect(resolveShortcut({ ...base, key: "v" })).toBe("camera");
    expect(resolveShortcut({ ...base, key: "V" })).toBe("camera");
  });

  it("leaves v alone with a modifier (Ctrl+V is paste), in a field and with a dialog open", () => {
    expect(resolveShortcut({ ...base, key: "v", ctrlKey: true })).toBeNull();
    expect(resolveShortcut({ ...base, key: "v", metaKey: true })).toBeNull();
    expect(resolveShortcut({ ...base, key: "v", altKey: true })).toBeNull();
    expect(resolveShortcut({ ...base, key: "v", interactive: true })).toBeNull();
    expect(resolveShortcut({ ...base, key: "v", modalOpen: true })).toBeNull();
  });

  it("ignores other keys, including Space and Escape", () => {
    expect(resolveShortcut({ ...base, key: " " })).toBeNull();
    expect(resolveShortcut({ ...base, key: "Escape" })).toBeNull();
    expect(resolveShortcut({ ...base, key: "q" })).toBeNull();
  });

  it("ignores keys while a modal is open", () => {
    for (const key of ["z", "t", "a", "o", "?"]) {
      expect(resolveShortcut({ ...base, key, modalOpen: true })).toBeNull();
    }
  });

  it("ignores keys on fields, buttons and links", () => {
    expect(resolveShortcut({ ...base, key: "z", interactive: true })).toBeNull();
  });

  it("ignores browser shortcuts with a modifier", () => {
    expect(resolveShortcut({ ...base, key: "a", metaKey: true })).toBeNull();
    expect(resolveShortcut({ ...base, key: "t", ctrlKey: true })).toBeNull();
    expect(resolveShortcut({ ...base, key: "o", altKey: true })).toBeNull();
  });
});

describe("topmostLayer", () => {
  const none = { end: false, shortcuts: false, people: false, chat: false, assistant: false, transcript: false, cameraNote: false };

  it("is null when nothing is open", () => {
    expect(topmostLayer(none)).toBeNull();
  });

  it("closes the end dialog before the shortcuts list, and dialogs before panels", () => {
    expect(topmostLayer({ ...none, end: true, shortcuts: true, assistant: true })).toBe("end");
    expect(topmostLayer({ ...none, shortcuts: true, transcript: true })).toBe("shortcuts");
    expect(topmostLayer({ ...none, assistant: true, transcript: true })).toBe("assistant");
    expect(topmostLayer({ ...none, transcript: true })).toBe("transcript");
  });

  it("closes the camera note last, one layer per call", () => {
    const open = { end: true, shortcuts: true, people: true, chat: true, assistant: true, transcript: true, cameraNote: true };
    const closed: string[] = [];
    for (let layer = topmostLayer(open); layer; layer = topmostLayer(open)) {
      closed.push(layer);
      open[layer] = false;
    }
    expect(closed).toEqual(["end", "shortcuts", "people", "chat", "assistant", "transcript", "cameraNote"]);
    expect(topmostLayer({ ...none, cameraNote: true })).toBe("cameraNote");
  });
});

describe("people panel shortcut (T-59)", () => {
  const key = (k: string, extra: Partial<Parameters<typeof resolveShortcut>[0]> = {}) =>
    resolveShortcut({ key: k, interactive: false, modalOpen: false, ...extra });

  it("p_opens_panel", () => {
    expect(key("p")).toBe("people");
    expect(key("P")).toBe("people");
  });

  it("p_ignored_in_input_and_modal", () => {
    expect(key("p", { interactive: true })).toBeNull();
    expect(key("p", { modalOpen: true })).toBeNull();
    expect(key("p", { ctrlKey: true })).toBeNull();
    expect(key("p", { metaKey: true })).toBeNull();
  });

  it("escape_closes_panel_before_other_layers", () => {
    const none = { end: false, shortcuts: false, people: false, chat: false, assistant: false, transcript: false, cameraNote: false };
    expect(topmostLayer({ ...none, people: true, assistant: true, transcript: true, cameraNote: true })).toBe("people");
    // Dialogs opened on top of the desktop panel still close first.
    expect(topmostLayer({ ...none, end: true, people: true })).toBe("end");
    expect(topmostLayer({ ...none, shortcuts: true, people: true })).toBe("shortcuts");
  });
});

describe("chat panel shortcut (T-60)", () => {
  const key = (k: string, extra: Partial<Parameters<typeof resolveShortcut>[0]> = {}) =>
    resolveShortcut({ key: k, interactive: false, modalOpen: false, ...extra });

  it("c_opens_chat", () => {
    expect(key("c")).toBe("chat");
    expect(key("C")).toBe("chat");
  });

  it("c_ignored_in_input_and_modal", () => {
    expect(key("c", { interactive: true })).toBeNull();
    expect(key("c", { modalOpen: true })).toBeNull();
    expect(key("c", { ctrlKey: true })).toBeNull(); // Ctrl+C copies
    expect(key("c", { metaKey: true })).toBeNull();
  });
});

describe("isInteractiveTarget", () => {
  const el = (match: boolean, editable = false) =>
    ({ closest: () => (match ? {} : null), isContentEditable: editable }) as unknown as EventTarget;

  it("detects fields, buttons and links through closest()", () => {
    expect(isInteractiveTarget(el(true))).toBe(true);
    expect(isInteractiveTarget(el(false))).toBe(false);
  });

  it("detects contenteditable and tolerates no target", () => {
    expect(isInteractiveTarget(el(false, true))).toBe(true);
    expect(isInteractiveTarget(null)).toBe(false);
    expect(isInteractiveTarget({} as EventTarget)).toBe(false);
  });
});
