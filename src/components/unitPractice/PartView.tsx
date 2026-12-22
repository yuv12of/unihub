"use client";
import { Toggle } from "@/components/ui/toggle";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Tex } from "@/components/Tex";
import { gradePart, markAttempted, pickCheckpoint } from "@/app/act";
import type { CheckpointView, PartView as Part } from "@/lib/unitPracticeData";
import type { Grade } from "@/lib/unitPractice/progress";
import { Checkbox } from "@/components/ui/checkbox";

const GRADES: { key: Grade; label: string }[] = [
  { key: "full", label: "מלא" },
  { key: "partial", label: "חלקי" },
  { key: "none", label: "לא הצלחתי" },
];

function Checkpoint({ cp, onPicked }: { cp: CheckpointView; onPicked: (id: string) => void }) {
  const [picked, setPicked] = useState(cp.picked);
  const [tries, setTries] = useState<number[]>(cp.picked ? [cp.picked.option] : []);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const solved = picked?.correct;

  function pick(k: number) {
    setErr(null);
    start(async () => {
      try {
        const r = await pickCheckpoint(cp.id, k);
        setPicked({ option: k, ...r });
        setTries((t) => [...t, k]);
        onPicked(cp.id);
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  return (
    <div className="rounded-xl border border-dashed border-rule-strong p-4">
      <p className="mb-2 text-xs font-medium text-ink-soft">נקודת ביקורת</p>
      <Tex src={cp.prompt} />
      <div className="mt-3 grid gap-2">
        {cp.options.map((o, k) => {
          const wasWrong = tries.includes(k) && !(picked?.option === k && picked.correct);
          const isRight = solved && picked?.option === k;
          return (
            <button
              key={k}
              disabled={pending || !!solved || wasWrong}
              onClick={() => pick(k)}
              className={`rounded-xl border p-3 text-start hover:border-ink disabled:hover:border-current ${
                isRight ? "border-ok" : wasWrong ? "border-bad opacity-70" : "border-rule"
              }`}
            >
              <Tex src={o} inline />
            </button>
          );
        })}
      </div>
      {picked && !picked.correct && picked.nudge && (
        <div className="mt-3 rounded-lg bg-rule/50 p-3 text-sm">
          <p className="mb-1 font-medium text-bad">לא זה. כיוון:</p>
          <Tex src={picked.nudge} />
        </div>
      )}
      {solved && (
        <div className="mt-3 text-sm">
          <p className="mb-1 font-medium text-ok">נכון</p>
          <Tex src={picked.explanation} />
        </div>
      )}
      {err && <p className="mt-2 text-bad">{err}</p>}
    </div>
  );
}

/**
 * One part (סעיף): the prompt, its checkpoints, "ניסיתי", then the worked solution with the
 * full-marks checklist and the self-grade.
 */
export function PartView({ part, locked }: { part: Part; locked: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState(() => new Set(part.checkpoints.filter((c) => c.picked).map((c) => c.id)));
  const [open, setOpen] = useState(part.solution != null ? { solution: part.solution, checklist: part.checklist ?? [] } : null);
  const [ticks, setTicks] = useState<number[]>(part.ticks);
  const [grade, setGrade] = useState<Grade | null>(part.grade);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const allPicked = part.checkpoints.every((c) => picked.has(c.id));

  function attempt() {
    setErr(null);
    start(async () => {
      try {
        setOpen(await markAttempted(part.id));
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  function save(g: Grade) {
    setErr(null);
    setGrade(g);
    start(async () => {
      try {
        await gradePart(part.id, g, ticks, note);
        setSaved(true);
        router.refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  return (
    <section className="space-y-3 border-t border-rule pt-4">
      <div className="flex items-baseline gap-2">
        <span className="font-display text-xl">{part.label}.</span>
        <div className="flex-1">
          <Tex src={part.prompt} />
        </div>
        {part.points > 0 && <span className="text-xs tabular-nums text-ink-soft">{part.points} נק׳</span>}
      </div>

      {locked ? (
        <p className="text-sm text-ink-soft">נקודות הביקורת והפתרון ייפתחו אחרי בדיקת הידע.</p>
      ) : (
        <>
          {part.checkpoints.map((cp) => (
            <Checkpoint key={cp.id} cp={cp} onPicked={(id) => setPicked((s) => new Set(s).add(id))} />
          ))}

          {!open && (
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn-primary" disabled={!allPicked || pending} onClick={attempt}>
                ניסיתי — הצג פתרון
              </button>
              {!allPicked && <span className="text-xs text-ink-soft">קודם עונים על נקודות הביקורת, וכותבים את הסעיף ב-Notability.</span>}
            </div>
          )}

          {open && (
            <div className="space-y-4 rounded-xl border border-rule-strong p-4">
              <div>
                <p className="mb-2 text-xs font-medium text-ink-soft">פתרון מלא</p>
                <Tex src={open.solution} />
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-ink-soft">מה צריך להופיע בתשובה מלאה — לסמן מה היה אצלך</p>
                <ul className="space-y-1">
                  {open.checklist.map((c, k) => (
                    <li key={k}>
                      <label className="flex cursor-pointer items-start gap-2">
                        <Checkbox
                          className="mt-1.5"
                          checked={ticks.includes(k)}
                          onCheckedChange={(on) => {
                            setSaved(false);
                            setTicks((t) => (on === true ? [...t, k] : t.filter((x) => x !== k)));
                          }}
                        />
                        <Tex src={c} inline />
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
              <textarea
                dir="rtl"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="הערה לעצמי (לא חובה): איפה נתקעתי, מה לזכור"
                className="w-full rounded-xl border border-rule bg-surface p-3 text-sm"
              />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-ink-soft">הציון שלי לסעיף:</span>
                {GRADES.map((g) => (
                  <Toggle variant="chip" key={g.key} pressed={grade === g.key} disabled={pending} onPressedChange={() => save(g.key)}>
                    {g.label}
                  </Toggle>
                ))}
                {saved && <span className="text-xs text-ok">נשמר{grade !== "full" ? " · נוסף לנקודות התקיעה" : ""}</span>}
              </div>
            </div>
          )}
        </>
      )}
      {err && <p className="text-bad">{err}</p>}
    </section>
  );
}
