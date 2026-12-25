/** Pure key-handling rules for the room's keyboard shortcuts (kept out of the component to test them). */

export type ShortcutAction = "shortcuts" | "zen" | "transcript" | "assistant" | "original" | "camera" | "people" | "chat";
export type Layer = "end" | "shortcuts" | "people" | "chat" | "assistant" | "transcript" | "cameraNote";

type Closest = { closest?: (selector: string) => unknown };

const INTERACTIVE =
  "input, textarea, select, button, a, summary, [role='button'], [contenteditable=''], [contenteditable='true']";

/** True when the key press belongs to a field, a button or a link, not to the room. */
export function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!target) return false;
  const el = target as Closest & { isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  return typeof el.closest === "function" && Boolean(el.closest(INTERACTIVE));
}

export type KeyInput = {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  /** The event target is an editable field, a button or a link. */
  interactive: boolean;
  /** A modal dialog (shortcuts list, end-meeting) is open. */
  modalOpen: boolean;
};

/** Which room shortcut a key press triggers, or null when it must be left alone. */
export function resolveShortcut(input: KeyInput): ShortcutAction | null {
  if (input.interactive || input.modalOpen) return null;
  if (input.metaKey || input.ctrlKey || input.altKey) return null;
  if (input.key === "?") return "shortcuts";
  switch (input.key.toLowerCase()) {
    case "z":
      return "zen";
    case "t":
      return "transcript";
    case "a":
      return "assistant";
    case "o":
      return "original";
    case "v":
      return "camera";
    case "p":
      return "people";
    case "c":
      return "chat";
    default:
      return null;
  }
}

/**
 * The one layer an Escape press closes: the dialog on top first, then the people panel (T-59), then
 * the side panels, then the camera note.
 */
export function topmostLayer(open: Record<Layer, boolean>): Layer | null {
  const order: Layer[] = ["end", "shortcuts", "people", "chat", "assistant", "transcript", "cameraNote"];
  return order.find((layer) => open[layer]) ?? null;
}
