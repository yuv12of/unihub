// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ jumps: [] as string[], onPage: {} as Record<string, (p: number) => void>, openBook: null as null | ((w?: object) => void), refresh: vi.fn(), chapter: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: api.refresh }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/app/act", () => ({
  getCourseBooks: async () => ({ books: [{ id: "b1", title: "כרך א", chapters: [{ idx: 1, title: "פרק ראשון", done: false }, { idx: 2, title: "פרק שני", done: false }] }], reading: { bookId: "b1", idx: 2 } }),
  getFocusBook: api.chapter,
  saveAssignmentPlace: async () => {},
}));
vi.mock("@/components/AssignmentTools", () => ({
  AssignmentTools: ({ onOpenBook }: { onOpenBook: (w?: object) => void }) => {
    api.openBook = onOpenBook;
    return <p>הכלים</p>;
  },
}));
vi.mock("@/components/BookReader", async (orig) => ({
  ...(await orig<object>()),
  Pages: ({ url, initialPage, onPage, jumpRef }: { url: string; initialPage: number; onPage: (p: number) => void; jumpRef: { current: (p: number) => void } }) => {
    api.onPage[url] = onPage;
    jumpRef.current = (p) => void api.jumps.push(`${url}@${p}`);
    return <div data-testid={url}>{`${url} from ${initialPage}`}</div>;
  },
}));
import { AssignmentReader } from "@/components/AssignmentReader";
import { readSplit, SPLIT_DEFAULT } from "@/lib/splitView";

let size = { w: 1440, h: 900 };
const matches = (q: string) =>
  q.split(",").some((part) => {
    const min = part.match(/min-width: (\d+)px/);
    return (!min || size.w >= Number(min[1])) && (!/landscape/.test(part) || size.w > size.h);
  });
const show = () =>
  render(
    <AssignmentReader
      course={{ code: "20109", name: "לינארית", color: "red" }}
      assignment={{ n: "04", label: "ממ״ן 04", dueLabel: null, daysLeft: null }}
      file={{ id: "f", name: "s.pdf", url: "sheet", page: 3, booklet: false }}
      others={[]}
      tracked={{ n: "04", label: "ממ״ן 04" } as never}
    />,
  );
const splitButton = () => screen.findByRole("button", { name: /מפוצל/ });

beforeEach(() => {
  size = { w: 1440, h: 900 };
  localStorage.clear();
  api.jumps.length = 0;
  api.chapter.mockReset();
  api.chapter.mockImplementation(async ({ bookId, idx }) => ({ bookId, idx, chapterId: `c${idx}`, bookTitle: "כרך א", title: `פרק ${idx}`, url: `book${idx}`, page: 5, pages: 40 }));
  window.matchMedia = ((q: string) => ({ matches: matches(q), addEventListener() {}, removeEventListener() {} })) as never;
  window.scrollTo = () => {};
});
afterEach(cleanup);

describe("split view", () => {
  it("shows the sheet and the book together, each at its own page", async () => {
    show();
    fireEvent.click(await splitButton());
    expect((await screen.findByTestId("book2")).textContent).toBe("book2 from 5");
    expect(screen.getByTestId("sheet").textContent).toBe("sheet from 3");
    expect(screen.getByRole("separator")).toBeTruthy();
    act(() => api.onPage.book2(9));
    expect(screen.getByLabelText("עמוד בספר").textContent).toBe("9/40");
  });
  it("is remembered on this device, and S turns it off and on", async () => {
    show();
    await splitButton();
    fireEvent.keyDown(window, { code: "KeyS", key: "s" });
    await screen.findByTestId("book2");
    cleanup();
    show();
    expect(await screen.findByRole("separator")).toBeTruthy();
    fireEvent.keyDown(window, { code: "KeyS", key: "ד" });
    await waitFor(() => expect(screen.queryByRole("separator")).toBeNull());
  });
  it("goes back to one view at the page each side was on", async () => {
    show();
    fireEvent.click(await splitButton());
    await screen.findByTestId("book2");
    act(() => api.onPage.sheet(7));
    fireEvent.click(await splitButton());
    expect(screen.getByTestId("sheet").textContent).toBe("sheet from 7");
  });
  it("the tools open over the book, and opening a statement shows its page beside the sheet", async () => {
    show();
    fireEvent.click(await splitButton());
    await screen.findByTestId("book2");
    expect(screen.queryByText("הכלים")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "כלים למטלה" }));
    expect(screen.getByText("הכלים")).toBeTruthy();
    act(() => api.openBook!({ bookId: "b1", idx: 2, page: 12 }));
    expect(api.jumps).toContain("book2@12");
    expect(screen.queryByText("הכלים")).toBeNull();
    expect(screen.getByTestId("sheet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "כלים למטלה" }));
    act(() => api.openBook!({ bookId: "b1", idx: 1, page: 4 }));
    expect((await screen.findByTestId("book1")).textContent).toBe("book1 from 4");
  });
  it("the arrow keys turn the pages of the side I touched last", async () => {
    show();
    fireEvent.click(await splitButton());
    fireEvent.pointerDown(await screen.findByTestId("book2"));
    fireEvent.keyDown(window, { key: "ArrowLeft", code: "ArrowLeft" });
    expect(api.jumps.at(-1)).toBe("book2@6");
  });
  it("is side by side on a computer and an iPad on its side, one above the other upright, and not on a phone", async () => {
    const orientation = async () => {
      show();
      if (!screen.queryByRole("separator")) fireEvent.click(await splitButton());
      const o = (await screen.findByRole("separator")).getAttribute("aria-orientation");
      cleanup();
      return o;
    };
    size = { w: 1194, h: 834 };
    expect(await orientation()).toBe("vertical"); // the divider is vertical
    size = { w: 834, h: 1194 };
    expect(await orientation()).toBe("horizontal");
    size = { w: 1024, h: 1366 };
    expect(await orientation()).toBe("horizontal");
    size = { w: 390, h: 844 };
    show();
    await screen.findByRole("tab", { name: "ספר" });
    expect(screen.queryByRole("separator")).toBeNull();
    expect(screen.queryByRole("button", { name: /מפוצל/ })).toBeNull();
    expect(screen.queryByRole("tab", { name: "מפוצל" })).toBeNull();
  });
});

describe("readSplit", () => {
  it("keeps good values and ignores the rest", () => {
    expect(readSplit('{"on":true,"side":62,"stack":40}')).toEqual({ on: true, side: 62, stack: 40 });
    for (const raw of [null, "", "nope", "[]", '{"on":"yes","side":"60","stack":999}', '{"side":3}']) expect(readSplit(raw)).toEqual(SPLIT_DEFAULT);
  });
});
