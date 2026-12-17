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
  const none = { end: false, shortcuts: false, assistant: false, transcript: false };

  it("is null when nothing is open", () => {
    expect(topmostLayer(none)).toBeNull();
  });

  it("closes the end dialog before the shortcuts list, and dialogs before panels", () => {
    expect(topmostLayer({ ...none, end: true, shortcuts: true, assistant: true })).toBe("end");
    expect(topmostLayer({ ...none, shortcuts: true, transcript: true })).toBe("shortcuts");
    expect(topmostLayer({ ...none, assistant: true, transcript: true })).toBe("assistant");
    expect(topmostLayer({ ...none, transcript: true })).toBe("transcript");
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
