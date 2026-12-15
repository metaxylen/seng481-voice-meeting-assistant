import { describe, expect, it } from "vitest";
import { stageColumns, stageRows } from "@/lib/stageLayout";

describe("stageColumns", () => {
  it("gives one or two people big side-by-side tiles", () => {
    expect(stageColumns(1, "wide")).toBe(1);
    expect(stageColumns(2, "wide")).toBe(2);
    expect(stageColumns(2, "narrow")).toBe(2);
  });

  it("uses a grid for 3 to 6 people on a laptop", () => {
    expect([3, 4, 5, 6].map((n) => stageColumns(n, "wide"))).toEqual([3, 2, 3, 3]);
  });

  it("keeps phones to two columns at most, so a name always fits", () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => stageColumns(n, "narrow"))).toEqual([1, 2, 2, 2, 2, 2]);
  });

  it("caps a big room at four columns and never returns 0", () => {
    expect(stageColumns(30, "wide")).toBe(4);
    expect(stageColumns(0, "wide")).toBe(1);
  });
});

describe("stageRows", () => {
  it("rounds up", () => {
    expect(stageRows(5, "wide")).toBe(2);
    expect(stageRows(4, "wide")).toBe(2);
    expect(stageRows(3, "narrow")).toBe(2);
    expect(stageRows(7, "narrow")).toBe(4);
  });
});
