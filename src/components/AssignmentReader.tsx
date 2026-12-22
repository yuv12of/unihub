"use client";

import { IconTip } from "@/components/IconTip";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getCourseBooks, getFocusBook, saveAssignmentPlace } from "@/app/act";
import type { FocusBook } from "@/app/bookActions";
import type { CourseBooks } from "@/app/studyToolActions";
import type { TrackedAssignment } from "@/components/AssignmentQuestions";
import { AssignmentTools } from "@/components/AssignmentTools";
import { FitControls, Pages, useReaderKeys, useReaderView } from "@/components/BookReader";
import { FOCUS_EVENT, useMinWidth } from "@/components/focusShared";
import { Icon } from "@/components/Icon";
import { NativeSelect, NativeSelectOption, NativeSelectOptGroup } from "@/components/ui/native-select";

type Doc = "sheet" | "book";
type BookPlace = { bookId: string; idx: number; page?: number };

/** The course's books beside the sheet: the list, the chapter that is open, and the page in it. */
function useCourseBook(code: string) {
  const [list, setList] = useState<CourseBooks | null>(null);
  const [open, setOpen] = useState<FocusBook | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getCourseBooks(code).then(
      (l) => live && setList(l),
      () => live && setList({ books: [], reading: null }),
    );
    return () => {
      live = false;
    };
  }, [code]);

  const load = useCallback(
    async (want: BookPlace) => {
      setLoading(true);
      setError(null);
      try {
        const r = await getFocusBook({ courseCode: code, bookId: want.bookId, idx: want.idx });
        if (!r) throw new Error("לא הצלחתי לפתוח את הפרק.");
        setOpen(r);
        setPage(Math.max(1, Math.min(r.pages, want.page ?? r.page)));
        setPages(r.pages);
      } catch (e) {
        setError(e instanceof Error ? e.message : "לא הצלחתי לפתוח את הפרק.");
      } finally {
        setLoading(false);
      }
    },
    [code],
  );
  return { list, open, page, setPage, pages, loading, error, load };
}

/** Scrolls the page's own scroller (a box on a phone, the window on a computer) back to the top. */
function toTop() {
  const sc = document.getElementById("scroller");
  if (sc && /(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc.scrollTop = 0;
  else window.scrollTo(0, 0);
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * One assignment's question sheet in the same reader as the books, with the course's book one tap
 * away (the sheet and the book each keep their page), and beside them the tools for the
 * assignment: where I am, statements, hints, review (a tab on a phone). Opens at the page I
 * stopped at. Keyboard: B switches between the sheet and the book.
 */
export function AssignmentReader({
  course,
  assignment,
  file,
  others,
  tracked,
}: {
  course: { code: string; name: string; color: string };
  assignment: { n: string; label: string; dueLabel: string | null; daysLeft: number | null };
  file: { id: string; name: string; url: string; page: number; booklet: boolean };
  /** the course's assignments that have a sheet, to switch between them */
  others: { n: string; label: string }[];
  /** the question tracker and the tools (file assignments only) */
  tracked: TrackedAssignment | null;
}) {
  const router = useRouter();
  const [doc, setDoc] = useState<Doc>("sheet");
  // a phone shows one thing at a time: the pages or the tools
  const [side, setSide] = useState<"read" | "tools">("read");
  const [sheetPage, setSheetPage] = useState(file.page);
  const [sheetPages, setSheetPages] = useState(0);
  const [view, setView] = useReaderView();
  const roomy = useMinWidth(640);
  const wide = useMinWidth(1024);
  const sheetJump = useRef<(p: number) => void>(() => {});
  const bookJump = useRef<(p: number) => void>(() => {});
  const book = useCourseBook(course.code);
  const hasBooks = !!book.list?.books.length;

  const page = doc === "sheet" ? sheetPage : book.page;
  const pages = doc === "sheet" ? sheetPages : book.pages;
  const jump = doc === "sheet" ? sheetJump : bookJump;
  useReaderKeys({ page, pages, jump: (p) => jump.current(p), zoom: view.zoom, setZoom: (zoom) => setView({ zoom }) });

  // The sheet and the book stay loaded while the other one shows; coming back to one returns to its
  // page. Until it has, the pages that happen to be on screen mustn't count as "the page I'm on".
  const shown: Doc | null = !wide && side === "tools" ? null : doc;
  const place = useRef({ sheet: sheetPage, book: book.page });
  useEffect(() => {
    place.current = { sheet: sheetPage, book: book.page };
  });
  const returning = useRef<Doc | null>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!shown) return;
    returning.current = shown;
    const to = place.current[shown];
    toTop();
    // two frames: the pages get their size back first
    let b = 0;
    let t: ReturnType<typeof setTimeout> | undefined;
    const a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => {
        (shown === "sheet" ? sheetJump : bookJump).current(to);
        t = setTimeout(() => (returning.current = null), 150);
      });
    });
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
      clearTimeout(t);
      returning.current = null;
    };
  }, [shown]);

  const { list, open, loading, load, setPage: setBookPage } = book;
  // another chapter starts from its top (and then goes to its own page), not from where the last one was scrolled to
  const chapterId = open?.chapterId;
  useLayoutEffect(() => {
    if (chapterId) toTop();
  }, [chapterId]);
  const onSheetPage = useCallback((p: number) => {
    if (returning.current !== "sheet") setSheetPage(p);
  }, []);
  const onBookPage = useCallback(
    (p: number) => {
      if (returning.current !== "book") setBookPage(p);
    },
    [setBookPage],
  );
  const openBook = useCallback(
    (want?: BookPlace) => {
      setSide("read");
      if (!want) {
        setDoc("book");
        if (open || loading) return;
        const start = list?.reading ?? (list?.books[0]?.chapters[0] ? { bookId: list.books[0].id, idx: list.books[0].chapters[0].idx } : null);
        if (start) void load(start);
        return;
      }
      if (open && open.bookId === want.bookId && open.idx === want.idx) {
        if (want.page) {
          setBookPage(want.page);
          place.current.book = want.page;
          // already on screen: go there now (otherwise the switch above returns to it)
          if (doc === "book") requestAnimationFrame(() => bookJump.current(want.page!));
        }
        setDoc("book");
        return;
      }
      setDoc("book");
      void load(want);
    },
    [open, loading, list, load, setBookPage, doc],
  );

  useEffect(() => {
    if (!hasBooks) return;
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.code !== "KeyB" || typing(e.target)) return;
      e.preventDefault();
      if (doc === "book") setDoc("sheet");
      else openBook();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [hasBooks, doc, openBook]);

  const showTools = !!tracked && view.panel;
  const due = assignment.daysLeft == null ? null : assignment.daysLeft < 0 ? "ההגשה עברה" : assignment.daysLeft === 0 ? "להגשה היום" : `${assignment.daysLeft} ימים להגשה`;
  const docs: [Doc, string][] = hasBooks
    ? [
        ["sheet", "דף המטלה"],
        ["book", "ספר"],
      ]
    : [["sheet", "דף המטלה"]];
  const pick = (d: Doc) => (d === "book" ? openBook() : (setDoc("sheet"), setSide("read")));
  const phoneTabs = docs.length > 1 || !!tracked;

  return (
    <div data-wide>
      <div className="sticky top-[calc(env(safe-area-inset-top)+3.4rem)] z-[5] -mx-4 mb-4 border-b border-rule bg-bg/90 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-8 lg:px-8 lg:py-3">
        <div className="flex items-center gap-2">
          <Link href={`/courses/${course.code}#assignments`} className="grid size-9 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-surface hover:text-ink" aria-label="למטלות הקורס">
            <Icon name="chevronRight" className="size-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-ink-soft">
              <span className="me-1.5 inline-block size-2 rounded-full align-middle" style={{ background: course.color }} aria-hidden />
              {course.name}
              {assignment.dueLabel ? ` · הגשה ${assignment.dueLabel}${due ? `, ${due}` : ""}` : ""}
            </p>
            {doc === "book" && open && list && shown ? (
              <NativeSelect
                value={`${open.bookId}:${open.idx}`}
                onChange={(e) => {
                  const [bookId, idx] = e.target.value.split(":");
                  void load({ bookId, idx: Number(idx) });
                }}
                className="min-h-0 w-full truncate border-0 bg-transparent px-0 py-0 pe-6 font-medium hover:border-0 focus:outline-none"
                aria-label="פרק בספר"
              >
                {list.books.map((b) => (
                  <NativeSelectOptGroup key={b.id} label={b.title}>
                    {b.chapters.map((c) => (
                      <NativeSelectOption key={c.idx} value={`${b.id}:${c.idx}`}>
                        {c.done ? "✓ " : ""}
                        {c.title}
                      </NativeSelectOption>
                    ))}
                  </NativeSelectOptGroup>
                ))}
              </NativeSelect>
            ) : others.length > 1 ? (
              <NativeSelect value={assignment.n} onChange={(e) => router.push(`/courses/${course.code}/assignment/${e.target.value}`)} className="min-h-0 w-full truncate border-0 bg-transparent px-0 py-0 pe-6 font-medium hover:border-0 focus:outline-none" aria-label="מטלה">
                {others.map((o) => (
                  <NativeSelectOption key={o.n} value={o.n}>
                    {o.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            ) : (
              <h1 className="truncate font-medium">{assignment.label}</h1>
            )}
          </div>
          {pages > 0 && (
            <span className="shrink-0 text-sm tabular-nums text-ink-soft" aria-live="polite">
              {page}/{pages}
            </span>
          )}
          {docs.length > 1 && (
            <div className="hidden shrink-0 rounded-full border border-rule p-0.5 lg:flex" role="group" aria-label="מה לקרוא">
              {docs.map(([d, label]) => (
                <IconTip key={d} label={d === "book" ? "הספר של הקורס (B)" : "דף המטלה (B)"}><button
                 
                  type="button"
                  onClick={() => pick(d)}
                  aria-pressed={doc === d}
                 
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ${doc === d ? "bg-primary text-on-accent" : "text-ink-soft hover:text-ink"}`}
                >
                  <Icon name={d === "book" ? "book" : "pencil"} className="size-4" />
                  {label}
                </button></IconTip>
              ))}
            </div>
          )}
          <div className="hidden sm:flex">
            <FitControls fit={view.fit} zoom={view.zoom} onChange={setView} />
          </div>
          <IconTip label="לעבוד על המטלה עם טיימר ריכוז"><button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(FOCUS_EVENT, { detail: { course: course.code, assignment: assignment.n } }))}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-rule-strong px-3 py-1.5 text-sm hover:border-ink"
            aria-label="לעבוד עם טיימר"
           
          >
            <Icon name="timer" className="size-4" />
            <span className="hidden 2xl:inline">לעבוד עם טיימר</span>
          </button></IconTip>
          {tracked && (
            <IconTip label="מעקב, משפטים, רמזים ובדיקה"><button
              type="button"
              onClick={() => setView({ panel: !view.panel })}
              aria-pressed={view.panel}
              aria-label="כלים למטלה"
             
              className="hidden shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-ink-soft hover:text-ink lg:inline-flex"
            >
              <Icon name="list" className="size-4" />
              <span className="hidden 2xl:inline">{view.panel ? "הסתרת הכלים" : "כלים"}</span>
            </button></IconTip>
          )}
        </div>
        {phoneTabs && (
          <div className="mt-2 flex gap-1 lg:hidden" role="tablist" aria-label="תצוגה">
            {docs.map(([d, label]) => (
              <button key={d} type="button" role="tab" aria-selected={side === "read" && doc === d} onClick={() => pick(d)} className={`flex-1 rounded-full py-1.5 text-sm ${side === "read" && doc === d ? "bg-primary text-on-accent" : "text-ink-soft"}`}>
                {label}
              </button>
            ))}
            {tracked && (
              <button type="button" role="tab" aria-selected={side === "tools"} onClick={() => setSide("tools")} className={`flex-1 rounded-full py-1.5 text-sm ${side === "tools" ? "bg-primary text-on-accent" : "text-ink-soft"}`}>
                מעקב וכלים
              </button>
            )}
          </div>
        )}
      </div>

      <div className={`grid items-start gap-8 ${showTools ? "lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem] 2xl:grid-cols-[minmax(0,1fr)_28rem]" : ""}`}>
        <div className={side === "read" ? "" : "hidden lg:block"}>
          <div className={doc === "sheet" ? "" : "hidden"}>
            {file.booklet && <p className="mb-3 text-sm text-ink-soft">חוברת המטלות של הקורס. {assignment.label} נמצא בתוכה.</p>}
            <Pages
              url={file.url}
              chapterId=""
              initialPage={file.page}
              zoom={roomy ? view.zoom : 1}
              fit={roomy ? view.fit : "width"}
              topOffset={wide ? 72 : roomy ? 160 : 0}
              onPage={onSheetPage}
              onPages={setSheetPages}
              onSave={(p) => void saveAssignmentPlace(file.id, p).catch(() => {})}
              jumpRef={sheetJump}
            />
          </div>
          <div className={doc === "book" ? "" : "hidden"}>
            {book.error && <p className="panel mb-3 p-5 text-ink-soft">{book.error}</p>}
            {!open && !book.error && doc === "book" && <div className="aspect-[1/1.414] w-full animate-pulse rounded-lg bg-rule/50" aria-hidden />}
            {open && (
              <>
                <p className="mb-3 text-sm text-ink-soft">
                  {open.bookTitle} · {open.title}
                  {loading ? " · טוען…" : ""}
                </p>
                <Pages
                  key={open.chapterId}
                  url={open.url}
                  chapterId={open.chapterId}
                  initialPage={book.page}
                  zoom={roomy ? view.zoom : 1}
                  fit={roomy ? view.fit : "width"}
                  topOffset={wide ? 72 : roomy ? 160 : 0}
                  onPage={onBookPage}
                  jumpRef={bookJump}
                />
              </>
            )}
          </div>
        </div>
        {tracked && (
          <aside className={`lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto ${side === "tools" ? "" : "hidden lg:block"} ${showTools ? "" : "lg:hidden"}`}>
            <AssignmentTools code={course.code} color={course.color} tracked={tracked} onOpenBook={openBook} />
          </aside>
        )}
      </div>
    </div>
  );
}
