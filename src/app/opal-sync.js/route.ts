import { opalScriptSource } from "@/lib/opalScript";

/**
 * The script the Unihub bookmark loads on Opal (lib/opalScript). Public (proxy PUBLIC_PATHS): it holds no
 * data, only the page readers and this site's origin; everything it reads goes to /checked/receive.
 */
export function GET(req: Request) {
  return new Response(opalScriptSource(new URL(req.url).origin), {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
