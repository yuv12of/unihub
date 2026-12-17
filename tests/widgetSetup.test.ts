import { createContext, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions", () => ({ resetWidgetKey: vi.fn() }));
vi.mock("@/components/ActionForm", () => ({
  FormFailed: createContext(false),
  ActionForm: ({ children }: { children: unknown }) => createElement("form", null, children as never),
}));

import { WidgetSetup } from "@/components/WidgetSetup";

const KEY = "ab12".repeat(12);
const ORIGIN = "https://unihub.example";
const html = (key: string | null) => renderToStaticMarkup(createElement(WidgetSetup, { origin: ORIGIN, widgetKey: key }));
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

describe("WidgetSetup", () => {
  it("without a key: the section, the create button, no script", () => {
    const out = html(null);
    expect(out).toContain('id="widgets"');
    expect(out).toContain("scroll-mt-24");
    expect(unescape(out)).toContain("וידג'טים לאייפון ולאייפד");
    expect(unescape(out)).toContain("יצירת מפתח לווידג'טים");
    expect(out).not.toContain(KEY);
    expect(out).not.toContain("<textarea");
    expect(unescape(out)).not.toContain("מפתח חדש (הישן יפסיק לעבוד)");
  });

  it("with a key: the loader, the six Parameters, the notes, the replace button", () => {
    const out = unescape(html(KEY));
    expect(out).toContain(ORIGIN);
    expect(out).toContain(KEY);
    expect(out).toContain("<textarea");
    for (const p of ["next", "today", "deadlines", "week", "actions", "board"]) expect(out).toContain(`>${p}<`);
    expect(out).toContain("Safari");
    expect(out).toContain("flip");
    expect(out).toContain("15");
    expect(out).toContain("מפתח חדש (הישן יפסיק לעבוד)");
    expect(out).not.toContain("יצירת מפתח לווידג'טים");
  });
});
