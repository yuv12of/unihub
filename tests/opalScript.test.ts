// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { opalScriptSource } from "@/lib/opalScript";
import { bookmarklet } from "@/lib/sheilta";

const fx = (name: string) => readFileSync(`${process.cwd()}/tests/fixtures/${name}`, "utf8");
const ORIGIN = "https://unihub.example";
const LIST = "https://opal.openu.ac.il/mod/ouilassign/index.php?id=55315";

/** Runs /opal-sync.js against fixture pages: index → opal-index.html, every ממ"ן page → opal-view.html. */
async function run(opts: { have?: string[]; viewHtml?: string; listFails?: boolean } = {}) {
  const posted: { msg: Record<string, unknown>; origin: string }[] = [];
  const win = { postMessage: (msg: Record<string, unknown>, origin: string) => posted.push({ msg, origin }) };
  (window as unknown as { __unihub: unknown }).__unihub = win;
  const fetched: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    if (url.includes("index.php")) {
      if (opts.listFails) throw new TypeError("Failed to fetch");
      return new Response(fx("opal-index.html"));
    }
    if (url.includes("download.php")) return new Response(new TextEncoder().encode("%PDF-1.7 marked").buffer);
    return new Response(opts.viewHtml ?? fx("opal-view.html"));
  });
  vi.stubGlobal("alert", () => {});
  new Function(opalScriptSource(ORIGIN))();
  // Unihub's receive page answers "ready" with my course lists and what it already has
  window.dispatchEvent(
    new MessageEvent("message", { origin: ORIGIN, data: { type: "unihub-ready", courses: [{ code: "20474", short: "אינפי", url: LIST }, { code: "20109", short: "x", url: "https://evil.example/" }], have: opts.have ?? [] } }),
  );
  await vi.waitFor(() => expect(posted.some((p) => p.msg.type === "unihub-opal" || p.msg.type === "unihub-error")).toBe(true));
  vi.unstubAllGlobals();
  return { posted, fetched, done: posted.find((p) => p.msg.type === "unihub-opal" || p.msg.type === "unihub-error")! };
}

describe("/opal-sync.js (runs on Opal)", () => {
  it("reads every assignment of my courses and sends them to Unihub only", async () => {
    const { done } = await run();
    expect(done.origin).toBe(ORIGIN);
    const items = done.msg.items as { n: string; url: string; status: string }[];
    expect(items.map((i) => i.n)).toEqual(["01", "02", "03", "04", "06"]);
    expect(items[0]).toMatchObject({ code: "20474", url: "https://opal.openu.ac.il/mod/ouilassign/view.php?id=7046866", status: "checked", grade: 100, hasChecked: true });
  });
  it("only fetches Opal course lists Unihub gave it", async () => {
    const { fetched } = await run();
    expect(fetched.some((u) => u.includes("evil.example"))).toBe(false);
  });
  it("opens only checked ממ״נים, and downloads their marked-up file", async () => {
    const { fetched, done } = await run();
    expect(fetched.filter((u) => u.includes("/mod/ouilassign/view.php"))).toEqual(["https://opal.openu.ac.il/mod/ouilassign/view.php?id=7046866"]);
    expect(fetched).toContain("https://opal.openu.ac.il/mod/ouilassign/view/editpdf/download.php?submissionid=123456&filenum=2&forcedownload=1");
    const files = done.msg.files as { code: string; n: string; bytes: ArrayBuffer }[];
    expect(files.map((f) => `${f.code}-${f.n}`)).toEqual(["20474-01"]);
    expect((done.msg.items as { parts: unknown[] }[])[0].parts).toHaveLength(3);
  });
  it("skips files Unihub already has", async () => {
    const { fetched, done } = await run({ have: ["20474-01"] });
    expect(fetched.some((u) => u.includes("download.php"))).toBe(false);
    expect(done.msg.files).toEqual([]);
  });
  it("says so when Opal is signed out (the list can't be read)", async () => {
    const { done } = await run({ listFails: true });
    expect(done.msg.type).toBe("unihub-error");
    expect(String(done.msg.text)).toContain("להתחבר לאופל");
  });
});

describe("a slow Unihub window (loading, or signing in first)", () => {
  it("keeps saying hello until Unihub answers", async () => {
    vi.useFakeTimers();
    const posted: string[] = [];
    (window as unknown as { __unihub: unknown }).__unihub = { postMessage: (m: { type: string }) => posted.push(m.type) };
    new Function(opalScriptSource(ORIGIN))();
    vi.advanceTimersByTime(3500);
    expect(posted.filter((t) => t === "unihub-hello").length).toBeGreaterThanOrEqual(4);
    vi.useRealTimers();
  });
});

describe("the bookmark on Opal", () => {
  const js = decodeURIComponent(bookmarklet(ORIGIN).slice("javascript:".length));
  it("opens Unihub's window first, then loads the sync script from Unihub", () => {
    const branch = js.slice(js.indexOf("opal.openu.ac.il"));
    expect(branch.indexOf("window.open(")).toBeGreaterThan(-1);
    expect(branch.indexOf("window.open(")).toBeLessThan(branch.indexOf("/opal-sync.js"));
    expect(js).toContain(`${ORIGIN}/checked/receive`);
  });
  it("says so when the window is blocked", () => {
    expect(js).toContain("if(!w){alert(");
  });
  it("still syncs Sheilta", () => {
    expect(js).toContain("coursesApi/get");
  });
});
