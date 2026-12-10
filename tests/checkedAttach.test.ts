import { describe, expect, it } from "vitest";
import { checkFilePath, planAttach } from "@/lib/checked";

const uid = "u1";
const good = "u1/20474/2027a/abc-checked-01.pdf";
const now = "2026-12-10T12:00:00.000Z";

describe("checkFilePath", () => {
  it("accepts a PDF in my folder of the course and semester", () => {
    expect(checkFilePath(uid, "20474", good)).toBeNull();
  });
  it("refuses climbing out of the folder", () => {
    expect(checkFilePath(uid, "20474", "u1/20474/2027a/../../u2/x.pdf")).toBe("נתיב לא תקין");
  });
  it("refuses someone else's folder or another course", () => {
    expect(checkFilePath(uid, "20474", "u2/20474/2027a/x.pdf")).toBe("נתיב לא תקין");
    expect(checkFilePath(uid, "20474", "u1/20109/2027a/x.pdf")).toBe("נתיב לא תקין");
  });
  it("refuses files that aren't PDFs", () => {
    expect(checkFilePath(uid, "20474", "u1/20474/2027a/x.png")).toBe("מעלים את המטלה הבדוקה כקובץ PDF");
  });
});

describe("planAttach", () => {
  const file = { path: good, name: "מטלה 01 בדוקה.pdf" };
  it("no row yet (file before the mail): a pending row with no grade", () => {
    const p = planAttach(null, file, "https://x/file", "https://x/sheet", now);
    expect(p.row).toMatchObject({ status: "pending", file_path: good, file_name: "מטלה 01 בדוקה.pdf", file_url: "https://x/file", sheet_url: "https://x/sheet", file_at: now, error: null });
    expect(p.row).not.toHaveProperty("grade");
    expect(p.remove).toBeNull();
  });
  it("a done row gets read again, and its old file is removed", () => {
    const p = planAttach({ status: "done", file_path: "u1/20474/2027a/old.pdf" }, file, "https://x/file", null, now);
    expect(p.row.status).toBe("pending");
    expect(p.remove).toBe("u1/20474/2027a/old.pdf");
  });
  it("the same file again removes nothing", () => {
    expect(planAttach({ status: "pending", file_path: good }, file, "https://x/file", null, now).remove).toBeNull();
  });
  it("a waiting row keeps its grade (the row isn't rewritten with one)", () => {
    const p = planAttach({ status: "waiting_file", file_path: null }, file, "https://x/file", null, now);
    expect(p.row.status).toBe("pending");
    expect(p.row).not.toHaveProperty("grade");
  });
  it("names an unnamed file", () => {
    expect(planAttach(null, { path: good, name: "  " }, "https://x/file", null, now).row.file_name).toBe("מטלה בדוקה.pdf");
  });
});
