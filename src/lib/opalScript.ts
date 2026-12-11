/**
 * /opal-sync.js: what the Unihub bookmark runs on Opal (any Opal page, signed in). The bookmark first opens
 * Unihub's /checked/receive window (window.__unihub) in the tap itself, then loads this script, so the
 * script can change without the bookmark being saved again.
 *
 * The script says "unihub-hello"; the receive page answers "unihub-ready" with my courses' assignment lists and the checked files it already
 * has. The script reads each list, opens the checked ממ"נים, downloads marked-up files it doesn't have, and
 * posts everything back to that window only (lib/opal cleanOpalMessage checks it there).
 */
import { checkedDownloadUrl, parseOpalIndex, parseOpalView } from "@/lib/opal";

type Helpers = { parseOpalIndex: typeof parseOpalIndex; parseOpalView: typeof parseOpalView; checkedDownloadUrl: typeof checkedDownloadUrl };

/** Self-contained: serialized into /opal-sync.js. Uses only its arguments and browser globals. */
export function opalRun(cfg: { origin: string }, h: Helpers) {
  const w = (window as unknown as { __unihub?: Window | null }).__unihub;
  if (!w) return;
  const post = (msg: unknown, transfer: Transferable[] = []) => w.postMessage(msg, cfg.origin, transfer);
  const page = async (url: string) => {
    const r = await fetch(url, { credentials: "include" });
    if (!r.ok) throw new Error(String(r.status));
    return new DOMParser().parseFromString(await r.text(), "text/html");
  };
  const work = async (ready: { courses: { code: string; short: string; url: string }[]; have: string[] }) => {
    const items: unknown[] = [];
    const files: { code: string; n: string; name: string; bytes: ArrayBuffer }[] = [];
    for (const c of ready.courses) {
      if (!/^https:\/\/opal\.openu\.ac\.il\/mod\/ouilassign\/index\.php\?id=\d+$/.test(c.url)) continue;
      post({ type: "unihub-progress", text: `קורא את המטלות ב${c.short}…` });
      let rows;
      try {
        rows = h.parseOpalIndex(await page(c.url));
      } catch {
        post({ type: "unihub-error", text: "לא הצלחתי לקרוא את המטלות באופל. צריך להתחבר לאופל ולנסות שוב." });
        return;
      }
      for (const r of rows) {
        const item: Record<string, unknown> = { code: c.code, ...r, parts: [], hasChecked: false };
        if (r.kind === "file" && r.status === "checked") {
          try {
            const v = h.parseOpalView(await page(r.url));
            item.parts = v.parts;
            item.hasChecked = v.checkedFiles.length > 0;
            const f = v.checkedFiles[0];
            if (f && v.submission && !ready.have.includes(`${c.code}-${r.n}`)) {
              post({ type: "unihub-progress", text: `מוריד את ממ״ן ${r.n} הבדוק ב${c.short}…` });
              const d = await fetch(h.checkedDownloadUrl(v.submission, f.filenum), { credentials: "include" });
              if (d.ok) files.push({ code: c.code, n: r.n, name: f.name, bytes: await d.arrayBuffer() });
            }
          } catch {
            // one page that can't be read doesn't stop the rest
          }
        }
        items.push(item);
      }
    }
    post({ type: "unihub-opal", items, files }, files.map((f) => f.bytes));
  };
  // say hello every second: the receive page answers "unihub-ready" once it has loaded (maybe after a sign-in)
  post({ type: "unihub-hello" });
  const hello = setInterval(() => post({ type: "unihub-hello" }), 1000);
  const timer = setTimeout(() => {
    clearInterval(hello);
    alert("Unihub לא ענה. להתחבר ל־Unihub בחלון שנפתח, וללחוץ שוב על הסימנייה.");
  }, 120000);
  window.addEventListener("message", function f(e: MessageEvent) {
    if (e.origin !== cfg.origin || !e.data || e.data.type !== "unihub-ready") return;
    window.removeEventListener("message", f);
    clearInterval(hello);
    clearTimeout(timer);
    void work(e.data);
  });
}

/** The script's source: the runner and the three page readers, self-contained, with Unihub's origin. */
export function opalScriptSource(origin: string): string {
  return `(${opalRun.toString()})(${JSON.stringify({ origin })},{parseOpalIndex:${parseOpalIndex.toString()},parseOpalView:${parseOpalView.toString()},checkedDownloadUrl:${checkedDownloadUrl.toString()}});`;
}
