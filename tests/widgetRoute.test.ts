import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/widgetFeed", () => ({ loadWidget: vi.fn() }));

import { GET } from "@/app/api/widget/route";
import { loadWidget } from "@/lib/widgetFeed";

const KEY = "ab12".repeat(12);
const call = (headers: Record<string, string> = {}) => GET(new Request("https://unihub.example/api/widget", { headers }));

describe("GET /api/widget", () => {
  beforeEach(() => {
    vi.mocked(loadWidget).mockReset();
  });

  it("401 without a key", async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("401 for a malformed key without loading", async () => {
    const res = await call({ authorization: "Bearer nothex" });
    expect(res.status).toBe(401);
    expect(loadWidget).not.toHaveBeenCalled();
  });

  it("401 for an unknown key", async () => {
    vi.mocked(loadWidget).mockResolvedValue(null);
    const res = await call({ authorization: `Bearer ${KEY}` });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
  });

  it("503 unavailable when loading throws", async () => {
    vi.mocked(loadWidget).mockRejectedValue(new Error("down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call({ authorization: `Bearer ${KEY}` });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "unavailable" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    spy.mockRestore();
  });

  it("200 with the payload, no-store, and the request origin", async () => {
    const payload = { v: 1, at: "x" };
    vi.mocked(loadWidget).mockResolvedValue(payload as never);
    const res = await call({ authorization: `Bearer ${KEY}`, host: "app.example", "x-forwarded-proto": "https" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(payload);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(loadWidget).toHaveBeenCalledWith(KEY, "https://app.example");
  });

  it("falls back to the URL origin without a host header", async () => {
    vi.mocked(loadWidget).mockResolvedValue({ v: 1 } as never);
    await call({ authorization: `Bearer ${KEY}` });
    expect(loadWidget).toHaveBeenCalledWith(KEY, "https://unihub.example");
  });

  it("proxy lists both paths as public", () => {
    const src = readFileSync("src/proxy.ts", "utf8");
    const line = src.split("\n").find((l) => l.includes("PUBLIC_PATHS ="))!;
    expect(line).toContain('"/api/widget"');
    expect(line).toContain('"/widget.js"');
  });
});
