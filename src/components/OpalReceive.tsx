"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { assignmentUploadUrl, attachCheckedFile, saveOpalSync } from "@/app/act";
import { OPAL_ORIGIN, cleanOpalMessage, type OpalFile } from "@/lib/opal";
import { typeLabel } from "@/lib/semester";
import type { OpalSyncResult } from "@/app/opalActions";

type Phase = { kind: "waiting" } | { kind: "working"; text: string } | { kind: "done"; result: OpalSyncResult; files: string[]; failed: string[] } | { kind: "error"; text: string };
const message = (e: unknown) => (e instanceof Error ? e.message : "משהו השתבש, נסו שוב");

/**
 * Opened by the Unihub bookmark on Opal. Answers the sync script's hello with my courses' assignment lists
 * and the checked files already here, then saves what it reads (links, statuses, grades) and uploads the
 * checked files for tonight's reading. Talks only to the Opal window that opened it.
 */
export function OpalReceive({
  courses,
  have,
  mine,
  owner,
}: {
  courses: { code: string; short: string; url: string }[];
  have: string[];
  mine: { code: string; short: string; files: string[] }[];
  owner: boolean;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "waiting" });
  const [noOpener, setNoOpener] = useState(false);
  /** Opal's side never said hello: the bookmark was saved before it learned to */
  const [silent, setSilent] = useState(false);
  const busy = useRef(false);
  const short = (code: string) => mine.find((m) => m.code === code)?.short ?? code;
  const label = (code: string, n: string) => `${typeLabel.file} ${n} ב${short(code)}`;

  useEffect(() => {
    const opener = window.opener as Window | null;
    if (!opener) {
      const t = window.setTimeout(() => setNoOpener(true), 0);
      return () => window.clearTimeout(t);
    }
    const save = async (items: Parameters<typeof saveOpalSync>[0], files: OpalFile[]) => {
      setPhase({ kind: "working", text: "שומר…" });
      const result = await saveOpalSync(items);
      const got: string[] = [];
      const failed: string[] = [];
      if (owner) {
        for (const f of files) {
          setPhase({ kind: "working", text: `מעלה את ${label(f.code, f.n)}…` });
          try {
            const { path, url } = await assignmentUploadUrl(f.code, f.name, f.bytes.byteLength);
            const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/pdf", "x-upsert": "true" }, body: f.bytes });
            if (!r.ok) throw new Error();
            await attachCheckedFile(f.code, f.n, { path, name: f.name });
            got.push(label(f.code, f.n));
          } catch {
            failed.push(label(f.code, f.n));
          }
        }
      }
      setPhase({ kind: "done", result, files: got, failed });
    };
    const quiet = window.setTimeout(() => setSilent(true), 8000);
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== OPAL_ORIGIN || e.source !== opener || !e.data) return;
      const d = e.data as { type?: string; text?: unknown };
      if (d.type === "unihub-hello") {
        window.clearTimeout(quiet);
        setSilent(false);
        opener.postMessage({ type: "unihub-ready", courses, have }, OPAL_ORIGIN);
      } else if (d.type === "unihub-progress" && typeof d.text === "string" && !busy.current) {
        setPhase({ kind: "working", text: d.text.slice(0, 120) });
      } else if (d.type === "unihub-error" && typeof d.text === "string") {
        setPhase({ kind: "error", text: d.text.slice(0, 200) });
      } else if (d.type === "unihub-opal" && !busy.current) {
        const clean = cleanOpalMessage(e.origin, e.data, mine);
        if (!clean) return;
        busy.current = true;
        save(clean.items, clean.files).catch((err) => setPhase({ kind: "error", text: message(err) }));
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.clearTimeout(quiet);
      window.removeEventListener("message", onMessage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!courses.length)
    return <p className="panel mt-6 max-w-xl p-5">אין לקורסים שלי קישור למטלות באופל. אפשר להוסיף אותו בעמוד הקורס.</p>;
  return (
    <div className="panel mt-6 max-w-xl space-y-4 p-5">
      {noOpener && <p>את הדף הזה פותחים דרך הסימנייה Unihub באופל: נכנסים לאופל, ולוחצים על הסימנייה בכל דף.</p>}
      {!noOpener && phase.kind === "waiting" && <p className="text-ink-soft">מחכה לאופל…</p>}
      {!noOpener && silent && phase.kind === "waiting" && (
        <div className="space-y-2" role="alert">
          <p className="font-medium">הסימנייה שלך ישנה.</p>
          <p className="text-sm">סימנייה לא מתעדכנת לבד, והגרסה הישנה מביאה את דף המטלה במקום המטלה הבדוקה. מוחקים אותה מהדפדפן ושומרים את החדשה.</p>
          <Link href="/degree/sync" className="btn-primary">
            לסימנייה החדשה
          </Link>
        </div>
      )}
      {phase.kind === "working" && <p className="text-ink-soft">{phase.text}</p>}
      {phase.kind === "error" && (
        <p className="text-bad" role="alert">
          {phase.text}
        </p>
      )}
      {phase.kind === "done" && (
        <>
          <p className="font-medium">הסנכרון הסתיים.</p>
          <ul className="list-disc space-y-1 ps-5 text-sm">
            <li>{phase.result.links} מטלות מקושרות לדף שלהן באופל.</li>
            {phase.result.grades.length > 0 && <li>ציונים שעודכנו: {phase.result.grades.map((g) => `${label(g.code, g.n)} (${g.grade})`).join(", ")}.</li>}
            {phase.files.length > 0 && <li>מטלות בדוקות שהתקבלו, ההערות מחר בבוקר: {phase.files.join(", ")}.</li>}
            {phase.result.noFile.length > 0 && <li>נבדקו בלי קובץ הערות מהבודק: {phase.result.noFile.map((x) => label(x.code, x.n)).join(", ")}.</li>}
            {phase.failed.length > 0 && <li className="text-bad">לא הצלחתי להעלות: {phase.failed.join(", ")}. ללחוץ שוב על הסימנייה.</li>}
            {!phase.result.grades.length && !phase.files.length && !phase.result.noFile.length && <li>אין חדש מאז הפעם הקודמת.</li>}
          </ul>
          <Link href="/courses" className="btn">
            לקורסים
          </Link>
        </>
      )}
    </div>
  );
}
