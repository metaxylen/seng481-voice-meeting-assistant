import { describe, expect, it } from "vitest";
import { describeElapsed, formatElapsed } from "@/lib/meetingClock";
import { initialRoomState, roomReducer } from "@/lib/roomState";

describe("formatElapsed", () => {
  it("shows m:ss under an hour", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(9)).toBe("0:09");
    expect(formatElapsed(754.9)).toBe("12:34");
    expect(formatElapsed(3599)).toBe("59:59");
  });

  it("shows h:mm:ss from one hour", () => {
    expect(formatElapsed(3600)).toBe("1:00:00");
    expect(formatElapsed(3729)).toBe("1:02:09");
  });

  it("shows 0:00 for negative values (clock skew)", () => {
    expect(formatElapsed(-5)).toBe("0:00");
  });
});

describe("describeElapsed", () => {
  it("reads whole minutes for screen readers", () => {
    expect(describeElapsed(30)).toBe("Meeting time under a minute");
    expect(describeElapsed(60)).toBe("Meeting time 1 minute");
    expect(describeElapsed(754)).toBe("Meeting time 12 minutes");
    expect(describeElapsed(3729)).toBe("Meeting time 1 hour 2 minutes");
  });
});

describe("room start time", () => {
  const joined = (startedAt?: number) =>
    roomReducer(initialRoomState, {
      type: "server",
      msg: {
        type: "joined",
        participant_id: "p_1",
        room_id: "demo",
        participants: [],
        ...(startedAt === undefined ? {} : { started_at: startedAt }),
      },
    });

  it("keeps started_at from joined", () => {
    expect(joined(1_700_000_000.5).startedAt).toBe(1_700_000_000.5);
  });

  it("is null when an older backend leaves it out", () => {
    expect(initialRoomState.startedAt).toBeNull();
    expect(joined().startedAt).toBeNull();
  });
});
