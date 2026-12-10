import { describe, expect, it } from "vitest";
import {
  OU_ASSIGNMENT_HOST,
  checkedPath,
  mistakeLog,
  needsNudge,
  nextStatus,
  parseHandoff,
  pushFor,
  stuckTopic,
} from "@/lib/checked";
import type { HintLogLine } from "@/lib/studyTools";

describe("nextStatus", () => {
  it("opens a waiting row on the grading mail", () => {
    expect(nextStatus(null, "mail")).toBe("waiting_file");
  });
  it("leaves a row alone when the mail comes again", () => {
    expect(nextStatus("done", "mail")).toBe("done");
    expect(nextStatus("pending", "mail")).toBe("pending");
  });
  it("a file always queues a reading", () => {
    expect(nextStatus("done", "file")).toBe("pending");
    expect(nextStatus(null, "file")).toBe("pending");
    expect(nextStatus("failed", "file")).toBe("pending");
  });
  it("done and failed only end a pending reading", () => {
    expect(nextStatus("waiting_file", "done")).toBe("waiting_file");
    expect(nextStatus("pending", "done")).toBe("done");
    expect(nextStatus("pending", "failed")).toBe("failed");
  });
});

describe("checkedPath", () => {
  it("puts the file in my course folder of the semester", () => {
    expect(checkedPath("u", "20474", "01", 0)).toMatch(/^u\/20474\/2027a\/0-checked-01\.pdf$/);
  });
});

describe("stuckTopic", () => {
  it("names the assignment and part, and cuts the takeaway to 120", () => {
    const t = stuckTopic("ממ״ן 01", "2א", "x".repeat(200));
    expect(t.startsWith("ממ״ן 01 ש׳2א: ")).toBe(true);
    expect(t.length).toBe("ממ״ן 01 ש׳2א: ".length + 120);
  });
  it("leaves the part out when the note is about the whole assignment", () => {
    expect(stuckTopic("ממ״ן 01", null, "לנמק כל מעבר")).toBe("ממ״ן 01: לנמק כל מעבר");
  });
});

describe("pushFor", () => {
  it("says the assignment was checked, with the grade, and opens the notes tab", () => {
    expect(pushFor({ label: "ממ״ן 01", short: "אינפי", grade: 100, code: "20474", n: "01" })).toEqual({
      key: "checked|20474|01",
      title: "ממ״ן 01 באינפי נבדק (100)",
      body: "לחצו כדי להביא את הערות הבודק",
      url: "/courses/20474/assignment/01?tool=checked",
    });
  });
  it("leaves the grade out when the letter had none", () => {
    expect(pushFor({ label: "ממ״ן 02", short: "אינפי", grade: null, code: "20474", n: "02" }).title).toBe("ממ״ן 02 באינפי נבדק");
  });
});

describe("needsNudge", () => {
  const at = "2026-12-09T10:00:00.000Z";
  it("waits two full days", () => {
    expect(needsNudge({ status: "waiting_file", created_at: at }, "2026-12-11T09:00:00.000Z")).toBe(false);
    expect(needsNudge({ status: "waiting_file", created_at: at }, "2026-12-11T10:00:00.000Z")).toBe(true);
  });
  it("never nudges once the file is in", () => {
    expect(needsNudge({ status: "pending", created_at: at }, "2026-12-20T10:00:00.000Z")).toBe(false);
  });
});

describe("parseHandoff", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 checked").buffer;
  const origin = `https://${OU_ASSIGNMENT_HOST}`;
  const ok = { type: "unihub-checked", name: "checked.pdf", code: "20474", n: "01", bytes: pdf };
  it("takes a PDF from the OU assignment system", () => {
    const h = parseHandoff(origin, ok);
    expect(h).not.toBeNull();
    expect(h!.code).toBe("20474");
    expect(h!.n).toBe("01");
    expect(h!.name).toBe("checked.pdf");
  });
  it("ignores other sites", () => {
    expect(parseHandoff("https://evil.example", ok)).toBeNull();
  });
  it("ignores files that aren't PDFs", () => {
    expect(parseHandoff(origin, { ...ok, bytes: new TextEncoder().encode("<html>").buffer })).toBeNull();
  });
  it("ignores bad course codes and numbers", () => {
    expect(parseHandoff(origin, { ...ok, code: "2047" })).toBeNull();
    expect(parseHandoff(origin, { ...ok, n: "x1" })).toBeNull();
  });
  it("ignores other messages", () => {
    expect(parseHandoff(origin, { ...ok, type: "other" })).toBeNull();
    expect(parseHandoff(origin, "hello")).toBeNull();
  });
});

describe("mistakeLog", () => {
  const hint = (n: string, part: string): HintLogLine => ({ n, part, topic: `נושא ${part}`, opened: 2, levels: 3, at: "2026-12-01T00:00:00Z" });
  const note = (n: string, part: string | null, kind: "mistake" | "missing" | "presentation" | "praise", takeaway: string | null = "לבדוק תנאים") => ({
    n,
    part,
    kind,
    takeaway,
    tutor_note: "חסר נימוק",
    created_at: "2026-12-10T05:30:00Z",
  });
  it("puts the tutor's mistakes before my hints", () => {
    const log = mistakeLog([hint("02", "1")], [note("01", "3", "mistake")]);
    expect(log.map((l) => l.source)).toEqual(["tutor", "hint"]);
    expect(log[0].topic).toBe("לבדוק תנאים");
  });
  it("hint lines keep how many hints I opened; tutor lines have none", () => {
    const log = mistakeLog([hint("02", "1")], [note("01", "3", "mistake")]);
    expect(log[0].hints).toBeNull();
    expect(log[1].hints).toEqual({ opened: 2, levels: 3 });
  });
  it("keeps only mistakes and missing parts", () => {
    const log = mistakeLog([], [note("01", "1", "praise"), note("01", "2", "presentation"), note("01", "3", "missing")]);
    expect(log.map((l) => l.part)).toEqual(["3"]);
  });
  it("falls back to the tutor's words, cut to 120", () => {
    const n = { ...note("01", "1", "mistake", null), tutor_note: "y".repeat(200) };
    expect(mistakeLog([], [n])[0].topic.length).toBe(120);
  });
  it("one line for a part that had both a hint and a tutor note", () => {
    const log = mistakeLog([hint("01", "2א")], [note("01", "2א", "mistake")]);
    expect(log).toHaveLength(1);
    expect(log[0].source).toBe("tutor");
  });
});
