// How wide the control dock is on phones, as numbers (T-50 fix for U-9).
//
// The dock is a pill that may never be wider than the screen minus the room's side padding.
// The real sizes live in app/cinema.css (.dock-btn, .dock-btn-phone) and components/MicControl.tsx;
// lib/dockFit.test.ts reads those files and checks they still match the numbers below, so a new
// dock button cannot silently push the end-meeting button off the screen again.

export type DockTier = "compact" | "phone" | "desktop";

/** Controls in the phone row, left to right. Caption size and original words sit inside "more". */
export const PHONE_DOCK_CONTROLS = ["transcript", "mic", "camera", "assistant", "more", "end"] as const;

/** The room pads the dock by 0.75rem on each side (px-3 in RoomScreen). */
export const DOCK_SCREEN_MARGIN = 12;
/** Pill border (1px each side) and horizontal padding (px-1.5 = 6px each side). */
export const DOCK_PILL_CHROME = 2 + 12;
/** Space between two controls (gap-1). */
export const DOCK_GAP = 4;

type TierSizes = { button: number; mic: number; end: number };

/** Pixel sizes per tier: round buttons, the microphone, the end-meeting button. */
export const DOCK_SIZES: Record<Exclude<DockTier, "desktop">, TierSizes> = {
  compact: { button: 40, mic: 56, end: 40 }, // up to 360 px wide
  phone: { button: 44, mic: 72, end: 40 }, // 361 to 639 px wide (44 px buttons up to 480 px, same row)
};

/** Which sizing tier a viewport width falls in. Tailwind's `sm` starts at 640 px. */
export function dockTier(viewportWidth: number): DockTier {
  if (viewportWidth >= 640) return "desktop";
  return viewportWidth <= 360 ? "compact" : "phone";
}

/** Width of the phone pill: the six controls, five gaps, border and padding. Null on desktop. */
export function phoneDockWidth(viewportWidth: number): number | null {
  const tier = dockTier(viewportWidth);
  if (tier === "desktop") return null;
  const { button, mic, end } = DOCK_SIZES[tier];
  // transcript, camera, assistant and "more" are round buttons; mic and end have their own size.
  const controls = PHONE_DOCK_CONTROLS.length;
  const content = 4 * button + mic + end + (controls - 1) * DOCK_GAP;
  return content + DOCK_PILL_CHROME;
}

/** The widest the pill may be before it leaves the screen or the room's padding. */
export function dockAvailableWidth(viewportWidth: number): number {
  return viewportWidth - 2 * DOCK_SCREEN_MARGIN;
}

/** True when the phone dock fits inside the screen at this width (always true on desktop). */
export function phoneDockFits(viewportWidth: number): boolean {
  const width = phoneDockWidth(viewportWidth);
  return width === null || width <= dockAvailableWidth(viewportWidth);
}
