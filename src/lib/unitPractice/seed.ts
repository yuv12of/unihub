import type { UnitSource } from "./types";

/**
 * SQL that loads one authored unit into the practice tables. Idempotent and id-stable: rows are
 * upserted by natural keys (unit: course+unit, item: unit+position, question: unit+n,
 * part: question+label, checkpoint: part+position), and only authored rows that are no longer in
 * the file are deleted, so a re-seed after fixing a typo keeps every answer, grade and review.
 * Follow-up questions (source 'followup') are never touched.
 */
const TAG = "$q$";

function q(text: string): string {
  if (text.includes(TAG)) throw new Error(`text contains ${TAG}: ${text.slice(0, 40)}`);
  return `${TAG}${text}${TAG}`;
}
const j = (v: unknown) => `${q(JSON.stringify(v))}::jsonb`;
const num = (n: number) => String(Math.trunc(n));

export function buildSeedSql(u: UnitSource): string {
  const L: string[] = [];
  L.push("do $seed$");
  L.push("declare v_unit uuid; v_q uuid; v_p uuid;");
  L.push("begin");
  L.push(
    `insert into public.practice_units (course_code, unit, title, chapter_match, pass_pct, position) values (${q(u.course)}, ${num(u.unit)}, ${q(u.title)}, ${q(u.chapter_match)}, ${num(u.pass_pct ?? 80)}, ${num(u.unit)})`,
  );
  L.push("  on conflict (course_code, unit) do update set title = excluded.title, chapter_match = excluded.chapter_match, pass_pct = excluded.pass_pct, position = excluded.position");
  L.push("  returning id into v_unit;");

  u.items.forEach((it, k) => {
    L.push(
      `insert into public.knowledge_items (unit_id, position, kind, prompt, options, answer, explanation, ref) values (v_unit, ${k}, ${q(it.kind)}, ${q(it.prompt)}, ${it.options ? j(it.options) : "null"}, ${j(it.answer)}, ${q(it.explanation)}, ${it.ref ? q(it.ref) : "null"})`,
    );
    L.push("  on conflict (unit_id, position) do update set kind = excluded.kind, prompt = excluded.prompt, options = excluded.options, answer = excluded.answer, explanation = excluded.explanation, ref = excluded.ref;");
  });
  L.push(`delete from public.knowledge_items where unit_id = v_unit and position >= ${u.items.length};`);

  for (const qu of u.questions) {
    L.push(
      `insert into public.practice_questions (unit_id, n, style, title, intro, difficulty, source) values (v_unit, ${num(qu.n)}, ${q(qu.style)}, ${q(qu.title)}, ${q(qu.intro)}, ${num(qu.difficulty)}, 'authored')`,
    );
    L.push("  on conflict (unit_id, n) do update set style = excluded.style, title = excluded.title, intro = excluded.intro, difficulty = excluded.difficulty, source = 'authored', parent_id = null");
    L.push("  returning id into v_q;");
    qu.parts.forEach((p, pk) => {
      L.push(
        `insert into public.practice_parts (question_id, label, position, prompt, solution, checklist, points) values (v_q, ${q(p.label)}, ${pk}, ${q(p.prompt)}, ${q(p.solution)}, ${j(p.checklist)}, ${num(p.points)})`,
      );
      L.push("  on conflict (question_id, label) do update set position = excluded.position, prompt = excluded.prompt, solution = excluded.solution, checklist = excluded.checklist, points = excluded.points");
      L.push("  returning id into v_p;");
      p.checkpoints.forEach((c, ck) => {
        L.push(
          `insert into public.practice_checkpoints (part_id, position, prompt, options, answer, explanation, nudge) values (v_p, ${ck}, ${q(c.prompt)}, ${j(c.options)}, ${num(c.answer)}, ${q(c.explanation)}, ${q(c.nudge)})`,
        );
        L.push("  on conflict (part_id, position) do update set prompt = excluded.prompt, options = excluded.options, answer = excluded.answer, explanation = excluded.explanation, nudge = excluded.nudge;");
      });
      L.push(`delete from public.practice_checkpoints where part_id = v_p and position >= ${p.checkpoints.length};`);
    });
    const labels = qu.parts.map((p) => q(p.label)).join(", ");
    L.push(`delete from public.practice_parts where question_id = v_q and label <> all (array[${labels}]::text[]);`);
  }
  const ns = u.questions.map((x) => num(x.n)).join(", ");
  L.push(`delete from public.practice_questions where unit_id = v_unit and source = 'authored' and n <> all (array[${ns}]::int[]);`);
  L.push("end");
  L.push("$seed$;");
  return L.join("\n");
}
