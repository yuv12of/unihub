import { connection } from "next/server";
import { bearer } from "@/lib/privateFeed";
import { loadWidget } from "@/lib/widgetFeed";

const NO_STORE = { "cache-control": "no-store" };
const unauthorized = () => Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

/** Ready-to-draw JSON for the Scriptable widgets, behind the private read-only widget key. */
export async function GET(req: Request) {
  await connection();
  const token = bearer(req);
  if (!token) return unauthorized();
  const h = req.headers;
  const host = h.get("host");
  const origin = host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : new URL(req.url).origin;
  let payload;
  try {
    payload = await loadWidget(token, origin);
  } catch (e) {
    console.error("widget feed failed", e);
    return Response.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
  if (!payload) return unauthorized();
  return Response.json(payload, { headers: NO_STORE });
}
