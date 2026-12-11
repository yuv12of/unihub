// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OPAL_ORIGIN, checkedDownloadUrl, cleanOpalMessage, isOpalCourseList, parseOpalIndex, parseOpalView, planOpalSync } from "@/lib/opal";

const doc = (name: string) => new DOMParser().parseFromString(readFileSync(`${process.cwd()}/tests/fixtures/${name}`, "utf8"), "text/html");

describe("parseOpalIndex: a course's assignment list on Opal", () => {
  const rows = parseOpalIndex(doc("opal-index.html"));
  it("reads every assignment with its own page, in order", () => {
    expect(rows.map((r) => r.n)).toEqual(["01", "02", "03", "04", "06"]);
    expect(rows[0].url).toBe("https://opal.openu.ac.il/mod/ouilassign/view.php?id=7046866");
    expect(rows[1].url).toBe("https://opal.openu.ac.il/mod/quiz/view.php?id=7066088");
  });
  it("tells file assignments from online ones", () => {
    expect(rows.map((r) => r.kind)).toEqual(["file", "online", "file", "file", "file"]);
  });
  it("reads the status and the grade", () => {
    expect(rows.map((r) => r.status)).toEqual(["checked", "submitted", "checking", "wait", "notsubmitted"]);
    expect(rows.map((r) => r.grade)).toEqual([100, 90, null, null, null]);
  });
});

describe("parseOpalView: one ממ״ן's page", () => {
  const v = parseOpalView(doc("opal-view.html"));
  it("finds the submission", () => {
    expect(v.submission).toBe("123456");
  });
  it("reads the points per question", () => {
    expect(v.parts).toEqual([
      { name: "שאלה 1", points: 15 },
      { name: "שאלה 2", points: 10 },
      { name: "שאלה 3", points: 27.5 },
    ]);
  });
  it("finds the checked file (not my submission, not the question sheet)", () => {
    expect(v.checkedFiles).toEqual([{ filenum: "2", name: "2027a-20109-01-000000000-20-02" }]);
    expect(checkedDownloadUrl("123456", "2")).toBe("https://opal.openu.ac.il/mod/ouilassign/view/editpdf/download.php?submissionid=123456&filenum=2&forcedownload=1");
  });
  it("a page with no feedback has no checked file", () => {
    const d = doc("opal-view.html");
    d.querySelector(".ouilassign_view_section_feedback")!.remove();
    expect(parseOpalView(d).checkedFiles).toEqual([]);
  });
});

describe("isOpalCourseList", () => {
  it("accepts only a course's assignment list on Opal", () => {
    expect(isOpalCourseList("https://opal.openu.ac.il/mod/ouilassign/index.php?id=55315")).toBe(true);
    expect(isOpalCourseList("https://opal.openu.ac.il/mod/ouilassign/index.php?id=55315&x=1")).toBe(false);
    expect(isOpalCourseList("https://evil.example/mod/ouilassign/index.php?id=1")).toBe(false);
  });
});

describe("cleanOpalMessage: what the bookmark sends to Unihub", () => {
  const mine = [{ code: "20474", files: ["01", "03", "04", "06"] }];
  const pdf = new TextEncoder().encode("%PDF-1.7 x").buffer;
  const msg = {
    type: "unihub-opal",
    items: [
      { code: "20474", n: "01", kind: "file", url: "https://opal.openu.ac.il/mod/ouilassign/view.php?id=7046866", status: "checked", grade: 100, parts: [{ name: "שאלה 1", points: 25 }], hasChecked: false },
      { code: "20474", n: "02", kind: "online", url: "https://opal.openu.ac.il/mod/quiz/view.php?id=7066088", status: "checked", grade: 90, parts: [], hasChecked: false },
    ],
    files: [{ code: "20474", n: "01", name: "x", bytes: pdf }],
  };
  it("takes a message from Opal", () => {
    const c = cleanOpalMessage(OPAL_ORIGIN, msg, mine)!;
    expect(c.items).toHaveLength(2);
    expect(c.items[0]).toMatchObject({ code: "20474", n: "01", status: "checked", grade: 100 });
    expect(c.files).toEqual([{ code: "20474", n: "01", name: "x.pdf", bytes: pdf }]);
  });
  it("ignores other sites and other messages", () => {
    expect(cleanOpalMessage("https://evil.example", msg, mine)).toBeNull();
    expect(cleanOpalMessage(OPAL_ORIGIN, { ...msg, type: "x" }, mine)).toBeNull();
  });
  it("drops rows of courses that aren't mine, links off Opal, and bad values", () => {
    const c = cleanOpalMessage(
      OPAL_ORIGIN,
      {
        ...msg,
        items: [
          { ...msg.items[0], code: "99999" },
          { ...msg.items[0], url: "https://evil.example/x" },
          { ...msg.items[0], grade: 140 },
          { ...msg.items[0], status: "hacked" },
        ],
        files: [],
      },
      mine,
    )!;
    expect(c.items.map((i) => [i.code, i.url, i.grade, i.status])).toEqual([
      ["20474", null, 100, "checked"],
      ["20474", "https://opal.openu.ac.il/mod/ouilassign/view.php?id=7046866", null, "checked"],
      ["20474", "https://opal.openu.ac.il/mod/ouilassign/view.php?id=7046866", 100, "other"],
    ]);
  });
  it("takes files only for my file assignments, and only PDFs", () => {
    const c = cleanOpalMessage(
      OPAL_ORIGIN,
      { ...msg, files: [{ code: "20474", n: "02", name: "x", bytes: pdf }, { code: "20474", n: "03", name: "y", bytes: new TextEncoder().encode("<html>").buffer }] },
      mine,
    )!;
    expect(c.files).toEqual([]);
  });
});

describe("planOpalSync: what Unihub writes", () => {
  const items = [
    { code: "20474", n: "01", kind: "file" as const, url: "u1", status: "checked" as const, grade: 100, parts: [], hasChecked: false },
    { code: "20109", n: "01", kind: "file" as const, url: "u2", status: "checked" as const, grade: 90, parts: [], hasChecked: true },
    { code: "20474", n: "02", kind: "online" as const, url: "u3", status: "checked" as const, grade: 90, parts: [], hasChecked: false },
    { code: "20474", n: "03", kind: "file" as const, url: "u4", status: "checking" as const, grade: null, parts: [], hasChecked: false },
  ];
  const plan = planOpalSync(items, [{ course_code: "20474", n: "01", status: "waiting_file" }]);
  it("records every grade Opal shows", () => {
    expect(plan.grades).toEqual([
      { code: "20474", n: "01", grade: 100 },
      { code: "20109", n: "01", grade: 90 },
      { code: "20474", n: "02", grade: 90 },
    ]);
  });
  it("a checked ממ״ן with no marked-up file is done, with nothing to read", () => {
    expect(plan.checked).toContainEqual({ code: "20474", n: "01", grade: 100, status: "done" });
  });
  it("a checked ממ״ן with a marked-up file only gets its grade (the file opens the reading)", () => {
    expect(plan.checked).toContainEqual({ code: "20109", n: "01", grade: 90, status: null });
  });
  it("leaves online assignments and unchecked ones alone", () => {
    expect(plan.checked.map((c) => `${c.code}-${c.n}`)).toEqual(["20474-01", "20109-01"]);
  });
});
