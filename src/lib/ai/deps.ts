import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { claude } from "@/lib/ai/client";
import { adminHintStore, makeHintsHandler } from "@/lib/ai/hints";
import { adminStore, type Deps } from "@/lib/ai/run";
import { todayInIsrael } from "@/lib/semester";

/** Everything a request needs on the live site. */
export const liveDeps = (admin: SupabaseClient): Deps => ({
  store: adminStore(admin),
  ask: claude(),
  handlers: { hints: makeHintsHandler(adminHintStore(admin)) },
  now: { date: todayInIsrael(), iso: new Date().toISOString() },
});
