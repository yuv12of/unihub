import { after, connection } from "next/server";
import { action } from "@/app/guard";
import { RUN_MS, liveDeps } from "@/lib/ai/deps";
import { runRequest } from "@/lib/ai/run";
import { adminClient } from "@/lib/supabase/admin";
import { deliverNotifications } from "@/lib/push";

/** The answer is written after the reply, so this is how long Claude may take. */
export const maxDuration = 300;

/** Starts one of my own saved AI requests. Replies at once; the screen looks for the result itself. */
export async function POST(req: Request) {
  await connection();
  const deadline = Date.now() + RUN_MS;
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
  const mine = await action("aiRun", async ({ supabase, isAdmin }) => {
    if (!isAdmin || !id) return false;
    // RLS: only my own request comes back
    const { data } = await supabase.from("ai_requests").select("id").eq("id", id).maybeSingle();
    return !!data;
  });
  if (typeof mine === "object") return Response.json({ error: "unauthorized" }, { status: 401 });
  const admin = adminClient();
  if (!mine || !id || !admin) return Response.json({ error: "not found" }, { status: 404 });
  after(async () => {
    try {
      await runRequest(id, liveDeps(admin, deadline));
      await deliverNotifications();
    } catch (e) {
      console.error("[ai run]", e);
    }
  });
  return Response.json({ started: true }, { status: 202 });
}
