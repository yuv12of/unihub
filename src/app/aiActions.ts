"use server";
/** The AI tab in Settings: what Claude cost, the limits, and the switch for instant answers. Owner only. */
import { action, must, type ActionCtx, type Failed } from "@/app/guard";
import { gate, type AiState, type Gate } from "@/lib/ai/policy";
import { STATE_COLS, readState } from "@/lib/ai/run";
import { checkLimits, monthRange, type UsageRow } from "@/lib/ai/usage";
import { addDays, todayInIsrael } from "@/lib/semester";

export interface AiUsage {
  month: string;
  today: string;
  /** from 6 days before the month, so "this week" is whole on the 1st too */
  rows: UsageRow[];
  state: AiState;
  gate: Gate;
}

const owner = (c: ActionCtx) => {
  if (!c.isAdmin) throw new Error("תכונות AI פעילות כרגע רק בחשבון הראשי");
};

async function usage({ supabase, userId }: ActionCtx, month: string): Promise<AiUsage> {
  const today = todayInIsrael();
  const range = monthRange(month, today);
  if (!range) throw new Error("חודש לא תקין");
  const rowsOf = async (p_from: string, p_to: string): Promise<UsageRow[]> => {
    const { data } = must(await supabase.rpc("ai_usage", { p_from, p_to }));
    return ((data ?? []) as { day: string; kind: UsageRow["kind"]; route: UsageRow["route"]; requests: number; cost_usd: number | string }[]).map((r) => ({
      day: r.day,
      kind: r.kind,
      route: r.route,
      requests: Number(r.requests),
      cost: Number(r.cost_usd),
    }));
  };
  const thisMonth = today.slice(0, 7);
  const [rows, { data: row }] = await Promise.all([rowsOf(addDays(range.from, -6), range.to), supabase.from("ai_state").select(STATE_COLS).eq("user_id", userId).maybeSingle()]);
  // the limits are about today, whichever month is on screen
  const now = month === thisMonth ? rows : await rowsOf(`${thisMonth}-01`, today);
  const sum = (f: (r: UsageRow) => boolean) => now.filter(f).reduce((s, r) => s + r.cost, 0);
  const state = readState(row);
  const spent = { today: sum((r) => r.day === today), month: sum((r) => r.day.startsWith(thisMonth)) };
  return { month, today, rows, state, gate: gate(state, spent, { date: today, iso: new Date().toISOString() }) };
}

export async function getAiUsage(month: string): Promise<AiUsage | Failed> {
  return action("getAiUsage", async (c) => {
    owner(c);
    return usage(c, month);
  });
}

export async function saveAiSettings(input: { instantOn: boolean; dailyLimit: number; monthlyLimit: number }): Promise<void | Failed> {
  return action("saveAiSettings", async (c) => {
    owner(c);
    const daily = Number(input.dailyLimit);
    const monthly = Number(input.monthlyLimit);
    const bad = checkLimits(daily, monthly);
    if (bad) throw new Error(bad);
    must(await c.supabase.from("ai_state").upsert({ user_id: c.userId, instant_on: input.instantOn === true, daily_limit_usd: daily, monthly_limit_usd: monthly }));
  });
}

/** Go over the daily limit, today only. */
export async function liftToday(): Promise<void | Failed> {
  return action("liftToday", async (c) => {
    owner(c);
    must(await c.supabase.from("ai_state").upsert({ user_id: c.userId, lift_date: todayInIsrael() }));
  });
}

/** Stop waiting after a pause: I added credits or replaced the key. */
export async function retryAi(): Promise<void | Failed> {
  return action("retryAi", async (c) => {
    owner(c);
    must(await c.supabase.from("ai_state").update({ paused_reason: null, retry_at: null }).eq("user_id", c.userId));
  });
}
