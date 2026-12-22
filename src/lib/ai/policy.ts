/** When a request may go to Claude right away, and what an API error means. Pure and client-safe. */

/** credits: none left or a spend limit; key: missing, revoked or expired; busy: try later; input: the material itself */
export type Trouble = "credits" | "key" | "busy" | "input";

export function troubleOf(e: unknown): Trouble {
  const x = (e ?? {}) as { status?: number; message?: string; error?: { error?: { details?: { error_code?: string } } } };
  if (x.status === 402) return "credits";
  if (x.status === 401 || x.status === 403) return "key";
  if (x.status === 429 && /spend_limit/.test(x.error?.error?.details?.error_code ?? "")) return "credits";
  // These two arrive as a plain 400 with no code of their own, so the text is all there is to go by.
  if (x.status === 400 && /credit balance|usage limits?|spend limit/i.test(x.message ?? "")) return "credits";
  if (x.status === 400 || x.status === 404 || x.status === 413 || x.status === 422) return "input";
  return "busy";
}

export interface AiState {
  instantOn: boolean;
  dailyLimit: number;
  monthlyLimit: number;
  /** the day I chose to go over the daily limit */
  liftDate: string | null;
  pausedReason: "credits" | "key" | null;
  retryAt: string | null;
}
export const AI_DEFAULTS: AiState = { instantOn: false, dailyLimit: 2, monthlyLimit: 40, liftDate: null, pausedReason: null, retryAt: null };

export interface Spent {
  today: number;
  month: number;
}
export type Closed = "off" | "credits" | "key" | "daily" | "monthly";
export type Gate = { instant: true } | { instant: false; why: Closed };

export function gate(s: AiState, spent: Spent, now: { date: string; iso: string }): Gate {
  if (!s.instantOn) return { instant: false, why: "off" };
  if (s.pausedReason && s.retryAt && Date.parse(s.retryAt) > Date.parse(now.iso)) return { instant: false, why: s.pausedReason };
  if (spent.month >= s.monthlyLimit) return { instant: false, why: "monthly" };
  if (spent.today >= s.dailyLimit && s.liftDate !== now.date) return { instant: false, why: "daily" };
  return { instant: true };
}

/** After this many instant tries a request is left to the scheduled task, so a bad one can't keep spending. */
export const MAX_TRIES = 3;

export type When = "now" | "noon" | "morning";
export const WHEN_LABEL: Record<When, string> = { now: "עכשיו", noon: "עד הצהריים", morning: "עד הבוקר" };

/** The scheduled runs (docs/scheduled-tasks.md), in minutes since midnight, Israel time. */
const MORNING = 5 * 60 + 25;
const NOON = 13 * 60 + 10;
export const nextRun = (minutes: number): "noon" | "morning" => (minutes >= MORNING && minutes < NOON ? "noon" : "morning");

/** When a request that is waiting will be answered. */
export const whenFor = (g: Gate, attempts: number, minutes: number): When => (g.instant && attempts < MAX_TRIES ? "now" : nextRun(minutes));
