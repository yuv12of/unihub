// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ChapterJump } from "@/components/ChapterJump";
import { DirectionProvider } from "@/components/ui/direction";

// 111 chapters, like 20407's book; chapter index 42 is "ערימות".
const chapters = Array.from({ length: 111 }, (_, idx) => ({ idx, title: idx === 42 ? "ערימות" : `פרק בדיקה ${idx}`, done: idx < 3 }));

beforeAll(() => {
  // cmdk scrolls the active item into view; happy-dom has no layout
  Element.prototype.scrollIntoView = () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
beforeEach(() => document.documentElement.setAttribute("dir", "rtl"));
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

async function open(onPick = vi.fn()) {
  render(
    <DirectionProvider dir="rtl">
      <ChapterJump chapters={chapters} current={5} onPick={onPick} />
    </DirectionProvider>,
  );
  const trigger = screen.getByRole("button", { name: /פרק בדיקה 5/ });
  trigger.focus();
  await act(async () => fireEvent.click(trigger));
  const input = await screen.findByPlaceholderText("חיפוש פרק או מספר");
  return { trigger, input, onPick };
}

describe("ChapterJump", () => {
  it("finds a chapter by Hebrew title", async () => {
    const { input } = await open();
    await act(async () => fireEvent.change(input, { target: { value: "ערימ" } }));
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0].textContent).toContain("43. ערימות");
  });

  it("finds a chapter by number", async () => {
    const { input } = await open();
    await act(async () => fireEvent.change(input, { target: { value: "43" } }));
    expect(screen.getAllByRole("option")[0].textContent).toContain("43. ערימות");
  });

  it("Enter picks it, closes and returns focus", async () => {
    const { input, trigger, onPick } = await open();
    await act(async () => fireEvent.change(input, { target: { value: "ערימ" } }));
    await act(async () => fireEvent.keyDown(input, { key: "Enter" }));
    expect(onPick).toHaveBeenCalledWith(42);
    await waitFor(() => expect(screen.queryByPlaceholderText("חיפוש פרק או מספר")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("Escape closes without picking", async () => {
    const { input, trigger, onPick } = await open();
    await act(async () => fireEvent.keyDown(input, { key: "Escape" }));
    expect(onPick).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByPlaceholderText("חיפוש פרק או מספר")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("opens on the current chapter", async () => {
    render(
      <DirectionProvider dir="rtl">
        <ChapterJump chapters={chapters} current={80} onPick={vi.fn()} />
      </DirectionProvider>,
    );
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /פרק בדיקה 80/ })));
    await screen.findByPlaceholderText("חיפוש פרק או מספר");
    const selected = screen.getAllByRole("option").find((o) => o.getAttribute("aria-selected") === "true");
    expect(selected?.textContent).toContain("81. פרק בדיקה 80");
  });
});
