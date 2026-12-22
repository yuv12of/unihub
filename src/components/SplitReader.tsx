"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Pages, type Fit } from "@/components/BookReader";
import { useMedia } from "@/components/focusShared";
import { Icon } from "@/components/Icon";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { readSplit, SPLIT_DEFAULT, SPLIT_KEY, SPLIT_MIN, type SplitView } from "@/lib/splitView";

export type Side = "sheet" | "book";
export interface PaneDoc {
  url: string;
  chapterId: string;
  page: number;
  pages: number;
  onPage: (p: number) => void;
  onPages?: (n: number) => void;
  onSave?: (p: number) => void;
  jumpRef: RefObject<(p: number) => void>;
}

/** Side by side on a computer and on an iPad on its side; one above the other when it's held upright. */
export const SIDE_BY_SIDE = "(min-width: 1280px), (min-width: 1024px) and (orientation: landscape)";

/** Whether the split is on and where its divider is. Kept in this browser. */
export function useSplitView() {
  const [split, setSplit] = useState<SplitView>(SPLIT_DEFAULT);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a browser-only preference, read once after mount
      setSplit(readSplit(localStorage.getItem(SPLIT_KEY)));
    } catch {}
  }, []);
  const update = useCallback(
    (p: Partial<SplitView>) =>
      setSplit((v) => {
        const n = { ...v, ...p };
        try {
          localStorage.setItem(SPLIT_KEY, JSON.stringify(n));
        } catch {}
        return n;
      }),
    [],
  );
  return [split, update] as const;
}

/** One side: a slim title row, and pages that scroll in a box of their own. */
function Pane({ side, title, doc, fit, zoom, active, onActive, empty, note }: { side: Side; title: ReactNode; doc: PaneDoc | null; fit: Fit; zoom: number; active: boolean; onActive: () => void; empty: ReactNode; note?: string | null }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  return (
    <section
      dir="rtl"
      className="flex h-full min-h-0 flex-col"
      aria-label={side === "sheet" ? "דף המטלה" : "הספר"}
      onPointerDownCapture={onActive}
      onFocusCapture={onActive}
    >
      <div className={`flex min-h-10 shrink-0 items-center gap-2 border-b pb-1 text-sm ${active ? "border-ink" : "border-rule text-ink-soft"}`}>
        <div className="min-w-0 flex-1">{title}</div>
        {doc && doc.pages > 0 && (
          <span className="shrink-0 tabular-nums text-ink-soft" aria-label={side === "sheet" ? "עמוד בדף המטלה" : "עמוד בספר"}>
            {doc.page}/{doc.pages}
          </span>
        )}
      </div>
      <div ref={setBox} tabIndex={0} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-2 outline-none">
        {note && <p className="panel mb-3 p-4 text-sm text-ink-soft">{note}</p>}
        {doc && box ? (
          <Pages
            key={doc.chapterId}
            url={doc.url}
            chapterId={doc.chapterId}
            initialPage={doc.page}
            zoom={zoom}
            fit={fit}
            scrollRoot={box}
            topOffset={8}
            onPage={doc.onPage}
            onPages={doc.onPages}
            onSave={doc.onSave}
            jumpRef={doc.jumpRef}
          />
        ) : (
          empty
        )}
      </div>
    </section>
  );
}

/** Fills what is left of the window under the bars, so only the two sides scroll. */
function useRestOfWindow(ref: RefObject<HTMLDivElement | null>) {
  const [box, setBox] = useState<{ height: number; pull: number } | null>(null);
  useEffect(() => {
    const measure = () => {
      const el = ref.current;
      const main = el?.closest("main");
      if (!el || !main) return;
      const scroller = document.getElementById("scroller");
      const scrolled = window.scrollY + (scroller?.scrollTop ?? 0);
      const under = parseFloat(getComputedStyle(main).paddingBottom) || 0;
      // the page keeps room at its bottom for the timer button and the player; give most of it back
      const pull = Math.min(under, 48);
      setBox({ height: Math.max(320, window.innerHeight - (el.getBoundingClientRect().top + scrolled) - under + pull), pull });
    };
    const ro = new ResizeObserver(measure);
    if (ref.current?.previousElementSibling) ro.observe(ref.current.previousElementSibling);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref]);
  return box;
}

/**
 * The assignment's sheet and the course's book on one screen, with a divider to drag. The tools
 * open over the book's side, so the question stays in view.
 */
export function SplitReader({
  split,
  onSplit,
  sheet,
  book,
  bookTitle,
  bookEmpty,
  bookError,
  active,
  onActive,
  fit,
  zoom,
  tools,
  onCloseTools,
}: {
  split: SplitView;
  onSplit: (p: Partial<SplitView>) => void;
  sheet: PaneDoc;
  book: PaneDoc | null;
  bookTitle: ReactNode;
  bookEmpty: ReactNode;
  /** another chapter that failed to open while this one stays on screen */
  bookError: string | null;
  active: Side;
  onActive: (s: Side) => void;
  fit: Fit;
  zoom: number;
  /** the tools panel when it's open */
  tools: ReactNode | null;
  onCloseTools: () => void;
}) {
  const wide = useMedia(SIDE_BY_SIDE);
  const area = useRef<HTMLDivElement>(null);
  const box = useRestOfWindow(area);
  const share = wide ? split.side : split.stack;

  useEffect(() => {
    if (!tools) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onCloseTools();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [tools, onCloseTools]);

  const sheetPane = (
    <ResizablePanel key="sheet" id="sheet-side" defaultSize={`${share}%`} minSize={`${SPLIT_MIN}%`}>
      <Pane side="sheet" title={<span className="font-medium">דף המטלה</span>} doc={sheet} fit={fit} zoom={zoom} active={active === "sheet"} onActive={() => onActive("sheet")} empty={null} />
    </ResizablePanel>
  );
  const bookPane = (
    <ResizablePanel key="book" id="book-side" defaultSize={`${100 - share}%`} minSize={`${SPLIT_MIN}%`}>
      <Pane side="book" title={bookTitle} doc={book} fit={fit} zoom={zoom} active={active === "book"} onActive={() => onActive("book")} empty={bookEmpty} note={bookError} />
    </ResizablePanel>
  );
  const divider = <ResizableHandle key="divider" withHandle aria-label="שינוי הגודל של דף המטלה והספר" />;

  return (
    <div ref={area} className="relative isolate" style={box ? { height: box.height, marginBottom: -box.pull } : { height: "70dvh" }}>
      {/* the library counts from the left, so the group is left to right: book | sheet, the sheet where reading starts */}
      <ResizablePanelGroup
        key={wide ? "side" : "stack"}
        dir="ltr"
        orientation={wide ? "horizontal" : "vertical"}
        // the pages are drawn again at their new size once, when the divider is let go
        resizePreviewMode="separator"
        resizeTargetMinimumSize={{ coarse: 40, fine: 16 }}
        onLayoutChanged={(l, meta) => {
          if (meta.isUserInteraction && l["sheet-side"]) onSplit({ [wide ? "side" : "stack"]: Math.round(l["sheet-side"]) });
        }}
      >
        {wide ? [bookPane, divider, sheetPane] : [sheetPane, divider, bookPane]}
      </ResizablePanelGroup>
      {tools && (
        <aside
          className={`absolute z-20 overflow-y-auto border-rule bg-surface p-4 shadow-xl ${wide ? "inset-y-0 left-0 w-[min(26rem,60%)] rounded-e-none rounded-xl border" : "inset-x-0 bottom-0 h-[55%] rounded-t-xl border"}`}
          aria-label="כלים למטלה"
        >
          <div className="mb-2 flex justify-end">
            <button type="button" onClick={onCloseTools} className="grid size-10 place-items-center rounded-full text-ink-soft hover:bg-bg hover:text-ink" aria-label="סגירת הכלים">
              <Icon name="close" className="size-5" />
            </button>
          </div>
          {tools}
        </aside>
      )}
    </div>
  );
}
