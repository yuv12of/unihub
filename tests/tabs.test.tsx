// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Tabs } from "@/components/Fold";
import { DirectionProvider } from "@/components/ui/direction";

const TABS = [
  { key: "a", label: "A", panel: <p>panel a</p> },
  { key: "b", label: "B", badge: 3, panel: <p>panel b</p> },
  { key: "c", label: "C", panel: <p id="deep">panel c</p> },
];

beforeEach(() => {
  document.documentElement.setAttribute("dir", "rtl");
  localStorage.clear();
  history.replaceState(null, "", "/");
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

const show = (anchors?: Record<string, string>) =>
  render(
    <DirectionProvider dir="rtl">
      <Tabs id="t" tabs={TABS} anchors={anchors} />
    </DirectionProvider>,
  );

describe("Tabs", () => {
  it("opens the first tab and mounts only it", () => {
    show();
    expect(screen.getByText("panel a")).toBeTruthy();
    expect(screen.queryByText("panel b")).toBeNull();
    expect(screen.getByRole("tab", { name: "A" }).getAttribute("data-state")).toBe("active");
  });

  it("clicking a tab switches, remembers it and writes the hash", async () => {
    show();
    // Radix tabs activate on mousedown
    await act(async () => fireEvent.mouseDown(screen.getByRole("tab", { name: /B/ }), { button: 0 }));
    expect(screen.getByText("panel b")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /B/ }).getAttribute("data-state")).toBe("active");
    expect(localStorage.getItem("tab:t")).toBe("b");
    expect(location.hash).toBe("#b");
  });

  it("opens the remembered tab with no hash", async () => {
    localStorage.setItem("tab:t", "c");
    show();
    expect(await screen.findByText("panel c")).toBeTruthy();
  });

  it("an old anchor opens its tab", async () => {
    history.replaceState(null, "", "/#deep");
    show({ deep: "c" });
    expect(await screen.findByText("panel c")).toBeTruthy();
  });

  it("badge shows the count", () => {
    show();
    expect(screen.getByRole("tab", { name: /B/ }).textContent).toContain("3");
  });

  it("ArrowLeft moves to the next tab in Hebrew", async () => {
    show();
    const a = screen.getByRole("tab", { name: "A" });
    a.focus();
    await act(async () => fireEvent.keyDown(a, { key: "ArrowLeft" }));
    // Radix moves roving focus on the next tick
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("tab", { name: /B/ })));
  });
});
