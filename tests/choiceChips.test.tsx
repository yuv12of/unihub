// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { DirectionProvider } from "@/components/ui/direction";

beforeEach(() => document.documentElement.setAttribute("dir", "rtl"));
afterEach(cleanup);

const THEMES = [
  { value: "system", label: "אוטומטי" },
  { value: "light", label: "בהיר" },
  { value: "dark", label: "כהה" },
] as const;

function themes(value: "system" | "light" | "dark" | null, onChange = vi.fn()) {
  render(
    <DirectionProvider dir="rtl">
      <ChoiceChips aria-label="בהיר / כהה" value={value} onChange={onChange} options={[...THEMES]} />
    </DirectionProvider>,
  );
  return onChange;
}

describe("ChoiceChips", () => {
  it("marks the picked option", () => {
    themes("dark");
    expect(screen.getByRole("radio", { name: "כהה" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "בהיר" }).getAttribute("aria-checked")).toBe("false");
  });

  it("tapping the picked option keeps it", async () => {
    const onChange = themes("dark");
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: "כהה" })));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: "כהה" }).getAttribute("aria-checked")).toBe("true");
  });

  it("picking another reports it", async () => {
    const onChange = themes("dark");
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: "בהיר" })));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("light");
  });

  it("posts the value when named, nothing when unpicked", () => {
    const moods = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }));
    const { rerender } = render(
      <form>
        <ChoiceChips aria-label="מצב רוח" name="mood" value="3" onChange={() => {}} options={moods} />
      </form>,
    );
    expect(new FormData(document.querySelector("form")!).get("mood")).toBe("3");
    rerender(
      <form>
        <ChoiceChips aria-label="מצב רוח" name="mood" value={null} onChange={() => {}} options={moods} />
      </form>,
    );
    expect(new FormData(document.querySelector("form")!).has("mood")).toBe(false);
  });

  it("ArrowLeft moves to the next option in Hebrew", async () => {
    themes("system");
    const first = screen.getByRole("radio", { name: "אוטומטי" });
    first.focus();
    await act(async () => fireEvent.keyDown(first, { key: "ArrowLeft" }));
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "בהיר" }));
  });
});
