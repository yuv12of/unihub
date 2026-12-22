// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { IconTip } from "@/components/IconTip";
import { TooltipProvider } from "@/components/ui/tooltip";

afterEach(cleanup);

const show = () =>
  render(
    <TooltipProvider delayDuration={0}>
      <IconTip label="מחיקה">
        <button type="button">✕</button>
      </IconTip>
    </TooltipProvider>,
  );

describe("IconTip", () => {
  it("keeps an accessible name", () => {
    show();
    expect(screen.getByRole("button", { name: "מחיקה" })).toBeTruthy();
  });

  it("shows the label on focus", async () => {
    show();
    await act(async () => fireEvent.focus(screen.getByRole("button", { name: "מחיקה" })));
    expect((await screen.findByRole("tooltip")).textContent).toContain("מחיקה");
  });
});
