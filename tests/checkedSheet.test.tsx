// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/app/act", () => ({ assignmentUploadUrl: vi.fn(), attachCheckedFile: vi.fn(), saveOpalSync: vi.fn() }));
import { OpalReceive } from "@/components/OpalReceive";
import { isTheSheet } from "@/lib/checked";
import { OPAL_ORIGIN } from "@/lib/opal";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("tells the question sheet from the checked file by its name", () => {
  expect(isTheSheet("20474 2027a assignment 01.pdf", ["20474 2027a assignment 01"])).toBe(true);
  expect(isTheSheet("matala_01-_2027a-20109.PDF", ["matala 01- 2027a-20109"])).toBe(true);
  expect(isTheSheet("2027a-20109-01-000000000-20-02.pdf", ["matala 01- 2027a-20109"])).toBe(false);
  expect(isTheSheet(null, [""])).toBe(false);
});

it("says that the bookmark is old when Opal's side stays silent, and not when it answers", async () => {
  vi.useFakeTimers();
  const opener = { postMessage: vi.fn() };
  Object.defineProperty(window, "opener", { value: opener, configurable: true });
  const show = () => render(<OpalReceive courses={[{ code: "20109", short: "לינארית", url: "x" }]} have={[]} mine={[]} owner />);
  show();
  await act(async () => vi.advanceTimersByTime(8001));
  expect(screen.getByRole("link", { name: "לסימנייה החדשה" }).getAttribute("href")).toBe("/degree/sync");
  cleanup();
  show();
  await act(async () => {
    const e = new MessageEvent("message", { data: { type: "unihub-hello" }, origin: OPAL_ORIGIN });
    Object.defineProperty(e, "source", { value: opener });
    window.dispatchEvent(e);
  });
  await act(async () => vi.advanceTimersByTime(8001));
  expect(opener.postMessage).toHaveBeenCalled();
  expect(screen.queryByText("הסימנייה שלך ישנה.")).toBeNull();
});
