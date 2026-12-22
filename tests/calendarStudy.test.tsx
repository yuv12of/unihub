// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ status: vi.fn(async () => {}), cut: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("d=2026-12-21") }));
vi.mock("@/app/act", async () => ({ ...Object.fromEntries(["addEvent", "deleteEvent", "cancelVacation", "setDayOff", "setRoutineOccurrence", "setVacation", "setRoutineTiming", "setSessionMove", "updateEvent", "editMeeting", "restoreMeeting"].map((n) => [n, vi.fn()])), setSessionStatus: calls.status, setSessionCut: calls.cut }));
import { SemesterCalendar, type CalItem } from "@/components/SemesterCalendar";

const item = (start: string, end: string, ref: string, status?: "done" | "skipped"): CalItem => ({
  date: "2026-12-21", kind: "study", color: "red", label: `לימוד ${ref}`, start, end, minutes: 90, status,
  sessionKey: `2026-12-21|routine|20109|${ref}`,
  cut: status === "done" ? undefined : { date: "2026-12-21", start, minutes: 90 },
});
const show = (items: CalItem[]) => render(<SemesterCalendar items={items} today="2026-12-22" legend={[]} editable repeatUntil="2027-01-31" />);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("yesterday's study in the calendar", () => {
  it("marks one session, or the whole day in one tap", async () => {
    show([item("09:00", "10:30", "routine"), item("10:45", "12:15", "routine2"), item("14:00", "15:30", "routine3", "done")]);
    fireEvent.click(screen.getAllByRole("button", { name: "בוצע" })[0]);
    await waitFor(() => expect(calls.status).toHaveBeenCalledWith("2026-12-21|routine|20109|routine", "done", 90));
    calls.status.mockClear();
    await waitFor(() => expect((screen.getByRole("button", { name: "למדתי הכול ביום הזה" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "למדתי הכול ביום הזה" }));
    await waitFor(() => expect(calls.status).toHaveBeenCalledTimes(2));
  });

  it("deletes a session and can undo; a done one has no delete", async () => {
    show([item("09:00", "10:30", "routine"), item("14:00", "15:30", "routine3", "done")]);
    const del = screen.getAllByRole("button", { name: "מחיקה" });
    expect(del).toHaveLength(1);
    fireEvent.click(del[0]);
    const cut = { date: "2026-12-21", start: "09:00", minutes: 90 };
    await waitFor(() => expect(calls.cut).toHaveBeenCalledWith(cut, true));
    fireEvent.click(await screen.findByRole("button", { name: "ביטול" }));
    await waitFor(() => expect(calls.cut).toHaveBeenLastCalledWith(cut, false));
  });

  it("marks a session with the time really studied", async () => {
    show([item("09:00", "10:30", "routine")]);
    fireEvent.click(screen.getByRole("button", { name: "זמן אחר" }));
    const input = await screen.findByRole("spinbutton");
    fireEvent.change(input, { target: { value: "50" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(calls.status).toHaveBeenCalledWith("2026-12-21|routine|20109|routine", "done", 50));
  });
});
