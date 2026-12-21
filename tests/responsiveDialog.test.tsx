// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act, useState } from "react";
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

  // App usage: the editor is mounted while open ({open && <Editor onClose=…/>}), unmounted on close.
  function Opener() {
    const [on, setOn] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOn(true)}>
          עריכה
        </button>
        {on && (
          <ResponsiveDialog open onOpenChange={(o) => !o && setOn(false)} title="עריכת מפגש">
            <input aria-label="תאריך" />
          </ResponsiveDialog>
        )}
      </>
    );
  }

  it.each([true, false])("returns focus to the opener after Escape (desktop=%s)", async (desktop) => {
    width(desktop);
    render(<Opener />);
    const opener = screen.getByRole("button", { name: "עריכה" });
    opener.focus();
    await act(async () => fireEvent.click(opener));
    const d = await screen.findByRole("dialog");
    await act(async () => fireEvent.keyDown(d, { key: "Escape" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("keeps the same pop-up when the window crosses the breakpoint while open (typing survives)", async () => {
    // a phone rotated to landscape crosses 640px; the editor must not be rebuilt
    let desktop = false;
    const listeners = new Set<() => void>();
    window.matchMedia = ((q: string) => ({
      get matches() {
        return desktop;
      },
      media: q,
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    })) as unknown as typeof window.matchMedia;
    render(
      <ResponsiveDialog open onOpenChange={() => {}} title="אירוע חדש">
        <input aria-label="כותרת" defaultValue="" />
      </ResponsiveDialog>,
    );
    const field = screen.getByRole("textbox", { name: "כותרת" }) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "מפגש הנחיה" } });
    await act(async () => {
      desktop = true;
      listeners.forEach((l) => l());
    });
    expect(screen.getByRole("dialog").hasAttribute("data-vaul-drawer")).toBe(true);
    expect((screen.getByRole("textbox", { name: "כותרת" }) as HTMLInputElement).value).toBe("מפגש הנחיה");
  });

  it("full-screen views take focus themselves, not their first button (space must not click it)", async () => {
    width(true);
    render(
      <ResponsiveDialog full open onOpenChange={() => {}} title="זמן ריכוז">
        <button type="button">טיימר</button>
      </ResponsiveDialog>,
    );
    const d = await screen.findByRole("dialog");
    await waitFor(() => expect(document.activeElement).toBe(d));
  });
});
