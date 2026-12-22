import { describe, expect, it } from "vitest";
import { costUsd } from "@/lib/ai/models";
import { WHEN_LABEL, gate, nextRun, troubleOf, whenFor, type AiState } from "@/lib/ai/policy";

describe("costUsd", () => {
  it("uses the list price per million tokens", () => {
    expect(costUsd("claude-sonnet-5-6", { input: 1e6, output: 1e5, cacheWrite: 0, cacheRead: 0 })).toBeCloseTo(3);
    expect(costUsd("claude-opus-5-6", { input: 0, output: 0, cacheWrite: 1e6, cacheRead: 1e6 })).toBeCloseTo(5.2);
  });
  it("Haiku costs more once the whole prompt passes 100k tokens", () => {
    expect(costUsd("claude-haiku-5-5", { input: 50_000, output: 0, cacheWrite: 0, cacheRead: 60_000 })).toBeCloseTo(0.028);
    expect(costUsd("claude-haiku-5-5", { input: 50_000, output: 0, cacheWrite: 0, cacheRead: 50_000 })).toBeCloseTo(0.0055);
  });
});

describe("troubleOf", () => {
  it("credits: out of credit, or a spend limit", () => {
    expect(troubleOf({ status: 402 })).toBe("credits");
    expect(troubleOf({ status: 400, message: "Your credit balance is too low" })).toBe("credits");
    expect(troubleOf({ status: 400, message: "You have reached your specified API usage limits" })).toBe("credits");
    expect(troubleOf({ status: 429, error: { error: { details: { error_code: "enforced_spend_limit_reached" } } } })).toBe("credits");
  });
  it("key, busy and input", () => {
    expect(troubleOf({ status: 401 })).toBe("key");
    expect(troubleOf({ status: 403 })).toBe("key");
    for (const status of [429, 500, 504, 529, undefined]) expect(troubleOf({ status })).toBe("busy");
    expect(troubleOf(null)).toBe("busy");
    expect(troubleOf({ status: 400, message: "Could not process PDF" })).toBe("input");
    expect(troubleOf({ status: 413 })).toBe("input");
    // a wrong model name, not a wrong file
    expect(troubleOf({ status: 404 })).toBe("busy");
  });
});

const on: AiState = { instantOn: true, dailyLimit: 2, monthlyLimit: 40, liftDate: null, pausedReason: null, retryAt: null };
const now = { date: "2026-12-22", iso: "2026-12-22T12:00:00.000Z" };

describe("gate", () => {
  it("is closed until I turn it on", () => {
    expect(gate({ ...on, instantOn: false }, { today: 0, month: 0 }, now)).toEqual({ instant: false, why: "off" });
    expect(gate(on, { today: 1.99, month: 39 }, now)).toEqual({ instant: true });
  });
  it("stops at the daily limit, unless I lifted it today", () => {
    expect(gate(on, { today: 2, month: 5 }, now)).toEqual({ instant: false, why: "daily" });
    expect(gate({ ...on, liftDate: "2026-12-22" }, { today: 2, month: 5 }, now)).toEqual({ instant: true });
    expect(gate({ ...on, liftDate: "2026-12-21" }, { today: 2, month: 5 }, now)).toEqual({ instant: false, why: "daily" });
  });
  it("the monthly limit can't be lifted for a day", () => {
    expect(gate({ ...on, liftDate: "2026-12-22" }, { today: 0, month: 40 }, now)).toEqual({ instant: false, why: "monthly" });
  });
  it("stays paused until it's time to try again", () => {
    expect(gate({ ...on, pausedReason: "credits", retryAt: "2026-12-22T13:00:00.000Z" }, { today: 0, month: 0 }, now)).toEqual({ instant: false, why: "credits" });
    // the database writes the same moment in another format
    expect(gate({ ...on, pausedReason: "key", retryAt: "2026-12-22T14:00:00+02:00" }, { today: 0, month: 0 }, now)).toEqual({ instant: true });
  });
});

describe("the next scheduled run", () => {
  it("is 05:25 or 13:10", () => {
    expect(nextRun(5 * 60 + 24)).toBe("morning");
    expect(nextRun(5 * 60 + 25)).toBe("noon");
    expect(nextRun(13 * 60 + 9)).toBe("noon");
    expect(nextRun(13 * 60 + 10)).toBe("morning");
    expect(WHEN_LABEL).toEqual({ now: "עכשיו", noon: "עד הצהריים", morning: "עד הבוקר" });
  });
});

describe("whenFor", () => {
  it("is now only while instant is open and the request has tries left", () => {
    expect(whenFor({ instant: true }, 0, 600)).toBe("now");
    expect(whenFor({ instant: true }, 3, 600)).toBe("noon");
    expect(whenFor({ instant: false, why: "off" }, 0, 1200)).toBe("morning");
  });
});
