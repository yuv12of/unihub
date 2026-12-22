"use client";

import { IconTip } from "@/components/IconTip";
import { useEffect, useMemo, useState } from "react";
import { getCiteSource, getStatements, toggleCheck } from "@/app/act";
import type { CiteSource } from "@/app/studyToolActions";
import { Icon } from "@/components/Icon";
import { StatementView } from "@/components/StatementView";
import { CITE_NO_PREFIX, CITE_PREFIX, citeList, citedNumbers, isQuery, isStatementNum, searchStatements, type Statement } from "@/lib/statements";

export type OpenInBook = (at: { bookId: string; idx: number; page: number }) => void;

/** The course's numbered statements, loaded once per course and kept while the tab is open. */
const cache = new Map<string, Promise<Statement[]>>();
export function useStatements(code: string): { list: Statement[] | null; error: string | null } {
  const [list, setList] = useState<Statement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let p = cache.get(code);
    if (!p) {
      p = getStatements(code);
      p.catch(() => cache.delete(code));
      cache.set(code, p);
    }
    p.then(
      (l) => live && setList(l),
      (e) => live && setError(e instanceof Error ? e.message : "לא נטען"),
    );
    return () => {
      live = false;
    };
  }, [code]);
  return { list, error };
}

/** Which of the statements with this number on this page `st` is (0 unless a number repeats). */
const nthOf = (list: Statement[], st: Statement) => list.filter((x) => x.num === st.num && x.chapterId === st.chapterId && x.page === st.page).indexOf(st);

function StatementCard({ st, nth, onOpen, children }: { st: Statement; nth: number; onOpen?: OpenInBook; children?: React.ReactNode }) {
  return (
    <article className="space-y-2">
      <div className="flex items-start gap-2">
        <h4 className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">
            {st.kind} <bdi dir="ltr">{st.num}</bdi>
          </span>
          {st.name && <span className="text-ink-soft"> · {st.name}</span>}
        </h4>
        {children}
      </div>
      <StatementView st={st} nth={nth} />
      {onOpen && (
        <button type="button" onClick={() => onOpen({ bookId: st.bookId, idx: st.chapterIdx, page: st.page })} className="inline-flex min-h-9 items-center gap-1 text-sm text-ink-soft underline decoration-rule underline-offset-4 hover:text-ink hover:decoration-ink">
          <Icon name="book" className="size-4" />
          לפתוח בספר, עמ׳ {st.page}
        </button>
      )}
    </article>
  );
}

const NO_LIST = "לקורס הזה אין בספרים רשימת הגדרות ומשפטים ממוספרת, אז אין במה לחפש.";

/**
 * Citation finder: type what the fact says, or its number, and get the numbered statement as the
 * book prints it.
 */
export function CitationFinder({ code, onOpen }: { code: string; onOpen?: OpenInBook }) {
  const { list, error } = useStatements(code);
  const [q, setQ] = useState("");
  const hits = useMemo(() => (list ? searchStatements(list, q, 8) : []), [list, q]);
  const asked = isQuery(q);

  return (
    <section aria-labelledby="cite-find-h" className="space-y-3">
      <div>
        <h3 id="cite-find-h" className="font-medium">
          איזה משפט זה?
        </h3>
        <p className="mt-1 text-sm text-ink-soft">כותבים מה המשפט אומר, או את המספר שלו, ומקבלים את הנוסח מהספר.</p>
      </div>
      <label className="relative block">
        <span className="sr-only">חיפוש משפט או הגדרה</span>
        <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="סדרה מונוטונית חסומה, או 3.18"
          className="w-full rounded-lg border border-rule-strong bg-bg py-2 pe-3 ps-9 text-sm"
          disabled={!!list && list.length === 0}
        />
      </label>
      {error && <p className="text-sm text-bad">{error}</p>}
      {!list && !error && <p className="text-sm text-ink-soft">טוען את רשימת המשפטים…</p>}
      {list && list.length === 0 && <p className="text-sm text-ink-soft">{NO_LIST}</p>}
      {list && list.length > 0 && asked && hits.length === 0 && <p className="text-sm text-ink-soft">לא מצאתי. אפשר לנסות מילה אחרת מהמשפט, או רק חלק מהמספר (למשל 2.3).</p>}
      {hits.length > 0 && (
        <ul className="space-y-5" aria-live="polite">
          {hits.map((st, i) => (
            <li key={`${st.chapterId}:${st.num}:${i}`}>
              <StatementCard st={st} nth={nthOf(list!, st)} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
      {list && list.length > 0 && !asked && <p className="text-xs text-ink-soft tabular-nums">{list.length} הגדרות ומשפטים ברשימה.</p>}
    </section>
  );
}

const when = (iso: string) =>
  new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/**
 * Cite check: every statement number my solution cites, each next to what the book says under
 * that number, so a wrong number stands out. The numbers come from the recognised text of the
 * Notability solution (noisy: one tap removes a misread, a small form adds a missed one).
 */
export function CiteCheck({ code, n, checks: initial, onOpen }: { code: string; n: string; checks: string[]; onOpen?: OpenInBook }) {
  const { list, error } = useStatements(code);
  const [src, setSrc] = useState<CiteSource | null>(null);
  const [srcErr, setSrcErr] = useState<string | null>(null);
  const [checks, setChecks] = useState(initial);
  const [add, setAdd] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let live = true;
    getCiteSource(code, n).then(
      (s) => live && setSrc(s),
      (e) => live && setSrcErr(e instanceof Error ? e.message : "לא נטען"),
    );
    return () => {
      live = false;
    };
  }, [code, n]);

  const known = useMemo(() => new Set((list ?? []).map((s) => s.num)), [list]);
  const detected = useMemo(() => citedNumbers((src?.tokens ?? []).join("\n"), known), [src, known]);
  const cited = citeList(detected, checks);
  const byNum = (num: string) => (list ?? []).filter((s) => s.num === num);

  const mark = async (item: string, done: boolean) => {
    setMsg(null);
    setPending(true);
    const before = checks;
    setChecks(done ? [...checks, item] : checks.filter((x) => x !== item));
    try {
      setChecks(await toggleCheck({ code, n, item, done }));
    } catch (e) {
      setChecks(before);
      setMsg(e instanceof Error ? e.message : "לא נשמר");
    } finally {
      setPending(false);
    }
  };
  const remove = (c: { num: string; by: "auto" | "me" }) => (c.by === "me" ? mark(CITE_PREFIX + c.num, false) : mark(CITE_NO_PREFIX + c.num, true));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = add.trim().replace(/,/g, ".");
    if (!isStatementNum(num)) return setMsg("מספר משפט נראה כמו 2.30");
    if (!known.has(num)) return setMsg(`אין ${num} ברשימת ההגדרות והמשפטים של הקורס. כדאי לבדוק את המספר.`);
    setAdd("");
    if (cited.some((c) => c.num === num)) return;
    // a number I removed earlier comes back by dropping the removal
    void (checks.includes(CITE_NO_PREFIX + num) && detected.includes(num) ? mark(CITE_NO_PREFIX + num, false) : mark(CITE_PREFIX + num, true));
  };

  const ready = !!list && (!!src || !!srcErr);
  return (
    <section aria-labelledby="cite-check-h" className="space-y-3">
      <div>
        <h3 id="cite-check-h" className="font-medium">
          הציטוטים בפתרון שלי
        </h3>
        <p className="mt-1 text-sm text-ink-soft">כל מספר שציטטתי, ליד מה שכתוב בספר תחת המספר הזה. כך מספר שגוי קופץ לעין.</p>
      </div>
      {(error || srcErr) && <p className="text-sm text-bad">{error ?? srcErr}</p>}
      {!ready && !error && <p className="text-sm text-ink-soft">קורא את הפתרון…</p>}
      {list && list.length === 0 && <p className="text-sm text-ink-soft">{NO_LIST}</p>}

      {ready && list.length > 0 && (
        <>
          <p className="text-xs text-ink-soft">
            {src?.note ? (
              <>
                מתוך{" "}
                {src.note.url ? (
                  <a href={src.note.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                    {src.note.name}
                  </a>
                ) : (
                  src.note.name
                )}{" "}
                ב־Notability{src.note.modified ? `, עודכן ${when(src.note.modified)}` : ""}.{" "}
                {src.note.read ? "המספרים זוהו מכתב היד, אז ייתכנו טעויות: מסירים מה שלא ציטטתי ומוסיפים מה שחסר." : "כתב היד עוד לא זוהה, אז אפשר להוסיף מספרים ביד."}
              </>
            ) : (
              "לא מצאתי את הפתרון בפתקים מ־Notability (שומרים אותו בתיקיית הקורס, עם מספר המטלה בשם). אפשר להוסיף מספרים ביד."
            )}
          </p>

          {cited.length > 0 ? (
            <ul className="space-y-5">
              {cited.map((c) => {
                const sts = byNum(c.num);
                return sts.map((st, i) => (
                  <li key={`${c.num}:${i}`}>
                    <StatementCard st={st} nth={nthOf(list, st)} onOpen={onOpen}>
                      {i === 0 && (
                        <IconTip label={c.by === "me" ? "הוספתי ביד" : "זוהה בכתב היד"}><button type="button" disabled={pending} onClick={() => void remove(c)} className="btn-ghost -my-1 shrink-0 !min-h-8 !px-2 text-xs">
                          {c.by === "me" ? "הסרה" : "לא ציטטתי"}
                        </button></IconTip>
                      )}
                    </StatementCard>
                  </li>
                ));
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft">עוד אין מספרים. כשהפתרון יסתנכרן מ־Notability הם יופיעו כאן.</p>
          )}

          <form onSubmit={submit} className="flex items-center gap-2">
            <label htmlFor={`cite-add-${n}`} className="text-sm text-ink-soft">
              ציטטתי גם:
            </label>
            <input
              id={`cite-add-${n}`}
              value={add}
              onChange={(e) => setAdd(e.target.value.replace(/[^\d.,]/g, "").slice(0, 8))}
              inputMode="decimal"
              dir="ltr"
              placeholder="2.30"
              className="w-20 rounded-lg border border-rule-strong bg-bg px-2 py-1.5 text-center text-sm"
            />
            <button className="btn text-sm" disabled={pending || !add.trim()}>
              הוספה
            </button>
          </form>
          {msg && (
            <p className="text-sm text-bad" role="alert">
              {msg}
            </p>
          )}
        </>
      )}
    </section>
  );
}
