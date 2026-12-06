# Unit practice for Infi 1 (20474): exam-style questions, one unit at a time

Date: 6.12.2026. Status: for the owner's approval.

## Why

Flashcards and the 5 short chapter questions in /study don't prepare for what the ממ"ן and the exam actually ask:
multi-part proofs and calculations. The owner wants to practise each unit with real exam-style questions, one unit at
a time, and to be sure the unit's knowledge (definitions, theorems, standard methods) is solid before moving on.
Infi 1 first; other courses later on the same machinery.

## Goals

- A page per unit with three stages: knowledge check → exam-style questions → check & review.
- Knowledge check gates the questions: ≥ 80% unlocks them. Missed items come back next time.
- Questions look like ממ"ן/exam questions: numbered, parts א/ב/ג, proofs and computations, proper math typesetting.
- Inside a question, multiple-choice **checkpoints** at the steps where people go wrong (which theorem, which N,
  what to show first). Wrong pick → short explanation + nudge, never the answer.
- The solution is written by hand in Notability. Two checks: **instant self-check** (worked solution + full-marks
  checklist, self-grade each part) and **overnight review** by the 05:25 task.
- Weak spots feed back: stuck points (planner weighting) and follow-up questions written overnight.
- Units 1–3 written now (owner has read them); start on unit 1.
- Unit order is **suggested, not enforced** (owner's decision): every unit stays open; the list highlights the
  first unit not yet mastered as "הבא בתור", so a ממ"ן on a later unit is never blocked.

## Non-goals

- No live grading of proofs on the site (no AI key).
- Not replacing /study cards, chapter questions or /study/drills.
- No timed mock exams (exists separately, /courses/[code]/mock).
- No copying of real ממ"ן or past-exam questions: the bank is original, in their style.

## Anti-goals (would make this a failure even if it works)

- Questions that are really recall cards in disguise (one-line answers).
- Solutions that are shown before the owner commits to an attempt.
- A gate that can be passed by guessing: knowledge items must not be all 4-option MCQ.
- Math that renders scrambled (RTL/LTR mixups) — unusable for proofs.

## Constraints

- Next 16.4.6 (read `node_modules/next/dist/docs/` before writing routes), Supabase with owner RLS, server actions
  through `guard.ts action()`.
- No Claude API key. All question content is written by Claude in sessions or by the 05:25 scheduled task, via SQL.
- The 05:25 task can't reach the storage host (proof review failed 1.12 for this reason). It *can* read `notes`
  (Notability notes synced with OCR `text_content`) through `execute_sql`.
- Phone and iPad must work (owner reads on phone, writes on iPad).

## Approaches considered

- **A. Questions as typed files in the repo.** Reviewed in PRs, testable, but every new question needs a merge and the
  nightly task can't add follow-ups. Rejected.
- **B. Questions in the database (chosen by the owner).** Units 1–3 inserted now; later units and follow-ups added by
  Claude/the 05:25 task without a deploy. The authored source is also kept as JSON in the repo for review and tests.
- **C. Typeset PDF sheets, site tracks progress only.** Looks most like a ממ"ן but checkpoints and phone reading are
  poor, and it can't adapt. Rejected.

Applies to all: add **KaTeX** for math, since `MathText` can't show fractions/sums/sup/ε-δ.

## Design

### Data (migration 0047_unit_practice.sql; owner RLS, one policy per table; content tables readable by owner)

- `practice_units` — `id`, `course_code`, `unit` (int), `title`, `chapter_match` (regex to book chapters, for
  "read again" links), `pass_pct` (default 80), `position`.
- `knowledge_items` — `id`, `unit_id`, `kind` (`mcq` | `truefalse` | `recall`), `prompt` (Markdown+TeX),
  `options` jsonb (mcq), `answer` (index, bool, or model text for recall), `explanation`, `ref` (statement number in
  the book, e.g. "משפט 3.18"), `position`.
  - `recall`: "write the definition of …" → owner writes it in his head/on paper, reveals, self-marks ✓/✗.
  - Each unit's check: 8–12 items, at most half `mcq`; at least 3 `recall` (anti-guessing).
- `practice_questions` — `id`, `unit_id`, `n`, `style` (`maman` | `exam`), `title`, `intro` (Markdown+TeX),
  `difficulty` 1–3, `parent_id` (null, or the question a follow-up was written for), `source`
  (`authored` | `followup`), `position`.
- `practice_parts` — `id`, `question_id`, `label` (א, ב, ג), `prompt`, `solution` (worked, Markdown+TeX),
  `checklist` jsonb (string[]: what a full-marks answer must contain), `points`.
- `practice_checkpoints` — `id`, `part_id`, `position`, `prompt`, `options` jsonb, `answer` (index),
  `explanation` (why), `nudge` (shown on a wrong pick).
- `unit_attempts` (per user) — knowledge answers: `item_id`, `correct`, `created_at`. Pass = latest check run ≥
  pass_pct; a run = all items answered in one sitting (`run_id`).
- `part_grades` (per user) — `part_id`, `grade` (`full` | `partial` | `none`), `checklist_ticks` int[],
  `note`, `created_at`; checkpoint picks recorded in `checkpoint_picks` (`checkpoint_id`, `option`, `correct`).
- `practice_reviews` (per user) — `id`, `question_id`, `note_name` (the Notability note to read), `note_id`
  (filled by the task when found), optional `solution_path`/`solution_url` (uploaded PDF), `status`
  (pending/done/failed), `summary`, `error`, times. Comments in `practice_review_comments`: `part_label`,
  `tag` (gap/notation/citation/slip/ok/wrong), `comment`, `fix` (the corrected step: allowed here, it's practice),
  `resolved`.

### Pages

- `/study/units` — courses → units list with each unit's state: locked-by-nothing / knowledge ✓ x/y /
  questions graded k/n / mastered. Link from /study header and from the course page "chapters" tab.
- `/study/units/[unitId]` — three stages as tabs, remembering where you are:
  1. **ידע** — one item at a time; MCQ/true-false checked instantly with explanation; recall → reveal → ✓/✗.
     Ends with score; ≥ pass → questions unlock. Items missed in the last run are asked first next time.
     "Read again" links to the chapter (`chapter_match`) and the statement in the definitions booklet.
  2. **שאלות** — list of questions; a question page shows intro + parts. Each part: prompt, its checkpoints
     inline (answer before moving on; the part's solution stays hidden until all its checkpoints are answered and
     "פתרתי / ניסיתי" is pressed).
  3. **בדיקה** — per part: worked solution + checklist to tick, then grade full/partial/none. Button
     "לבדיקה הלילה": creates a `practice_reviews` row with the expected note name
     `תרגול 20474 יחידה <u> שאלה <n>` (copy button for the name), optional PDF upload. Review comments show
     here next day, each tickable.
- Mastered unit = knowledge passed + every authored question's parts graded `full` (latest grade) + no open
  review comments. A part graded partial/none → stuck point with the part's topic (existing `stuck_points`).

### Overnight (new step 8 for the 05:25 task, text in docs/scheduled-tasks.md; owner approves the edit)

1. Pending `practice_reviews`: find the note by name in `notes` (modified after the request − 1 day). Read
   `text_content`; if `solution_url` is set and downloadable, prefer the PDF images. No note yet → leave pending
   (retry up to 3 days, then failed with a reason).
2. Compare with the part's `solution` and `checklist`; write comments per part (may include the fix) + summary;
   notification.
3. Follow-ups: for each part with grade partial/none or a review comment tagged gap/wrong in the last day, write one
   new `practice_questions` row (`source` followup, `parent_id`) targeting the same idea, with parts, solution,
   checklist and 1–2 checkpoints. Max 2 per night.

### Math

KaTeX (npm `katex`, CSS imported once). One `Tex` component: Markdown-lite (paragraphs, **bold**, lists) with
`$…$` inline and `$$…$$` display; math always `dir=ltr`, text `dir=rtl`. Server-rendered with
`katex.renderToString`, so no client JS for math.

### Content (written in this session)

Units 1–3, original questions in ממ"ן/exam style, Hebrew, the book's notation and statement numbering:
- per unit: 10–12 knowledge items, 4–5 questions (mostly 2–3 parts), 1–3 checkpoints per part.
- Source kept as `content/practice/20474/unit-<n>.json`; `scripts/practice-seed.mjs` turns it into SQL;
  a test validates the JSON (answer indexes in range, every part has solution + checklist, TeX parses with KaTeX).

## Left to the builder

Component structure, exact styling (existing tokens/.btn/.chip), how tabs remember state, seed script details,
whether picks are saved per click or per part.

## Calls I made (owner can overturn)

- Knowledge check counts the latest full run, not cumulative.
- Solution hidden until all checkpoints of the part are answered and an attempt is declared.
- Review reads the Notability note by a fixed name (works today); PDF upload optional until the network setting is
  fixed.
- Max 2 follow-up questions per night.
- Mastery requires `full` on every authored question (follow-ups optional).
- Content tables (units, items, questions) are readable by every approved user, since the questions are original;
  progress and reviews are per user; the overnight review and follow-ups run for the owner only (like hints).
- OCR text of handwritten math is rough; the review says so in its summary when it had to rely on it, and asks for
  the PDF upload when a part can't be read.
