// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SaveButton } from "@/components/FormBits";

afterEach(cleanup);

describe("SaveButton", () => {
  it("shows a spinner and שומר… while saving, then the saved note", async () => {
    let finish!: () => void;
    const action = () => new Promise<void>((r) => (finish = r));
    render(
      <form action={action}>
        <SaveButton />
      </form>,
    );
    const button = screen.getByRole("button", { name: /שמירה/ });
    await act(async () => fireEvent.submit(button.closest("form")!));
    await waitFor(() => expect(screen.getByRole("button", { name: /שומר…/ })).toHaveProperty("disabled", true));
    expect(within(screen.getByRole("button", { name: /שומר…/ })).getByRole("status", { name: "טוען" })).toBeTruthy();
    await act(async () => finish());
    await waitFor(() => expect(screen.getByRole("button", { name: /שמירה/ })).toBeTruthy());
    await waitFor(() => expect(screen.getByText("נשמר")).toBeTruthy());
  });
});
