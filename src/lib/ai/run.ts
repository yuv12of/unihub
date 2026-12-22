import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BadAnswer, Refused, type Claude } from "@/lib/ai/client";
import { costUsd, type AiKind, type ModelId, type Usage } from "@/lib/ai/models";
import { AI_DEFAULTS, MAX_TRIES, gate, troubleOf, type AiState, type Spent } from "@/lib/ai/policy";

/**
 * Runs one saved request through the Claude API (tables: migration 0051). Whatever can't be answered
 * now goes back to 'waiting', where the scheduled task (docs/scheduled-tasks.md) or a later tick finds it.
 */
export interface AiRequest {
  id: string;
  userId: string;
  kind: AiKind;
  subject: Record<string, string>;
  status: "waiting" | "running" | "done" | "failed";
  attempts: number;
  requestedAt: string;
}
export interface CallRow {
  userId: string;
  requestId: string;
  kind: AiKind;
  model: ModelId;
  usage: Usage;
  costUsd: number;
  ok: boolean;
}
export interface Note {
  kind: "ai_ready" | "ai_key";
  title: string;
  body: string;
  url: string;
}

export interface Store {
  /** the open request about this subject, or a new one */
  open(userId: string, kind: AiKind, dedupe: string, subject: Record<string, string>): Promise<string>;
  get(id: string): Promise<AiRequest | null>;
  claim(id: string, worker: string, route: "instant"): Promise<boolean>;
  finish(id: string, worker: string, status: "done" | "failed" | "waiting", error?: string): Promise<boolean>;
  /** the only account that may use the key */
  isOwner(userId: string): Promise<boolean>;
  state(userId: string): Promise<AiState>;
  spent(userId: string): Promise<Spent>;
  pause(userId: string, reason: "credits" | "key", retryAt: string): Promise<void>;
  resume(userId: string): Promise<void>;
  logCall(row: CallRow): Promise<void>;
  notify(userId: string, note: Note): Promise<void>;
  /** the oldest request still open to an instant try */
  oldestWaiting(): Promise<string | null>;
}

/** The material can't be used. The message is shown to the owner. */
export class Unreadable extends Error {}

/** Does the work of one kind: asks Claude, checks the answer, saves it. Returns what to say when it's ready. */
export type Handler = (ctx: { userId: string; subject: Record<string, string>; ask: Claude }) => Promise<Omit<Note, "kind">>;

export interface Deps {
  store: Store;
  ask: Claude | null;
  handlers: Record<AiKind, Handler>;
  now: { date: string; iso: string };
  /** when the server stops this run (Date.now() milliseconds): a call that outlives it is money lost */
  deadline: number;
}

/** The run stopped itself: a limit was reached between two calls, or there is no time for another. */
class Enough extends Error {}

const HOUR = 3600_000;
/** Don't start a call with less than this left. */
const MIN_CALL = 60_000;
/** Past this I've probably left the screen, so the phone says it's ready. */
const STILL_THERE = 2 * 60_000;

export async function runRequest(id: string, { store, ask, handlers, now, deadline }: Deps): Promise<"done" | "waiting" | "failed" | "skipped"> {
  const row = await store.get(id);
  if (!row || row.status === "done" || row.status === "failed" || row.attempts >= MAX_TRIES) return "skipped";
  const { userId, kind } = row;
  const started = Date.now();
  if (deadline - started < MIN_CALL || !(await store.isOwner(userId))) return "skipped";
  const state = await store.state(userId);
  if (!gate(state, await store.spent(userId), now).instant) return "skipped";

  const later = (hours: number) => new Date(Date.parse(now.iso) + hours * HOUR).toISOString();
  const badKey = async () => {
    await store.pause(userId, "key", later(6));
    if (state.pausedReason !== "key")
      await store.notify(userId, {
        kind: "ai_key",
        title: "המפתח של Claude לא עובד",
        body: "בקשות AI יחכו להרצות המתוזמנות עד שיוחלף המפתח ב־Vercel.",
        url: "/settings#ai",
      });
  };
  if (!ask) {
    await badKey();
    return "waiting";
  }

  const worker = randomUUID();
  if (!(await store.claim(id, worker, "instant"))) return "skipped";

  /** Every call is written down, also the ones whose answer was useless: they cost the same. */
  let calls = 0;
  const metered: Claude = async (a) => {
    // an answer that was paid for is kept even if its cost can't be written down
    const log = (usage: Usage, ok: boolean) =>
      store.logCall({ userId, requestId: id, kind, model: a.model, usage, costUsd: costUsd(a.model, usage), ok }).catch((e) => console.error("[ai cost]", e));
    if (calls++ > 0 && !gate(state, await store.spent(userId), now).instant) throw new Enough("limit reached");
    const waitMs = deadline - Date.now();
    if (waitMs < MIN_CALL) throw new Enough("no time left");
    try {
      const r = await ask({ ...a, waitMs });
      await log(r.usage, true);
      return r;
    } catch (e) {
      if (e instanceof BadAnswer) await log(e.usage, false);
      throw e;
    }
  };

  try {
    const ready = await handlers[kind]({ userId, subject: row.subject, ask: metered });
    if (!(await store.finish(id, worker, "done"))) return "skipped";
    if (state.pausedReason) await store.resume(userId);
    if (Date.parse(now.iso) + (Date.now() - started) - Date.parse(row.requestedAt) > STILL_THERE) await store.notify(userId, { kind: "ai_ready", ...ready });
    return "done";
  } catch (e) {
    if (e instanceof Refused) {
      console.error(`[ai ${kind}]`, e.message);
      await store.finish(id, worker, "failed", "Claude סירב לענות על הבקשה. הסיבה נרשמה ביומן השגיאות.");
      return "failed";
    }
    const trouble = e instanceof Unreadable || e instanceof BadAnswer ? null : troubleOf(e);
    if (e instanceof Unreadable || trouble === "input") {
      await store.finish(id, worker, "failed", e instanceof Unreadable ? e.message : "Claude לא הצליח לפתוח את הקובץ");
      return "failed";
    }
    console.error(`[ai ${kind}]`, trouble ?? "bad answer", e instanceof Error ? e.message : e);
    await store.finish(id, worker, "waiting");
    if (trouble === "credits") await store.pause(userId, "credits", later(3));
    if (trouble === "key") await badKey();
    return "waiting";
  }
}

/** From the 10-minute tick: one request nobody ran (a closed tab, credits that came back). */
export async function resumeWaiting(deps: Deps): Promise<number> {
  const id = await deps.store.oldestWaiting();
  return id && (await runRequest(id, deps)) === "done" ? 1 : 0;
}

type StateRow = { instant_on: boolean; daily_limit_usd: number | string; monthly_limit_usd: number | string; lift_date: string | null; paused_reason: AiState["pausedReason"]; retry_at: string | null };
export const STATE_COLS = "instant_on, daily_limit_usd, monthly_limit_usd, lift_date, paused_reason, retry_at";
export const readState = (r: StateRow | null): AiState =>
  r
    ? { instantOn: r.instant_on, dailyLimit: Number(r.daily_limit_usd), monthlyLimit: Number(r.monthly_limit_usd), liftDate: r.lift_date, pausedReason: r.paused_reason, retryAt: r.retry_at }
    : AI_DEFAULTS;

/** The store on the live database, with the server key (the browser can only read these tables). */
export function adminStore(admin: SupabaseClient): Store {
  const ok = <R extends { error: { message: string } | null }>(r: R): R => {
    if (r.error) throw new Error(r.error.message);
    return r;
  };
  return {
    async open(user_id, kind, dedupe, subject) {
      const ins = await admin.from("ai_requests").insert({ user_id, kind, dedupe, subject }).select("id").single();
      if (!ins.error) return ins.data.id as string;
      if (ins.error.code !== "23505") throw new Error(ins.error.message);
      const { data } = ok(await admin.from("ai_requests").select("id").match({ user_id, kind, dedupe }).in("status", ["waiting", "running"]).limit(1).single());
      return data!.id as string;
    },
    async get(id) {
      const { data: r } = ok(await admin.from("ai_requests").select("id, user_id, kind, subject, status, attempts, requested_at").eq("id", id).maybeSingle());
      return r ? { id: r.id, userId: r.user_id, kind: r.kind, subject: r.subject, status: r.status, attempts: r.attempts, requestedAt: r.requested_at } : null;
    },
    claim: async (p_id, p_worker, p_route) => ok(await admin.rpc("ai_claim", { p_id, p_worker, p_route })).data === true,
    finish: async (p_id, p_worker, p_status, p_error) => ok(await admin.rpc("ai_finish", { p_id, p_worker, p_status, p_error: p_error ?? null })).data === true,
    isOwner: async (id) => ok(await admin.from("profiles").select("is_admin").eq("id", id).maybeSingle()).data?.is_admin === true,
    state: async (userId) => readState(ok(await admin.from("ai_state").select(STATE_COLS).eq("user_id", userId).maybeSingle()).data),
    async spent(p_user) {
      const { data } = ok(await admin.rpc("ai_spent", { p_user }).single());
      const r = data as { today: number | string; month: number | string };
      return { today: Number(r.today), month: Number(r.month) };
    },
    async pause(user_id, paused_reason, retry_at) {
      ok(await admin.from("ai_state").update({ paused_reason, retry_at }).eq("user_id", user_id));
    },
    async resume(user_id) {
      ok(await admin.from("ai_state").update({ paused_reason: null, retry_at: null }).eq("user_id", user_id));
    },
    async logCall(c) {
      ok(
        await admin.from("ai_calls").insert({
          user_id: c.userId,
          request_id: c.requestId,
          kind: c.kind,
          model: c.model,
          input_tokens: c.usage.input,
          output_tokens: c.usage.output,
          cache_write_tokens: c.usage.cacheWrite,
          cache_read_tokens: c.usage.cacheRead,
          cost_usd: c.costUsd,
          ok: c.ok,
        }),
      );
    },
    async notify(user_id, n) {
      ok(await admin.from("notifications").insert({ user_id, ...n }));
    },
    async oldestWaiting() {
      const owners = (ok(await admin.from("profiles").select("id").eq("is_admin", true)).data ?? []).map((p) => p.id as string);
      if (!owners.length) return null;
      const stale = new Date(Date.now() - 10 * 60_000).toISOString();
      const { data } = ok(
        await admin
          .from("ai_requests")
          .select("id")
          .in("user_id", owners)
          .or(`status.eq.waiting,and(status.eq.running,claimed_at.lt.${stale})`)
          .lt("attempts", MAX_TRIES)
          .order("requested_at")
          .limit(1)
          .maybeSingle(),
      );
      return (data?.id as string | undefined) ?? null;
    },
  };
}
