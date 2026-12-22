// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const logHobby = vi.fn(async () => {});
vi.mock("@/app/act", () => {
  const noop = async () => {};
  return {
    logHobby: (...a: unknown[]) => logHobby(...(a as [])),
    addHobbyItem: noop,
    createHobby: noop,
    deleteHobby: noop,
    deleteHobbyItem: noop,
    deleteHobbyLog: noop,
    updateHobby: noop,
    updateHobbyItem: noop,
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));

import { QuickLog } from "@/components/HobbyParts";

afterEach(cleanup);

describe("hobby detailed log", () => {
  it("starts with no mood after a saved log", async () => {
    render(<QuickLog hobbyId="h1" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "פירוט" })));
    await act(async () => fireEvent.click(screen.getByRole("radio", { name: "מצב רוח 4 מתוך 5" })));
    expect(screen.getByRole("radio", { name: "מצב רוח 4 מתוך 5" }).getAttribute("aria-checked")).toBe("true");
    await act(async () => fireEvent.submit(document.querySelector("form")!));
    await waitFor(() => expect(logHobby).toHaveBeenCalledWith(expect.objectContaining({ mood: 4 })));
    await waitFor(() => expect(document.querySelector("form")).toBeNull());
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "פירוט" })));
    expect(screen.getByRole("radio", { name: "מצב רוח 4 מתוך 5" }).getAttribute("aria-checked")).toBe("false");
  });
});
