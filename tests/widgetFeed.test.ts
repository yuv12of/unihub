import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/privateFeed", async (orig) => ({
  ...(await orig<typeof import("@/lib/privateFeed")>()),
  anonClient: () => ({ rpc }),
}));
vi.mock("@/lib/hebcal", () => ({ restFor: async () => ({ offDays: [], busy: [] }) }));

import { loadWidget } from "@/lib/widgetFeed";

const feed = {
  routines: [], routine_logs: [], off_days: [], courses: [], accounts_pending: 0, prefs: null,
  progress: [], exams: [], events: [], session_status: {}, session_minutes: {},
  updates_pending: 0, cards_due: 7, readings: [],
};

describe("loadWidget", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("rejects on an RPC error (not a refused key)", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "x" } });
    await expect(loadWidget("k", "https://a")).rejects.toThrow("x");
  });

  it("null when there is no error and no data (unknown key)", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await loadWidget("k", "https://a")).toBeNull();
  });

  it("builds a payload from a minimal feed", async () => {
    rpc.mockResolvedValueOnce({ data: feed, error: null });
    const p = await loadWidget("k", "https://a");
    expect(rpc).toHaveBeenCalledWith("widget_feed", { p_token: "k" });
    expect(p?.v).toBe(1);
    expect(p?.counts.cards).toBe(7);
  });
});
