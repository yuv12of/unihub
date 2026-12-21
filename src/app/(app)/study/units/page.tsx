import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getCourses } from "@/lib/userdata";
import { getUnits, type UnitCard } from "@/lib/unitPracticeData";

const STATE: Record<UnitCard["state"], string> = {
  new: "עוד לא התחלת",
  knowledge: "בדיקת ידע",
  questions: "שאלות",
  mastered: "שולט ✓",
};

export default function UnitsPage({ searchParams }: PageProps<"/study/units">) {
  return (
    <>
      <Link href="/study" className="text-sm text-ink-soft hover:text-ink">
        → תרגול
      </Link>
      <h1 className="mt-1 font-display text-4xl">תרגול לפי יחידות</h1>
      <p className="mt-2 max-w-2xl text-ink-soft">
        בכל יחידה: בדיקת ידע (80% פותח את השאלות), שאלות בסגנון ממ״ן ומבחן עם נקודות ביקורת בדרך, ואז פתרון מלא, ציון עצמי ובדיקה בלילה.
        הסדר מומלץ, לא מחייב.
      </p>
      <Suspense fallback={<div className="mt-8 h-60 max-w-3xl animate-pulse rounded-xl bg-rule/60" aria-hidden />}>
        <Units searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Units({ searchParams }: Pick<PageProps<"/study/units">, "searchParams">) {
  await connection();
  const [sp, mine] = await Promise.all([searchParams, getCourses()]);
  const want = typeof sp.course === "string" ? sp.course : null;
  const courses = want ? mine.filter((c) => c.code === want) : mine;
  const lists = await Promise.all(courses.map(async (c) => ({ c, units: await getUnits(c.code) })));
  const withUnits = lists.filter((l) => l.units.length);
  if (!withUnits.length) {
    return <p className="mt-8 text-ink-soft">עוד אין יחידות תרגול {want ? "לקורס הזה" : "לקורסים שלך"}. כרגע יש לאינפי 1 (20474).</p>;
  }
  return (
    <div className="mt-8 space-y-10">
      {withUnits.map(({ c, units }) => (
        <section key={c.code}>
          <h2 className="section-title">
            {c.name} <span className="text-base text-ink-soft">{c.code}</span>
          </h2>
          <ul className="mt-4 grid max-w-4xl gap-3 sm:grid-cols-2">
            {units.map((u) => (
              <li key={u.id}>
                <Link
                  href={`/study/units/${u.id}`}
                  className={`block rounded-xl border p-4 hover:border-ink ${u.next ? "border-ink" : "border-rule"} ${u.state === "mastered" ? "opacity-75" : ""}`}
                >
                  <div className="flex items-center gap-2 text-xs text-ink-soft">
                    <span>יחידה {u.unit}</span>
                    {u.next && <span className="rounded-full bg-primary px-2 py-0.5 text-on-accent">הבא בתור</span>}
                    <span className="ms-auto">{STATE[u.state]}</span>
                  </div>
                  <p className="mt-1 font-medium">{u.title}</p>
                  <div className="mt-3 flex gap-4 text-xs tabular-nums text-ink-soft">
                    <span>ידע: {u.lastPct == null ? "—" : `${u.lastPct}%`}</span>
                    <span>
                      שאלות: {u.questionsDone}/{u.questionsTotal}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
