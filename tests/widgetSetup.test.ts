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
    expect(out).toContain('<b dir="ltr">today flip</b>');
    expect(out).toContain("בדרך כלל כל 15 עד 30 דקות");
    expect(out).toContain('העיגול שבמסך הנעילה מציג תמיד את טבעת השבוע, בלי קשר ל־<b dir="ltr">Parameter</b>.');
    expect(out).toContain("מפתח חדש (הישן יפסיק לעבוד)");
    expect(out).not.toContain("יצירת מפתח לווידג'טים");
  });

  it("the sizes and notes say what the script does", () => {
    const out = unescape(html(KEY));
    expect(out).toContain("קטן, בינוני, גדול, מסך נעילה (מלבן ושורה)");
    expect(out).toContain("קטן, בינוני, גדול, מסך נעילה (עיגול)");
    expect(out).toContain('<b dir="ltr">today</b> בגודל קטן מציג את <b dir="ltr">next</b>.');
    expect(out).toContain('<b dir="ltr">board</b> בכל גודל חוץ מהענק של האייפד מציג את <b dir="ltr">today</b>.');
    expect(out).toContain('המלבן והשורה שבמסך הנעילה מציגים תמיד את <b dir="ltr">next</b>.');
    expect(out).toContain("<li>בשאר המקרים, גודל שאין לווידג'ט מציג את הגודל הקרוב אליו.");
    expect(out).not.toContain("<li>גודל שאין");
    expect(out).toContain("מי שמחזיק בסקריפט יכול לקרוא את כל נתוני התוכנית בחשבון: קורסים, הגשות וציונים, אירועים ביומן, שגרות והיסטוריית לימוד (קריאה בלבד, בלי לשנות). אל תשתפו אותו.");
    expect(out).toContain("הסקריפט מוריד מאתר Unihub הזה קוד ומריץ אותו בתוך Scriptable, ולכן הדביקו רק סקריפט שהעתקתם מההגדרות של Unihub שלכם.");
  });

  it("spells וידג'ט at the start of a word and ווידג'ט after a prefix letter", () => {
    const text = unescape(html(KEY)).replace(/<[^>]+>/g, " ");
    for (const m of text.matchAll(/(\S*)וידג'ט/g)) {
      const before = m[1];
      expect(before === "" || /^[הלבמכש]ו$/.test(before), m[0]).toBe(true);
    }
  });
});
