// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const setStatus = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/app/act", () => ({ setSessionStatus: setStatus }));
vi.mock("@/components/SessionToggle", () => ({ SessionToggle: ({ title }: { title: string }) => <button type="button">{`סימון ${title}`}</button> }));
import { YesterdayCard } from "@/components/YesterdayCard";

afterEach(cleanup);
const s = (n: number) => ({ key: `2026-12-21|routine|20109|r${n}`, title: `מפגש ${n}`, start: "09:00", end: "10:30", minutes: 90, color: "red", courseCode: "20109" });

it("marks all of yesterday in one tap", async () => {
  render(<YesterdayCard date="2026-12-21" sessions={[s(1), s(2), s(3)]} />);
  expect(screen.getByRole("heading").textContent).toBe("אתמול נשארו 3 מפגשים לא מסומנים");
  fireEvent.click(screen.getByRole("button", { name: "למדתי הכול" }));
  await waitFor(() => expect(setStatus.mock.calls).toEqual([1, 2, 3].map((n) => [s(n).key, "done", 90])));
});

it("shows nothing when everything is marked", () => {
  const { container } = render(<YesterdayCard date="2026-12-21" sessions={[]} />);
  expect(container.innerHTML).toBe("");
});
