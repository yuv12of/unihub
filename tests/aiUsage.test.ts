import { describe, expect, it } from "vitest";
import { checkLimits, dailyBars, forecast, money, monthRange, taskRows, type UsageRow } from "@/lib/ai/usage";

const row = (o: Partial<UsageRow>): UsageRow => ({ day: "2026-12-22", kind: "hints", route: "instant", requests: 1, cost: 0.1, ...o });

describe("dailyBars", () => {
  it("has every day, the empty ones too", () => {
    const bars = dailyBars([row({})], "2026-12-01", "2026-12-31");
    expect(bars).toHaveLength(31);
    expect(bars[21]).toEqual({ day: "2026-12-22", total: 0.1, byKind: { hints: 0.1 } });
    expect(bars[0]).toEqual({ day: "2026-12-01", total: 0, byKind: {} });
  });
  it("adds up rows of the same day and ignores days outside", () => {
    const bars = dailyBars([row({}), row({ cost: 0.2 }), row({ day: "2026-11-30" })], "2026-12-22", "2026-12-22");
    expect(bars[0].total).toBeCloseTo(0.3);
  });
});

describe("forecast", () => {
  it("carries this pace to the end of the month, once there are 3 days to go by", () => {
    expect(forecast(10, 10, 31)).toBeCloseTo(31);
    expect(forecast(5, 2, 31)).toBeNull();
    expect(forecast(0, 10, 31)).toBe(0);
  });
});

describe("taskRows", () => {
  it("counts both routes; the average is of the instant ones", () => {
    expect(taskRows([row({ requests: 2, cost: 0.3 }), row({ route: "scheduled", requests: 3, cost: 0 })])).toEqual([{ kind: "hints", requests: 5, instant: 2, scheduled: 3, cost: 0.3, average: 0.15 }]);
    expect(taskRows([row({ route: "scheduled", cost: 0 })])[0].average).toBeNull();
  });
});

describe("limits, money and months", () => {
  it("refuses limits out of range, in Hebrew", () => {
    expect(checkLimits(2, 40)).toBeNull();
    expect(checkLimits(0, 0)).toBeNull();
    for (const [d, m] of [[-1, 40], [21, 40], [2, 201], [NaN, 40], [2, Infinity]]) expect(checkLimits(d, m)).toMatch(/[א-ת]/);
  });
  it("never shows a real cost as zero", () => {
    expect(money(0)).toBe("$0.00");
    expect(money(0.004)).toBe("<$0.01");
    expect(money(1.239)).toBe("$1.24");
  });
  it("knows the month's days and refuses nonsense and the future", () => {
    expect(monthRange("2027-02", "2027-03-05")).toEqual({ from: "2027-02-01", to: "2027-02-28", days: 28 });
    expect(monthRange("2027-01", "2026-12-22")).toBeNull();
    expect(monthRange("2026-13", "2026-12-22")).toBeNull();
  });
});
