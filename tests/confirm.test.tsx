// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ConfirmHost, dismissConfirm, useConfirm } from "@/components/ui/confirm";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

function Harness({ onResult }: { onResult: (ok: boolean) => void }) {
  const confirm = useConfirm();
  return (
    <>
      <button type="button" onClick={async () => onResult(await confirm({ title: "למחוק את הבחינה?", destructive: true }))}>
        מחיקת בחינה
      </button>
      <ConfirmHost />
    </>
  );
}

async function ask() {
  let result: boolean | undefined;
  render(<Harness onResult={(r) => (result = r)} />);
  const opener = screen.getByRole("button", { name: "מחיקת בחינה" });
  opener.focus();
  fireEvent.click(opener);
  const box = await screen.findByRole("alertdialog", { name: "למחוק את הבחינה?" });
  return { box, opener, result: () => result };
}

describe("useConfirm", () => {
  it("resolves true on the confirm button", async () => {
    const { result } = await ask();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "מחיקה" })));
    expect(result()).toBe(true);
  });

  it("resolves false on cancel", async () => {
    const { result } = await ask();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "ביטול" })));
    expect(result()).toBe(false);
  });

  it("resolves false on Escape", async () => {
    const { box, result } = await ask();
    await act(async () => fireEvent.keyDown(box, { key: "Escape" }));
    expect(result()).toBe(false);
  });

  it("returns focus to the button that asked", async () => {
    const { opener } = await ask();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "ביטול" })));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("dismissConfirm answers an open question with no (e.g. the exam clock ran out)", async () => {
    const { result } = await ask();
    await act(async () => dismissConfirm());
    expect(result()).toBe(false);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });
});
