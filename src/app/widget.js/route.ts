import { widgetScriptSource } from "@/lib/widgetScript";

/**
 * The Scriptable widgets' drawing code (lib/widgetScript), loaded by the script the user pastes. Public (proxy
 * PUBLIC_PATHS): it holds no user data and no key; the key stays in the user's loader and goes only to /api/widget.
 */
export function GET() {
  return new Response(widgetScriptSource(), {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
