"use client";

import { IconTip } from "@/components/IconTip";
import { Disclosure } from "@/components/Disclosure";
import { Chevron } from "@/components/Icon";
import { useState, useTransition } from "react";
import { addCourse, removeCourse, updateCourseLook } from "@/app/act";
import { PALETTE } from "@/lib/semester";
import { useConfirm } from "@/components/ui/confirm";

export function AddCourse({ semester }: { semester: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      action={(fd) =>
        start(async () => {
          setMsg(null);
          try {
            const name = await addCourse(String(fd.get("code") ?? ""));
            setMsg({ ok: true, text: `נוסף: ${name}` });
          } catch (e) {
            setMsg({ ok: false, text: e instanceof Error ? e.message : "לא הצליח" });
          }
        })
      }
      className="flex flex-wrap items-center gap-2"
    >
      <label className="text-sm text-ink-soft" htmlFor="course-code">
        הוספת קורס ({semester})
      </label>
      <input
        id="course-code"
        name="code"
        inputMode="numeric"
        pattern="\d{5}"
        maxLength={5}
        required
        placeholder="מספר קורס, למשל 20441"
        aria-label="מספר קורס (5 ספרות)"
        className="w-56 max-w-full rounded-lg border border-rule-strong bg-surface px-3 py-2 tabular-nums"
      />
      <button disabled={pending} className="btn-primary">
        {pending ? "טוען…" : "הוספה"}
      </button>
      {msg && <span className={`text-sm ${msg.ok ? "" : "text-red-700"}`}>{msg.text}</span>}
    </form>
  );
}

/** Short name, colour and removal, tucked away at the bottom of a course card. */
export function CourseLook({ code, short, color }: { code: string; short: string; color: string }) {
  const confirm = useConfirm();
  const [pending, start] = useTransition();
  const [name, setName] = useState(short);
  return (
    <Disclosure className="mt-3" summaryClassName="flex min-h-10 items-center gap-2 text-ink" summary={<>
        שם קצר וצבע
        <Chevron />
      </>}>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== short && start(() => updateCourseLook(code, { short: name }))}
          maxLength={24}
          className="w-36 rounded-md border border-rule-strong bg-surface px-2 py-1.5 text-ink"
          aria-label="שם קצר"
        />
        <span className="flex gap-1.5">
          {Object.entries(PALETTE).map(([key, p]) => (
            <IconTip key={key} label={p.label}><button
             
              type="button"
              disabled={pending}
              onClick={() => start(() => updateCourseLook(code, { color: key }))}
              aria-pressed={key === color}
              className={`size-8 rounded-full ${key === color ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`}
              style={{ background: p.css }}
              aria-label={p.label}
             
            /></IconTip>
          ))}
        </span>
        <button
          type="button"
          disabled={pending}
          onClick={async () => (await confirm({ title: "להסיר את הקורס?", body: "ההתקדמות במטלות נשמרת אם תוסיפו אותו שוב.", confirm: "הסרה", destructive: true })) && start(() => removeCourse(code))}
          className="btn-ghost ms-auto"
        >
          הסרת הקורס
        </button>
      </div>
    </Disclosure>
  );
}

