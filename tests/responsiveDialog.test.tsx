// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DirectionProvider } from "@/components/ui/direction";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

function width(desktop: boolean) {
  window.matchMedia = ((q: string) => ({
    matches: desktop,
    media: q,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function open(props: { full?: boolean; onOpenChange?: (o: boolean) => void } = {}) {
  return render(
    <DirectionProvider dir="rtl">
      <div dir="rtl">
        <ResponsiveDialog open onOpenChange={props.onOpenChange ?? (() => {})} title="עריכת מפגש" full={props.full}>
          <button type="button">שמירה</button>
        </ResponsiveDialog>
      </div>
    </DirectionProvider>,
  );
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("ResponsiveDialog", () => {
  it.each([true, false])("renders a modal dialog named by its title (desktop=%s)", (desktop) => {
    width(desktop);
    open();
    const d = screen.getByRole("dialog", { name: "עריכת מפגש" });
    // BookReader's shortcuts skip while [role=dialog][aria-modal] exists.
    expect(d.getAttribute("aria-modal")).toBe("true");
  });

  it("Escape asks to close", () => {
    width(true);
    const onOpenChange = vi.fn();
    open({ onOpenChange });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("phone width renders the drawer", () => {
    width(false);
    open();
    expect(screen.getByRole("dialog").hasAttribute("data-vaul-drawer")).toBe(true);
  });

  it("desktop width renders a centred dialog", () => {
    width(true);
    open();
    expect(screen.getByRole("dialog").hasAttribute("data-vaul-drawer")).toBe(false);
  });

  it("full renders a dialog even on phone", () => {
    width(false);
    open({ full: true });
    expect(screen.getByRole("dialog").hasAttribute("data-vaul-drawer")).toBe(false);
  });

  it("inherits rtl from the page", () => {
    // the app sets <html lang="he" dir="rtl"> (src/app/layout.tsx); the portal sits under it
    document.documentElement.setAttribute("dir", "rtl");
    width(true);
    open();
    expect(screen.getByRole("dialog").closest("[dir]")?.getAttribute("dir")).toBe("rtl");
  });
});
