"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { assignmentUploadUrl, attachCheckedFile } from "@/app/act";
import { OU_ASSIGNMENT_HOST, guessChecked, parseHandoff } from "@/lib/checked";

type Got = { name: string; bytes: ArrayBuffer; title: string };
const message = (e: unknown) => (e instanceof Error ? e.message : "משהו השתבש, נסו שוב");

/**
 * Receives the checked PDF from the bookmark on the assignment system (window.opener, postMessage), lets
 * me confirm which assignment it is (guessed from the page title, or the one waiting), uploads it and
 * queues tonight's reading.
 */
export function CheckedReceive({ files, waiting }: { files: { code: string; n: string; label: string }[]; waiting: { course_code: string; n: string }[] }) {
  const [got, setGot] = useState<Got | null>(null);
  const [pick, setPick] = useState("");
  const [phase, setPhase] = useState<"waiting" | "ready" | "sending" | "done" | "timeout">("waiting");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const h = parseHandoff(e.origin, e.data);
      if (!h) return; // other windows and other messages are ignored
      const guess = h.code && h.n ? { code: h.code, n: h.n } : guessChecked(h.title, files, waiting);
      setGot({ name: h.name, bytes: h.bytes, title: h.title });
      setPick(guess ? `${guess.code}-${guess.n}` : "");
      setPhase("ready");
    };
    window.addEventListener("message", onMessage);
    window.opener?.postMessage({ type: "unihub-ready" }, `https://${OU_ASSIGNMENT_HOST}`);
    const t = window.setTimeout(() => setPhase((p) => (p === "waiting" ? "timeout" : p)), 20_000);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(t);
    };
  }, [files, waiting]);

  const send = async () => {
    if (!got || !pick) return;
    const [code, n] = pick.split("-");
    setErr(null);
    setPhase("sending");
    try {
      const { path, url } = await assignmentUploadUrl(code, got.name, got.bytes.byteLength);
      const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/pdf", "x-upsert": "true" }, body: got.bytes });
      if (!r.ok) throw new Error("ההעלאה נכשלה. בדקו את החיבור ונסו שוב.");
      await attachCheckedFile(code, n, { path, name: got.name });
      setPhase("done");
    } catch (e) {
      setErr(message(e));
      setPhase("ready");
    }
  };

  const [code, n] = pick ? pick.split("-") : ["", ""];
  return (
    <div className="panel mt-6 max-w-xl space-y-4 p-5">
      {phase === "waiting" && <p className="text-ink-soft">מחכה לקובץ מהחלון של מערכת המטלות…</p>}
      {phase === "timeout" && <p>לא התקבל קובץ. לחזור לחלון של האוניברסיטה וללחוץ שוב על הסימנייה.</p>}
      {(phase === "ready" || phase === "sending") && got && (
        <>
          <p>
            התקבל <bdi className="font-medium">{got.name}</bdi>.
          </p>
          <label className="block space-y-1 text-sm">
            <span className="text-ink-soft">איזו מטלה?</span>
            <select value={pick} onChange={(e) => setPick(e.target.value)} className="block w-full rounded-lg border border-rule-strong bg-surface px-3 py-2">
              <option value="">לבחור…</option>
              {files.map((f) => {
                const w = waiting.some((x) => x.course_code === f.code && x.n === f.n);
                return (
                  <option key={`${f.code}-${f.n}`} value={`${f.code}-${f.n}`}>
                    {f.label}
                    {w ? " (מחכה)" : ""}
                  </option>
                );
              })}
            </select>
          </label>
          {err && (
            <p className="text-sm text-bad" role="alert">
              {err}
            </p>
          )}
          <button type="button" className="btn-primary" onClick={() => void send()} disabled={!pick || phase === "sending"}>
            {phase === "sending" ? "שולח…" : "לשלוח לקריאה הלילה"}
          </button>
        </>
      )}
      {phase === "done" && (
        <>
          <p>התקבל. ההערות יהיו מוכנות מחר בבוקר.</p>
          <Link href={`/courses/${code}/assignment/${n}?tool=checked`} className="btn">
            למטלה
          </Link>
        </>
      )}
    </div>
  );
}
