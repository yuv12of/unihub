// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProofReviewState } from "@/app/studyToolActions";

const api = vi.hoisted(() => ({ get: vi.fn(), ask: vi.fn() }));
vi.mock("@/app/act", () => ({ getProofReview: api.get, assignmentUploadUrl: vi.fn(), requestProofReview: api.ask, setReviewCommentResolved: vi.fn() }));
import { ProofReviewPanel } from "@/components/SolutionCheck";

const comment = (o: object) => ({ id: "c", part: "1", page: 2, line: "x = 1", tag: "gap", comment: "למה?", resolved: false, lost: 40, sure: true, ...o });
const state = (o: Partial<ProofReviewState>, review: object = {}): ProofReviewState => ({
  available: true, note: null, ai: null, score: null, submitted: null,
  review: { id: "r", file: "sol.pdf", status: "pending", requestedAt: "2026-12-22T10:00:00Z", doneAt: null, summary: null, error: null, stale: false, comments: [], ...review } as ProofReviewState["review"], ...o,
});
const post = vi.fn(async () => new Response("{}"));
beforeEach(() => {
  vi.useFakeTimers();
  api.get.mockReset();
  post.mockClear();
  vi.stubGlobal("fetch", post);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const show = async () => {
  render(<ProofReviewPanel code="20109" n="05" label="ממ״ן 05" />);
  await act(async () => {});
};

describe("the check tab", () => {
  it("starts the check once, looks for the result, and shows it", async () => {
    const now = { when: "now" as const, requestId: "q1", resume: false };
    api.get.mockResolvedValue(state({ ai: now }));
    await show();
    expect(post).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(8000));
    expect(post).toHaveBeenCalledTimes(1);
    // interrupted half way: it is started again
    api.get.mockResolvedValue(state({ ai: { ...now, resume: true } }));
    await act(async () => vi.advanceTimersByTimeAsync(8000));
    expect(post).toHaveBeenCalledTimes(2);
    api.get.mockResolvedValue(
      state(
        {
          score: {
            estimate: { low: 74, high: 88, rough: false }, before: { low: 60, high: 75, rough: false }, grade: 90, rounds: { fixed: ["3"], open: ["1"], fresh: [] },
            parts: [{ part: "1", state: "problem", low: 25, high: 40, printed: null, weight: 20 }, { part: "2א", state: "look", low: 0, high: 50, printed: null, weight: 30 }, { part: "3", state: "right", low: 0, high: 0, printed: null, weight: 50 }],
          },
        },
        { status: "done", comments: [comment({ id: "a", lost: 10, comment: "קטנה" }), comment({ id: "b", part: "2א", lost: 50, sure: false, comment: "ספק" }), comment({ id: "d", comment: "גדולה" })] },
      ),
    );
    await act(async () => vi.advanceTimersByTimeAsync(8000));
    expect(screen.getByText("74–88")).toBeTruthy();
    expect(screen.getByText("90")).toBeTruthy();
    expect(screen.getByText(/תוקנו: שאלה 3 · עדיין פתוחים: שאלה 1/)).toBeTruthy();
    // the most points first; what only one look found comes last
    const at = (t: string) => document.body.textContent!.indexOf(t);
    expect(at("גדולה")).toBeLessThan(at("קטנה"));
    expect(at("קטנה")).toBeLessThan(at("ספק"));
    expect(screen.getByText("כ־8 נק׳")).toBeTruthy();
    expect(screen.getByText("עד 15 נק׳")).toBeTruthy();
  });
  it("checks the file I submitted in one tap, and only a kind it can read", async () => {
    const none = { ...state({ submitted: { name: "ממן 4.docx", ok: true } }), review: null };
    api.get.mockResolvedValue(none);
    api.ask.mockResolvedValue(state({ ai: { when: "morning", requestId: "q1", resume: false } }));
    await show();
    expect(api.ask).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "לבדוק את מה שהגשתי" })));
    expect(api.ask).toHaveBeenCalledWith("20109", "05", null);
    expect(screen.getByText(/תחכה כאן עד הבוקר/)).toBeTruthy();
    cleanup();
    api.get.mockResolvedValue({ ...none, submitted: { name: "Submission.zip", ok: false } });
    await show();
    expect(screen.queryByRole("button", { name: "לבדוק את מה שהגשתי" })).toBeNull();
    expect(screen.getByText("Submission.zip")).toBeTruthy();
  });
  it("a check that has to wait says until when, and calls nothing", async () => {
    api.get.mockResolvedValue(state({ ai: { when: "morning", requestId: "q1", resume: false } }));
    await show();
    expect(screen.getByText(/תחכה כאן עד הבוקר/)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });
  it("an older review without a score still shows by part", async () => {
    api.get.mockResolvedValue(state({}, { status: "done", summary: "סיכום", comments: [comment({ lost: null })] }));
    await show();
    expect(screen.getByText("סיכום")).toBeTruthy();
    expect(screen.getByText("שאלה 1")).toBeTruthy();
    expect(screen.queryByText("הערכת ציון")).toBeNull();
  });
});
