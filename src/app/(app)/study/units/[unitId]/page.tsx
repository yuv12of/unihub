import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Tabs } from "@/components/Fold";
import { Tex } from "@/components/Tex";
import { KnowledgeCheck } from "@/components/unitPractice/KnowledgeCheck";
import { PartView } from "@/components/unitPractice/PartView";
import { ReviewPanel } from "@/components/unitPractice/ReviewPanel";
import { UnitUpload } from "@/components/unitPractice/UnitUpload";
import { getMyProfile } from "@/lib/userdata";
import { getUnit, type QuestionView } from "@/lib/unitPracticeData";
import { openCommentCount } from "@/lib/unitPractice/progress";

const GRADE_HE = { full: "מלא", partial: "חלקי", none: "לא" } as const;

export default function UnitPage({ params }: PageProps<"/study/units/[unitId]">) {
  return (
    <Suspense fallback={<div className="h-96 max-w-3xl animate-pulse rounded-xl bg-rule/60" aria-hidden />}>
      <Unit params={params} />
    </Suspense>
  );
}

function Question({ q, locked }: { q: QuestionView; locked: boolean }) {
  return (
    <article id={`q${q.n}`} className="space-y-4 rounded-2xl border border-rule p-5">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="font-display text-2xl">שאלה {q.n}</h3>
        <span className="text-sm text-ink-soft">{q.title}</span>
        <span className="ms-auto flex gap-1 text-xs text-ink-soft">
          <span className="rounded-full border border-rule px-2 py-0.5">{q.style === "exam" ? "סגנון מבחן" : "סגנון ממ״ן"}</span>
          {q.source === "followup" && <span className="rounded-full border border-ink px-2 py-0.5">המשך{q.parent_n ? ` לשאלה ${q.parent_n}` : ""}</span>}
          <span className="rounded-full border border-rule px-2 py-0.5">{"●".repeat(q.difficulty)}</span>
        </span>
      </header>
      {q.intro && <Tex src={q.intro} />}
      {q.parts.map((p) => (
        <PartView key={p.id} part={p} locked={locked} />
      ))}
    </article>
  );
}

async function Unit({ params }: Pick<PageProps<"/study/units/[unitId]">, "params">) {
  await connection();
  const { unitId } = await params;
  const [v, me] = await Promise.all([getUnit(unitId), getMyProfile()]);
  if (!v) notFound();
  const locked = !v.knowledge.passed;
  const chapterHref = v.chapterLink ? `/books/${v.chapterLink.bookId}?ch=${v.chapterLink.idx}` : null;
  const graded = v.questions.flatMap((q) => q.parts).filter((p) => p.grade).length;
  const openComments = v.questions.reduce((s, q) => s + openCommentCount(q.review?.comments ?? []), 0);

  return (
    <>
      <Link href={`/study/units?course=${v.unit.course_code}`} className="text-sm text-ink-soft hover:text-ink">
        → כל היחידות
      </Link>
      <h1 className="mt-1 font-display text-4xl">
        יחידה {v.unit.unit}: {v.unit.title}
      </h1>
      <p className="mt-2 text-sm text-ink-soft">
        ידע {v.knowledge.lastPct == null ? "—" : `${v.knowledge.lastPct}%`} · {graded} סעיפים נבדקו
        {v.state === "mastered" && " · שולט ביחידה ✓"}
      </p>
      <div className="mt-6">
        <Tabs
          id={`unit-${v.unit.id}`}
          tabs={[
            {
              key: "knowledge",
              label: v.knowledge.passed ? "ידע ✓" : "ידע",
              panel: (
                <KnowledgeCheck
                  unitId={v.unit.id}
                  items={v.items}
                  passPct={v.unit.pass_pct}
                  lastPct={v.knowledge.lastPct}
                  passed={v.knowledge.passed}
                  missed={v.knowledge.missed}
                  chapterHref={chapterHref}
                />
              ),
            },
            {
              key: "questions",
              label: "שאלות",
              panel: (
                <div className="max-w-3xl space-y-6">
                  {locked && (
                    <p className="rounded-xl border border-rule-strong p-4 text-sm">
                      אפשר לקרוא את השאלות כבר עכשיו. נקודות הביקורת והפתרונות נפתחים אחרי {v.unit.pass_pct}% בבדיקת הידע.
                    </p>
                  )}
                  <p className="text-sm text-ink-soft">
                    כותבים כל שאלה ב-Notability בפתק בשם &quot;תרגול {v.unit.course_code} יחידה {v.unit.unit} שאלה N&quot;, עוצרים בנקודות הביקורת, ורק אז רואים פתרון.
                  </p>
                  {v.questions.map((q) => (
                    <Question key={q.id} q={q} locked={locked} />
                  ))}
                </div>
              ),
            },
            {
              key: "check",
              label: "בדיקה",
              badge: openComments || undefined,
              panel: (
                <div className="max-w-3xl space-y-6">
                  {me?.is_admin && v.questions.length > 1 && (
                    <UnitUpload unitId={v.unit.id} course={v.unit.course_code} questions={v.questions.map((q) => ({ id: q.id, n: q.n, title: q.title }))} />
                  )}
                  {v.questions.map((q) => (
                    <section key={q.id} className="space-y-3 rounded-2xl border border-rule p-5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-xl">שאלה {q.n}</h3>
                        <span className="text-sm text-ink-soft">{q.title}</span>
                        <span className="ms-auto flex gap-1 text-xs">
                          {q.parts.map((p) => (
                            <span
                              key={p.id}
                              className={`rounded-full border px-2 py-0.5 ${p.grade === "full" ? "border-ok text-ok" : p.grade ? "border-bad text-bad" : "border-rule text-ink-soft"}`}
                            >
                              {p.label}: {p.grade ? GRADE_HE[p.grade] : "—"}
                            </span>
                          ))}
                        </span>
                      </div>
                      <ReviewPanel questionId={q.id} course={v.unit.course_code} unit={v.unit.unit} n={q.n} review={q.review} canRequest={!!me?.is_admin} />
                    </section>
                  ))}
                </div>
              ),
            },
          ]}
        />
      </div>
    </>
  );
}
