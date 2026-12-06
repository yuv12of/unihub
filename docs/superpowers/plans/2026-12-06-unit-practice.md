# Unit Practice (Infi 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A unit-by-unit practice page for 20474: gated knowledge check → exam-style questions with in-question checkpoints → self-check + overnight review.

**Architecture:** Content (units, knowledge items, questions, parts, checkpoints) lives in Supabase tables, authored as JSON in `content/practice/<course>/unit-<n>.json` and turned into SQL by a seed script. Pure progress logic in `src/lib/unitPractice/`, reads in `src/lib/unitPracticeData.ts`, writes in `src/app/unitPracticeActions.ts` (through `guard.ts action()`). Pages under `/study/units`. Math rendered server-side with KaTeX.

**Tech Stack:** Next 16.4.6 (App Router; read `node_modules/next/dist/docs/` first), React 19, Supabase, Tailwind 4, vitest, KaTeX.

**Spec:** `docs/superpowers/specs/2026-12-06-unit-practice-design.md`

## Global Constraints

- Knowledge pass mark: `pass_pct` default **80**; counts the **latest complete run** only.
- Per unit: **10–12** knowledge items, **at most half `mcq`**, **at least 3 `recall`**; **4–5** authored questions; **1–3** checkpoints per part.
- Unit order is suggested, never enforced: no unit is locked. The first unit not mastered is labelled **"הבא בתור"**.
- Part solution hidden until every checkpoint of the part is answered **and** "ניסיתי" is pressed.
- Mastered = knowledge passed + latest grade `full` on every part of every `source='authored'` question + no unresolved review comments.
- Grade `partial`/`none` → one `stuck_points` row, topic `"<unit title> · שאלה <n><label>"`, course 20474.
- Review note name: exactly `תרגול <course> יחידה <unit> שאלה <n>`.
- Content tables: select for `authenticated` (using true); user tables: owner RLS, **one policy per table, one `execute_sql`/migration statement per policy** (live DB cancels combined drop+create).
- Overnight review and follow-ups: owner only (`ffc91068-ed7d-45bf-8f81-73f67d0f6cfd`), max **2** follow-ups per night.
- Math: `$…$` inline, `$$…$$` display, always `dir="ltr"`; surrounding text `dir="rtl"`. All copy Hebrew.
- Questions are original — never copied from real ממ"נים / past exams.

## Review Focus

1. Hebrew sentence with inline `$a_n$` and punctuation right after the math (`$\varepsilon$.`) — expect the period on the correct (left, RTL) side and math not reversed. Test in Task 2.
2. Re-grading a part (none → full a day later) — expect the latest grade to count for mastery and no new stuck point on `full`. Test in Task 4.
3. Knowledge run abandoned halfway, then reopened — expect it not to count as a run, and the previous complete run's score to stand. Test in Task 4.
4. Review requested before the Notability note syncs — expect `pending` shown as "מחכה לפתק" and not `failed`. Covered by step 8 text (Task 8) + UI state test in Task 4 (`reviewLabel`).
5. Follow-up questions in the list — expect them shown with a "המשך" badge and not blocking mastery. Test in Task 4.

---

### Task 1: Content types, validator, KaTeX

**Files:**
- Create: `src/lib/unitPractice/types.ts`, `src/lib/unitPractice/validate.ts`
- Test: `tests/unitPracticeValidate.test.ts`
- Modify: `package.json` (add `katex`, `@types/katex`)

**Interfaces:**
- Produces:
  - `type KnowledgeItem = { kind: "mcq"|"truefalse"|"recall"; prompt: string; options?: string[]; answer: number|boolean|string; explanation: string; ref?: string }`
  - `type Checkpoint = { prompt: string; options: string[]; answer: number; explanation: string; nudge: string }`
  - `type Part = { label: string; prompt: string; solution: string; checklist: string[]; points: number; checkpoints: Checkpoint[] }`
  - `type Question = { n: number; style: "maman"|"exam"; title: string; intro: string; difficulty: 1|2|3; parts: Part[] }`
  - `type UnitSource = { course: string; unit: number; title: string; chapter_match: string; pass_pct?: number; items: KnowledgeItem[]; questions: Question[] }`
  - `validateUnit(u: UnitSource): string[]` — list of Hebrew-free English error strings, empty when valid.
  - `texErrors(text: string): string[]` — each `$…$`/`$$…$$` run passed to `katex.renderToString(…, { throwOnError: true })`.

- [ ] **Step 1: Write failing tests** — `validateUnit` returns `[]` for a minimal valid fixture (10 items: 4 mcq, 3 recall, 3 truefalse; 4 questions); returns an error containing `"mcq"` when 6/10 are mcq; `"recall"` when only 2 recall; `"answer index"` when a checkpoint answer is 4 with 4 options; `"checklist"` when a part's checklist is empty; `"tex"` when a prompt contains `$\frac{1}{$`; `"unbalanced"` when a text has an odd number of `$`.
- [ ] **Step 2:** `npx vitest run tests/unitPracticeValidate.test.ts` → FAIL (module not found).
- [ ] **Step 3:** `npm i katex @types/katex`; implement the types and both functions.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(practice): unit content types and validator`.

### Task 2: Math rendering component

**Files:**
- Create: `src/lib/unitPractice/texRuns.ts`, `src/components/Tex.tsx`
- Modify: `src/app/globals.css` (import `katex/dist/katex.min.css`; `.tex-block{direction:rtl}` `.tex-math{direction:ltr;unicode-bidi:isolate}`)
- Test: `tests/texRuns.test.ts`

**Interfaces:**
- Produces:
  - `type TexRun = { kind: "text"; text: string } | { kind: "math"; tex: string; display: boolean }`
  - `type TexBlock = { kind: "p"; runs: TexRun[] } | { kind: "li"; ordered: boolean; runs: TexRun[] } | { kind: "display"; tex: string }`
  - `parseTex(src: string): TexBlock[]` — blank line = new paragraph; lines starting `- ` / `1. ` = list items; `**x**` kept inside text runs (rendered as `<strong>`); `\$` is a literal dollar.
  - `<Tex src={string} className?={string} />` — server component, KaTeX `renderToString` with `throwOnError:false`; math in `<bdi class="tex-math">`.

- [ ] **Step 1: Failing tests** — `parseTex("יהי $a_n$ סדרה.")` → one `p` with runs `[text "יהי ", math "a_n", text " סדרה."]`; `parseTex("א\n\n$$\\sum_{k=1}^n k$$")` → `[p, display]`; `"- ראשון\n- שני"` → two `li` with `ordered:false`; `"עולה \\$5"` → single text run `"עולה $5"`; `"$\\varepsilon$."` → math then text `"."`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `parseTex` and `Tex`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(practice): Tex component with KaTeX`.

### Task 3: Migration 0047 and seed script

**Files:**
- Create: `supabase/migrations/0047_unit_practice.sql`, `src/lib/unitPractice/seed.ts`, `scripts/practice-seed.mjs`
- Modify: `docs/PLAN.md` (entry "UNIT PRACTICE (0047)")
- Test: `tests/practiceSeed.test.ts`

**Interfaces:**
- Produces tables (all `id uuid pk default gen_random_uuid()` unless noted):
  - `practice_units(course_code text check 5 digits, unit int, title, chapter_match, pass_pct int default 80, position int, unique(course_code, unit))`
  - `knowledge_items(unit_id fk cascade, kind check in (mcq,truefalse,recall), prompt, options jsonb, answer jsonb, explanation, ref, position)`
  - `practice_questions(unit_id fk, n int, style check in (maman,exam), title, intro, difficulty int 1–3, parent_id fk null, source check in (authored,followup) default authored, created_at, unique(unit_id, n))`
  - `practice_parts(question_id fk cascade, label, prompt, solution, checklist jsonb, points int, position)`
  - `practice_checkpoints(part_id fk cascade, position, prompt, options jsonb, answer int, explanation, nudge)`
  - per user (`user_id default auth.uid()`, owner policy): `knowledge_answers(item_id, run_id uuid, correct bool, created_at)`, `knowledge_runs(id, unit_id, total int, correct int, completed_at null)`, `checkpoint_picks(checkpoint_id, option int, correct bool, created_at)`, `part_attempts(part_id, attempted_at)` (unique user+part), `part_grades(part_id, grade check in (full,partial,none), checklist_ticks int[], note, created_at)`, `practice_reviews(question_id, note_name, note_id fk notes null, solution_path, solution_url, status check pending/done/failed default pending, summary, error, requested_at, done_at)`, `practice_review_comments(review_id fk cascade, position, part_label, tag check in (gap,notation,citation,slip,ok,wrong), comment, fix, resolved bool default false)`.
- `node scripts/practice-seed.mjs content/practice/20474/unit-1.json` → prints idempotent SQL to stdout: upsert unit on `(course_code, unit)`, delete its `authored` questions and items, re-insert (follow-ups untouched). Exits 1 with the `validateUnit` errors if invalid.
- `buildSeedSql(u: UnitSource): string` exported from `src/lib/unitPractice/seed.ts`. The script loads it (and `validateUnit`) with jiti, the same way `scripts/test.mjs` does. Text quoted with `$q$…$q$` dollar quoting; throws if a text contains `$q$`.

- [ ] **Step 1: Failing test** — `buildSeedSql(fixture)` contains `on conflict (course_code, unit)`, contains `delete from practice_questions where unit_id = … and source = 'authored'`, contains each part's label, and throws on a prompt containing `$q$`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Write the migration (idempotent, `do $$ … if not exists (pg_policies) …` per policy, like 0045) and the seed lib/script.
- [ ] **Step 4:** Run → PASS; `npm test` all green.
- [ ] **Step 5:** Apply 0047 to the live project with `apply_migration` (name `0047_unit_practice`); if cancelled, run each policy as its own `execute_sql`. Check: `select count(*) from pg_policies where tablename like 'practice_%' or tablename like 'knowledge_%' or tablename in ('checkpoint_picks','part_attempts','part_grades')` = 12.
- [ ] **Step 6:** Commit `feat(practice): 0047 tables and seed script`.

### Task 4: Progress logic

**Files:**
- Create: `src/lib/unitPractice/progress.ts`
- Test: `tests/unitPracticeProgress.test.ts`

**Interfaces:**
- Produces:
  - `type Grade = "full"|"partial"|"none"`
  - `knowledgeStatus(runs: {total:number; correct:number; completed_at:string|null}[], passPct: number): { passed: boolean; lastPct: number|null }` — latest *completed* run.
  - `orderItems<T extends {id:string}>(items: T[], missedLastRun: Set<string>): T[]` — missed first, then original order.
  - `latestGrades(grades: {part_id:string; grade:Grade; created_at:string}[]): Map<string, Grade>`
  - `unitState(input: { passed: boolean; authoredPartIds: string[]; grades: Map<string,Grade>; openComments: number }): "new"|"knowledge"|"questions"|"mastered"`
  - `nextUnitId(units: {id:string; position:number; state: ReturnType<typeof unitState>}[]): string|null`
  - `solutionVisible(checkpointIds: string[], picked: Set<string>, attempted: boolean): boolean`
  - `stuckTopic(unitTitle: string, n: number, label: string): string` → `"<title> · שאלה <n><label>"`
  - `reviewLabel(r: {status:"pending"|"done"|"failed"; note_id:string|null}): "מחכה לפתק"|"בבדיקה הלילה"|"נבדק"|"נכשל"`

- [ ] **Step 1: Failing tests** — include the Review Focus cases: grades none(day1) then full(day2) → mastered when other conditions hold; an incomplete run (completed_at null) after a 9/10 completed run → `passed true, lastPct 90`; 7/10 → not passed; follow-up part ids not in `authoredPartIds` with grade `none` → still `mastered`; `openComments 1` → `questions`; `solutionVisible(["a","b"], {"a"}, true)` false, with both picked and attempted true; `nextUnitId` skips mastered units; `reviewLabel({status:"pending", note_id:null})` = `"מחכה לפתק"`, with note_id = `"בבדיקה הלילה"`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(practice): unit progress logic`.

### Task 5: Data reads and actions

**Files:**
- Create: `src/lib/unitPracticeData.ts`, `src/app/unitPracticeActions.ts`
- Modify: `src/app/act.ts` (wrap the new actions with `w(...)`)

**Interfaces:**
- Consumes: Task 4 functions; `action`, `must` from `@/app/guard`.
- Produces:
  - `getUnits(course: string): Promise<UnitCard[]>` — `UnitCard = { id; unit; title; state; lastPct; questionsDone; questionsTotal; next: boolean }`
  - `getUnit(unitId: string): Promise<UnitView|null>` — unit, ordered items, questions (authored then follow-ups) with parts/checkpoints, the user's picks, attempts, latest grades, reviews + comments. Solutions of parts where `solutionVisible` is false are **stripped server-side** (replace `solution`/`checklist` with null).
  - actions: `startKnowledgeRun(unitId) → {runId}`; `answerKnowledge(runId, itemId, correct: boolean)` (completes the run, filling `completed_at/total/correct`, when every item of the unit has an answer in the run); `pickCheckpoint(checkpointId, option) → {correct, explanation, nudge?}` (correctness computed on the server); `markAttempted(partId) → {solution, checklist}`; `gradePart(partId, grade, ticks: number[], note?)` (adds the stuck point on partial/none via the same insert as `addStuck`); `requestReview(questionId) → {noteName}`; `resolveReviewComment(id, resolved)`.

- [ ] **Step 1:** Implement reads and actions; all writes `must(...)`; `requestReview` refuses when a `pending` review exists for the question.
- [ ] **Step 2:** `npx tsc --noEmit` → no errors; `npm test` → green.
- [ ] **Step 3:** Commit `feat(practice): unit practice data and actions`.

### Task 6: Pages and components

**Files:**
- Create: `src/app/(app)/study/units/page.tsx`, `src/app/(app)/study/units/[unitId]/page.tsx`, `src/components/unitPractice/UnitList.tsx`, `KnowledgeCheck.tsx`, `QuestionView.tsx`, `PartView.tsx`, `CheckpointView.tsx`, `SelfCheck.tsx`, `ReviewPanel.tsx`
- Modify: `src/app/(app)/study/page.tsx` (link "תרגול לפי יחידות" under the title), course page chapters tab (link to `/study/units?course=<code>`)

**Interfaces:**
- Consumes: Task 5 reads/actions (through `@/app/act`), `<Tex>`.

Behaviour (from the spec): list page = cards per unit with state, `lastPct`, `k/n`, "הבא בתור" on `next`. Unit page = tabs ידע / שאלות / בדיקה via `#hash` (existing `Tabs` from `components/Fold.tsx`). Knowledge: one item at a time; recall = "הצג תשובה" then ✓/✗; end screen with score and "פתח שאלות" when passed, "לקרוא שוב" links (chapter by `chapter_match`). Question: parts in order, checkpoints inline, "ניסיתי" button enabled when all checkpoints answered; then the part's solution + checklist + grade buttons appear in place and in the בדיקה tab. Review panel: copy-able note name, status via `reviewLabel`, comments with tags, `fix` under each, tick to resolve. Follow-ups badge "המשך". Phone: single column, checkpoint options as full-width buttons.

- [ ] **Step 1:** Build pages/components; follow existing tokens (`.btn`, `.chip`, `section-title`).
- [ ] **Step 2:** `npm run build` → succeeds.
- [ ] **Step 3:** `npm run dev`, open `/study/units` and a unit in the browser on a seeded unit (Task 7 fixture or unit 1) at desktop and 390px width; screenshot both; check math direction on a Hebrew sentence with inline math.
- [ ] **Step 4:** Commit `feat(practice): unit practice pages`.

### Task 7: Content — units 1, 2, 3

**Files:**
- Create: `content/practice/20474/unit-1.json`, `unit-2.json`, `unit-3.json`
- Test: `tests/practiceContent.test.ts` (every file in `content/practice/**` passes `validateUnit` and `texErrors`)

Coverage (book's notation and statement numbers from the definitions booklet, `lib/statements.ts`):
- Unit 1 (real numbers): field/order axioms consequences, absolute value & triangle inequality, induction, Bernoulli, rationals/irrationals density, √2 irrational style proofs, inequalities.
- Unit 2 (sequences, limits, limits in the wide sense): ε-N proofs, arithmetic of limits, squeeze, $a_n^{1/n}$/ratio-type limits, limits to ±∞, counterexamples.
- Unit 3 (bounded sets, monotone sequences, partial limits): sup/inf proofs, sup of sets built from others, monotone convergence + recursive sequences, $e$, Bolzano–Weierstrass, partial limits, limsup/liminf, Cauchy.
Each: 10–12 items (≤ half mcq, ≥ 3 recall), 4–5 questions (≥ 2 `exam`, ≥ 2 `maman`), each part with a full worked solution, 3–6 checklist lines, 1–3 checkpoints at the usual failure points.

- [ ] **Step 1:** Write the content test → fails (no files).
- [ ] **Step 2:** Write unit 1; run test → passes for unit 1. Verify every solution mathematically by re-deriving it.
- [ ] **Step 3:** Same for units 2 and 3.
- [ ] **Step 4:** Seed live: `node scripts/practice-seed.mjs content/practice/20474/unit-<n>.json` → `execute_sql` for each; check counts per unit with SQL.
- [ ] **Step 5:** Commit `content(practice): Infi 1 units 1–3`.

### Task 8: Overnight step 8 for the 05:25 task

**Files:**
- Modify: `docs/scheduled-tasks.md` (new section "Practice review and follow-ups (step 8)")

Prompt text (owner only): (1) pending `practice_reviews` → find `notes` with `name = note_name` (trim, ignore case) modified after `requested_at - 1 day`; set `note_id`; no note after 3 days → `failed`, error `"לא נמצא פתק בשם …"`; (2) read `text_content` (PDF from `solution_url` if set and reachable), compare with each part's `solution` + `checklist`, write comments (tags incl. `wrong`, `fix` allowed — practice, not a live assignment) + summary noting OCR reliance; `status done`; notification kind `practice_review`, url `/study/units/<unit_id>#check`; (3) follow-ups: parts graded partial/none or with gap/wrong comments in the last 24 h → up to 2 new questions (`source followup`, `parent_id`, next `n`), same JSON shape rules as Task 7; (4) report line `"תרגול יחידות: R בדיקות, F שאלות המשך"`.

- [ ] **Step 1:** Write the section.
- [ ] **Step 2:** Ask the owner before editing the live task `trig_01D196ZFdNdjMGTezSj9FyPx` (standing rule); on yes, append the step with `update_trigger`.
- [ ] **Step 3:** Commit `docs: practice review step for the 05:25 task`.

### Task 9: Verify and ship

- [ ] **Step 1:** `npm test`, `npm run lint`, `npm run build` → all pass.
- [ ] **Step 2:** In the browser on the Vercel preview: run unit 1 knowledge check to the end, answer a checkpoint wrong and right, mark attempted, grade a part `partial` → stuck point appears; request review → note name shown, status "מחכה לפתק".
- [ ] **Step 3:** Push branch `unit-practice`, open PR (owner merges); update `claude/STUDY-TOOLS.md` in the project with a short section.
