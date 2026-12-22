// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Fold } from "@/components/Fold";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const show = () =>
  render(
    <Fold id="x" title="מטלות" summary="3 פתוחות">
      <p>inside</p>
    </Fold>,
  );

describe("Fold", () => {
  it("remembers being closed", async () => {
    localStorage.setItem("fold:x", "0");
    show();
    const trigger = screen.getByRole("button", { name: /מטלות/ });
    await act(async () => {});
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("data-state")).toBe("closed");
    expect(screen.queryByText("inside")).toBeNull();
  });

  it("toggling saves", async () => {
    localStorage.setItem("fold:x", "0");
    show();
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /מטלות/ })));
    expect(localStorage.getItem("fold:x")).toBe("1");
    expect(screen.getByText("inside")).toBeTruthy();
  });

  it("summary shows only when closed", async () => {
    show();
    expect(screen.queryByText("3 פתוחות")).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /מטלות/ })));
    expect(screen.getByText("3 פתוחות")).toBeTruthy();
  });
});
