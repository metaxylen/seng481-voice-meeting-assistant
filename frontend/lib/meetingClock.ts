// Meeting time in words for the live status pill (T-48). The digits come from lib/meetingTimer.ts.

/** Whole minutes in words, for the accessible label (screen readers do not hear every second). */
export function describeElapsed(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  if (minutes === 0) return "Meeting time under a minute";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const parts = [];
  if (h > 0) parts.push(`${h} ${h === 1 ? "hour" : "hours"}`);
  if (m > 0 || h === 0) parts.push(`${m} ${m === 1 ? "minute" : "minutes"}`);
  return `Meeting time ${parts.join(" ")}`;
}
