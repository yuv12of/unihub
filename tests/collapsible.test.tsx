// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Disclosure } from "@/components/Disclosure";

afterEach(cleanup);

describe("Disclosure", () => {
  it("closed content stays in the page, hidden", () => {
    const { container } = render(<Disclosure summary="עוד פרטים">פרטי המטלה</Disclosure>);
    expect(container.textContent).toContain("פרטי המטלה");
    expect(screen.getByText("פרטי המטלה").closest("[hidden]")).not.toBeNull();
    expect(screen.getByRole("button", { name: /עוד פרטים/ }).getAttribute("aria-expanded")).toBe("false");
  });

  it("opens on click", async () => {
    render(<Disclosure summary="עוד פרטים">פרטי המטלה</Disclosure>);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /עוד פרטים/ })));
    expect(screen.getByRole("button", { name: /עוד פרטים/ }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("פרטי המטלה").closest("[hidden]")).toBeNull();
  });

  it("defaultOpen starts open", () => {
    render(
      <Disclosure summary="עוד פרטים" defaultOpen>
        פרטי המטלה
      </Disclosure>,
    );
    expect(screen.getByText("פרטי המטלה").closest("[hidden]")).toBeNull();
  });

  it("marks itself as a disclosure (so the global chevron rule doesn't touch Fold)", () => {
    const { container } = render(<Disclosure summary="עוד">x</Disclosure>);
    expect(container.querySelector("[data-slot=collapsible]")!.hasAttribute("data-disclosure")).toBe(true);
  });

  it("can show a chevron cue on a plain-text summary", () => {
    render(
      <Disclosure summary="כעץ" chevron>
        x
      </Disclosure>,
    );
    expect(screen.getByRole("button", { name: /כעץ/ }).querySelector(".chev-rot")).not.toBeNull();
  });
});
