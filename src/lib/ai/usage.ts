/** What the AI tab shows about cost. Pure and client-safe; the sums per day come from SQL (ai_usage). */
import type { AiKind } from "@/lib/ai/models";
import { addDays } from "@/lib/semester";

export interface UsageRow {
  day: string;
  kind: AiKind;
  route: "instant" | "scheduled";
  requests: number;
  cost: number;
}
export interface DayBar {
  day: string;
  total: number;
  byKind: Partial<Record<AiKind, number>>;
}

export function dailyBars(rows: UsageRow[], from: string, to: string): DayBar[] {
  const out: DayBar[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const byKind: DayBar["byKind"] = {};
    let total = 0;
    for (const r of rows)
      if (r.day === day && r.cost > 0) {
        byKind[r.kind] = (byKind[r.kind] ?? 0) + r.cost;
        total += r.cost;
      }
    out.push({ day, total, byKind });
  }
  return out;
}

/** The month's cost if it goes on like this. Null in the first two days, when there's nothing to go by. */
export const forecast = (spent: number, day: number, daysInMonth: number): number | null => (day < 3 ? null : (spent / day) * daysInMonth);

export interface TaskRow {
  kind: AiKind;
  requests: number;
  instant: number;
  scheduled: number;
  cost: number;
  /** per instant request; null when there were none */
  average: number | null;
}
export function taskRows(rows: UsageRow[]): TaskRow[] {
  const by = new Map<AiKind, TaskRow>();
  for (const r of rows) {
    const t = by.get(r.kind) ?? { kind: r.kind, requests: 0, instant: 0, scheduled: 0, cost: 0, average: null };
    t.requests += r.requests;
    t[r.route] += r.requests;
    t.cost += r.cost;
    t.average = t.instant ? t.cost / t.instant : null;
    by.set(r.kind, t);
  }
  return [...by.values()].sort((a, b) => b.cost - a.cost || b.requests - a.requests);
}

/** Why these limits can't be saved, or null. The database has the same bounds. */
export function checkLimits(daily: number, monthly: number): string | null {
  if (!(daily >= 0 && daily <= 20)) return "מגבלה יומית: בין 0 ל־20 דולר";
  if (!(monthly >= 0 && monthly <= 200)) return "מגבלה חודשית: בין 0 ל־200 דולר";
  return null;
}

export const money = (v: number) => (v > 0 && v < 0.01 ? "<$0.01" : `$${v.toFixed(2)}`);

export function monthRange(month: string, today: string): { from: string; to: string; days: number } | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > today.slice(0, 7)) return null;
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${days}`, days };
}
