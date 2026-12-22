import { describe, expect, it, vi } from "vitest";
import { BadAnswer, Refused, type Claude } from "@/lib/ai/client";
import { AI_DEFAULTS, type AiState } from "@/lib/ai/policy";
import { Unreadable, resumeWaiting, runRequest, type AiRequest, type CallRow, type Handler, type Store } from "@/lib/ai/run";

const T0 = Date.parse("2026-12-22T12:00:00.000Z");
const usage = { input: 1000, output: 100, cacheWrite: 0, cacheRead: 0 };
const COST = 0.003; // Sonnet 5.6
const ok: Claude = async () => ({ data: {}, usage });
const fail = (e: unknown): Claude => async () => {
  throw e;
};

function world(over: { owner?: boolean; spent?: number[]; logFails?: boolean; msLeft?: number; state?: Partial<AiState>; row?: Partial<AiRequest>; ask?: Claude | null; handler?: Handler; ageMs?: number } = {}) {
  const row: AiRequest = { id: "r1", userId: "u1", kind: "hints", status: "waiting", attempts: 0, subject: { n: "02" }, requestedAt: new Date(T0 - (over.ageMs ?? 1000)).toISOString(), ...over.row };
  let holder: string | null = null;
  const log = { calls: [] as CallRow[], notes: [] as string[], error: null as string | null };
  let state: AiState = { ...AI_DEFAULTS, instantOn: true, ...over.state };
  const store: Store = {
    open: async () => row.id,
    get: async (id) => (id === row.id ? { ...row } : null),
    claim: async (_id, worker) => {
      if (row.status !== "waiting") return false;
      row.status = "running";
      row.attempts++;
      holder = worker;
      return true;
    },
    finish: async (_id, worker, status, error) => {
      if (holder !== worker) return false;
      row.status = status;
      log.error = error ?? null;
      holder = null;
      return true;
    },
    state: async () => state,
    isOwner: async () => over.owner ?? true,
    spent: async () => ({ today: over.spent?.length ? over.spent.shift()! : 0, month: 0 }),
    pause: async (_u, pausedReason, retryAt) => void (state = { ...state, pausedReason, retryAt }),
    resume: async () => void (state = { ...state, pausedReason: null, retryAt: null }),
    logCall: async (c) => {
      if (over.logFails) throw new Error("db down");
      log.calls.push(c);
    },
    notify: async (_u, n) => void log.notes.push(n.kind),
    oldestWaiting: async () => (row.status === "waiting" && row.attempts < 3 ? row.id : null),
  };
  const ask = vi.fn(over.ask === null ? ok : (over.ask ?? ok));
  const handler: Handler =
    over.handler ??
    (async (c) => {
      await c.ask({ model: "claude-sonnet-5-6", system: "", text: "", schema: {}, maxTokens: 1 });
      return { title: "t", body: "b", url: "/x" };
    });
  const deps = { store, ask: over.ask === null ? null : ask, handlers: { hints: handler, check: handler }, now: { date: "2026-12-22", iso: new Date(T0).toISOString() }, deadline: Date.now() + (over.msLeft ?? 280_000) };
  return { row, log, deps, ask, state: () => state, steal: () => (holder = "someone else") };
}

describe("runRequest", () => {
  it("answers, logs the cost, and stays quiet when I'm still at the screen", async () => {
    const w = world();
    expect(await runRequest("r1", w.deps)).toBe("done");
    expect(w.row.status).toBe("done");
    expect(w.log.calls).toEqual([expect.objectContaining({ userId: "u1", requestId: "r1", kind: "hints", model: "claude-sonnet-5-6", usage, ok: true })]);
    expect(w.log.calls[0].costUsd).toBeCloseTo(COST);
    expect(w.log.notes).toEqual([]);
  });
  it("a refusal is final: it isn't paid for three times", async () => {
    const w = world({ ask: fail(new Refused("refused: x", usage)) });
    expect(await runRequest("r1", w.deps)).toBe("failed");
    expect(w.row.status).toBe("failed");
    expect(w.log.calls).toEqual([expect.objectContaining({ ok: false })]);
    expect(w.log.error).toContain("סירב");
  });
  it("tells me when the answer came more than 2 minutes after I asked", async () => {
    const w = world({ ageMs: 121_000 });
    await runRequest("r1", w.deps);
    expect(w.log.notes).toEqual(["ai_ready"]);
  });
  it("out of credits: keeps the request waiting and pauses for 3 hours", async () => {
    const w = world({ ask: fail({ status: 402 }) });
    expect(await runRequest("r1", w.deps)).toBe("waiting");
    expect(w.row.status).toBe("waiting");
    expect(w.state()).toMatchObject({ pausedReason: "credits", retryAt: new Date(T0 + 3 * 3600_000).toISOString() });
    expect(w.log.notes).toEqual([]);
  });
  it("bad key: pauses for 6 hours and tells me once", async () => {
    const w = world({ ask: fail({ status: 401 }) });
    expect(await runRequest("r1", w.deps)).toBe("waiting");
    expect(w.state()).toMatchObject({ pausedReason: "key", retryAt: new Date(T0 + 6 * 3600_000).toISOString() });
    expect(w.log.notes).toEqual(["ai_key"]);
    await runRequest("r1", { ...w.deps, now: { date: "2026-12-22", iso: new Date(T0 + 7 * 3600_000).toISOString() } });
    expect(w.log.notes).toEqual(["ai_key"]);
  });
  it("no key at all is a bad key, without using up a try", async () => {
    const w = world({ ask: null });
    expect(await runRequest("r1", w.deps)).toBe("waiting");
    expect(w.row.attempts).toBe(0);
    expect(w.state().pausedReason).toBe("key");
  });
  it("busy: waits, without pausing anything", async () => {
    const w = world({ ask: fail({ status: 529 }) });
    expect(await runRequest("r1", w.deps)).toBe("waiting");
    expect(w.state().pausedReason).toBeNull();
  });
  it("material that can't be used fails with a reason in Hebrew", async () => {
    const a = world({ handler: async () => { throw new Unreadable("אין דף מטלה"); } });
    expect(await runRequest("r1", a.deps)).toBe("failed");
    expect(a.log.error).toBe("אין דף מטלה");
    const b = world({ ask: fail({ status: 400, message: "Could not process PDF" }) });
    expect(await runRequest("r1", b.deps)).toBe("failed");
    expect(b.log.error).toMatch(/[א-ת]/);
  });
  it("an answer that can't be used is paid for once and left waiting", async () => {
    const w = world({ ask: fail(new BadAnswer("not JSON", usage)) });
    expect(await runRequest("r1", w.deps)).toBe("waiting");
    expect(w.ask).toHaveBeenCalledTimes(1);
    expect(w.log.calls.map((c) => c.ok)).toEqual([false]);
  });
  it("never runs for anyone but the owner, whatever their settings say", async () => {
    const w = world({ owner: false });
    expect(await runRequest("r1", w.deps)).toBe("skipped");
    expect(w.row.attempts).toBe(0);
    expect(w.ask).not.toHaveBeenCalled();
  });
  const twice: Handler = async (c) => {
    const a = { model: "claude-sonnet-5-6" as const, system: "", text: "", schema: {}, maxTokens: 1 };
    await c.ask(a);
    await c.ask(a);
    return { title: "t", body: "b", url: "/x" };
  };
  it("checks the limits again before a second call in the same run", async () => {
    const w = world({ handler: twice, spent: [0, 2] });
    expect(await runRequest("r1", w.deps)).toBe("waiting");
    expect(w.ask).toHaveBeenCalledTimes(1);
  });
  it("doesn't start a call it has no time to wait for, and tells each call how long it has", async () => {
    const late = world({ msLeft: 30_000 });
    expect(await runRequest("r1", late.deps)).toBe("skipped");
    expect(late.row.attempts).toBe(0);
    const w = world({ msLeft: 200_000 });
    await runRequest("r1", w.deps);
    const ms = (w.ask.mock.calls[0][0] as { waitMs?: number }).waitMs!;
    expect(ms).toBeGreaterThan(190_000);
    expect(ms).toBeLessThanOrEqual(200_000);
  });
  it("keeps a paid answer even when writing down its cost fails", async () => {
    const w = world({ logFails: true });
    expect(await runRequest("r1", w.deps)).toBe("done");
    expect(w.ask).toHaveBeenCalledTimes(1);
  });
  it("a success clears an old pause", async () => {
    const w = world({ state: { pausedReason: "credits", retryAt: new Date(T0 - 1).toISOString() } });
    await runRequest("r1", w.deps);
    expect(w.state().pausedReason).toBeNull();
  });
  it("doesn't touch a request someone else holds, or one that is closed to instant", async () => {
    const held = world({ row: { status: "running" } });
    expect(await runRequest("r1", held.deps)).toBe("skipped");
    const off = world({ state: { instantOn: false } });
    expect(await runRequest("r1", off.deps)).toBe("skipped");
    expect(off.row).toMatchObject({ status: "waiting", attempts: 0 });
    for (const w of [held, off]) expect(w.ask).not.toHaveBeenCalled();
    expect(await runRequest("nope", off.deps)).toBe("skipped");
  });
  it("two taps make one call", async () => {
    const w = world();
    const r = await Promise.all([runRequest("r1", w.deps), runRequest("r1", w.deps)]);
    expect(r.sort()).toEqual(["done", "skipped"]);
    expect(w.ask).toHaveBeenCalledTimes(1);
  });
  it("a late answer, after someone else took over, is dropped quietly", async () => {
    const w = world({ ageMs: 700_000 });
    w.deps.handlers.hints = async () => {
      w.steal();
      return { title: "t", body: "b", url: "/x" };
    };
    expect(await runRequest("r1", w.deps)).toBe("skipped");
    expect(w.log.notes).toEqual([]);
  });
  it("after 3 tries it is left to the scheduled task", async () => {
    const w = world({ row: { attempts: 3 } });
    expect(await runRequest("r1", w.deps)).toBe("skipped");
    expect(w.ask).not.toHaveBeenCalled();
  });
});

describe("resumeWaiting", () => {
  it("answers a request whose tab was closed before it ran", async () => {
    const w = world({ ageMs: 600_000 });
    expect(await resumeWaiting(w.deps)).toBe(1);
    expect(w.row.status).toBe("done");
    expect(await resumeWaiting(w.deps)).toBe(0);
  });
  it("does nothing while instant is closed", async () => {
    const w = world({ state: { instantOn: false } });
    expect(await resumeWaiting(w.deps)).toBe(0);
    expect(w.ask).not.toHaveBeenCalled();
  });
});
