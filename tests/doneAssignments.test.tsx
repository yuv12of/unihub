// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/act", () => Object.fromEntries(["deleteAssignmentFile", "saveProgress", "saveReview", "setAssignmentFileN", "setQuestionCount", "setQuestionState", "toggleCheck", "addAssignmentFile", "assignmentUploadUrl", "setAssignmentLink", "setAssignmentsUrl"].map((n) => [n, vi.fn()])));
import { AssignmentBoard, type CardData } from "@/components/assignments/AssignmentBoard";

const card = (p: Partial<CardData>): CardData => ({
  n: "04", label: "ממ״ן 04", type: "file", due: "2026-12-31", dueLabel: "31.12", daysLeft: 9, weight: 3, extended: false, past: false,
  progress: { status: "submitted", grade: null }, reading: null, forum: [], review: null, sheetHref: "/courses/20407/assignment/04", link: null,
  answer: null, extras: [], files: [], questions: [], checks: [], state: null, pace: [], window: null, ...p,
});
afterEach(cleanup);

it("a submitted, waived or past assignment still opens", () => {
  render(
    <AssignmentBoard code="20407" color="red" editable options={[]} cards={[
      card({}),
      card({ n: "03", label: "ממ״ן 03", progress: { status: "skipped", grade: null }, sheetHref: "/courses/20407/assignment/03" }),
      card({ n: "02", label: "ממ״ן 02", past: true, progress: { status: "todo", grade: null }, sheetHref: "/courses/20407/assignment/02" }),
      card({ n: "01", label: "ממ״ח 01", type: "online", sheetHref: null, link: "https://opal.example/1" }),
    ]} />,
  );
  fireEvent.click(screen.getByText(/הוגשו, ויתורים/));
  for (const n of ["04", "03", "02"]) expect(screen.getByRole("link", { name: `פתיחת דף המטלה: ממ״ן ${n}` }).getAttribute("href")).toBe(`/courses/20407/assignment/${n}`);
  expect(screen.getByRole("link", { name: "פתיחה באופל: ממ״ח 01" }).getAttribute("href")).toBe("https://opal.example/1");
});
