import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { claude } from "@/lib/ai/client";
import { adminCheckStore, makeCheckHandler } from "@/lib/ai/check";
import { adminHintStore, makeHintsHandler } from "@/lib/ai/hints";
import { adminStore, type Deps } from "@/lib/ai/run";
import { todayInIsrael } from "@/lib/semester";

/** How long a run may go on inside a route with maxDuration = 300, counted from when the route started. */
export const RUN_MS = 285_000;

/** Everything a request needs on the live site. */
export const liveDeps = (admin: SupabaseClient, deadline: number): Deps => ({
  deadline,
  store: adminStore(admin),
  ask: claude(),
  handlers: { hints: makeHintsHandler(adminHintStore(admin)), check: makeCheckHandler(adminCheckStore(admin)) },
  now: { date: todayInIsrael(), iso: new Date().toISOString() },
});
