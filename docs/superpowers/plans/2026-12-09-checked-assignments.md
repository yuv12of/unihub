# Checked Assignments (tutor notes per question) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a ממ"ן is checked, Unihub pings the phone, takes the tutor's checked PDF in with one tap (bookmark or Shortcut), reads it overnight into per-question notes, and turns each mistake into a stuck point and an exam-review line.

**Architecture:** The grading mail (already parsed in `lib/mailRules.ts` §3) opens a `checked_assignments` row through a token RPC and pushes. The file arrives through either the OU-side bookmarklet → `/checked/receive` (postMessage handoff, then the signed upload used everywhere else) or the Shortcut endpoint `/api/share/checked`; both end in one server helper `attachChecked`. The 05:25 task (new step 9) reads the PDF via a 7-day signed link and writes `checked_notes` + `stuck_points` + a notification. The site shows a "הערות" tab and merges mistakes into the "לחזור על זה לפני הבחינה" list. Pure logic in `src/lib/checked.ts`.

**Tech Stack:** Next 16.4.6 (App Router; read `node_modules/next/dist/docs/` before writing route/page code), React 19, Supabase (RLS, SECURITY DEFINER token RPCs), Tailwind 4, vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-checked-assignments-design.md`

## Global Constraints

- Owner only for the file intake and reading (`isAdmin` / `profiles.is_admin`; task user `ffc91068-ed7d-45bf-8f81-73f67d0f6cfd`). Other users keep today's grade-only behaviour.
- File assignments (`type === "file"`) only; ממ"ח grading mail: no row, no push.
- Semester 2027א onward (`semester.semester`); never backfill older mail.
- No OU password stored or asked for anywhere.
- Files: PDF only, ≤ `ASSIGNMENT_FILE_MAX` (50 MB), bucket `assignment-files`, path `<uid>/<code>/<semesterSlug>/<base36 time>-checked-<n>.pdf`. Task link 7 days, view link 1 hour.
- Pushes: one on the grading mail (key `checked|<code>|<n>`), one when notes are ready (task notification), one Today line after 2 days waiting. Nothing else.
- Push copy (exact): title `<typeLabel> <n> ב<short> נבדק (<grade>)`, body `לחצו כדי להביא את הערות הבודק`, url `/courses/<code>/assignment/<n>?tool=checked`.
- Tutor text is stored as written in `tutor_note`; Claude's words only in `takeaway`, shown under the label `מה ללמוד מזה (Claude)`.
- Stuck point topic (exact): `<typeLabel> <n> ש׳<part>: <takeaway, cut to 120 chars>`.
- One RLS policy per table, one statement per policy (live DB cancels combined drop+create). Migration idempotent.
- All UI copy Hebrew, RTL; math in notes is plain text (`a_n`, `x^2`) like proof review.

## Review Focus

1. The same grading mail ingested twice (Apps Script retry) → one row, one push. Test in Task 2 (`checked_open` returns `false` the second time) and Task 3.
2. The checked PDF attached before the grading mail arrives → row created by the attach with `grade null`, status `pending`; the later mail fills the grade and sends no "go fetch" push. Test in Task 2.
3. A second file attached after the notes are done → status back to `pending`, old notes kept until the task writes new ones (the task deletes old rows of that row id first). Test in Task 1 (`nextStatus`) + step text in Task 7.
4. A ממ"ח grading mail, or a file assignment the rules can't match → no `checked` in the rule result. Test in Task 3.
5. Bookmark run on the wrong OU page, signed out, or a message from a non-OU origin → Hebrew alert / ignored, nothing uploaded. Test in Task 1 (`parseHandoff`).

---

### Task 0: Recon of the OU assignment system (with the owner)

Not code. The owner signs in; the executor watches the network (built-in browser, or the owner shares the request list).

- [ ] **Step 1:** Open the assignment system from Sheilta ("מערכת המטלות") for 20474 ממ"ן 01. Record: host, the request that lists submitted assignments (URL, method, JSON shape), the request that downloads the checked file (URL pattern, content type, one file or several, whether `fetch(..., {credentials:"include"})` from that page returns the bytes).
- [ ] **Step 2:** Write the findings as a new section "OU assignment system (recon 9.12)" in the spec, and set `OU_ASSIGNMENT_HOST`, `OU_ASSIGNMENT_LIST` constants for Task 1.
- [ ] **Step 3:** Decide and note in the spec: if a same-origin fetch of the file works → bookmark is primary (Task 5). If not → Task 5 is skipped and the Shortcut (Task 6) is the only way; the push opens the OU page and the tab explains "download → share → Unihub ממ״ן בדוק".
- [ ] **Step 4:** Commit `docs(checked): OU assignment system recon`.

### Task 1: Pure logic

**Files:**
- Create: `src/lib/checked.ts`
- Test: `tests/checked.test.ts`

**Interfaces:**
- Produces:
  - `type CheckedStatus = "waiting_file" | "pending" | "done" | "failed"`
  - `type NoteKind = "mistake" | "missing" | "presentation" | "praise"`
  - `interface CheckedNote { id: string; part: string | null; page: number | null; pointsLost: number | null; tutorNote: string; myLine: string | null; kind: NoteKind; takeaway: string | null; understood: boolean }`
  - `interface CheckedState { available: boolean; status: CheckedStatus | null; grade: number | null; fileName: string | null; viewUrl: string | null; error: string | null; waitingSince: string | null; notes: CheckedNote[] }`
  - `nextStatus(current: CheckedStatus | null, event: "mail" | "file" | "done" | "failed"): CheckedStatus` — mail on null → waiting_file; mail on anything else → unchanged; file → pending (from any); done/failed only from pending.
  - `checkedPath(uid: string, code: string, n: string, now: number): string` — format in Global Constraints.
  - `stuckTopic(label: string, part: string | null, takeaway: string): string` — exact format in Global Constraints; part null → `<label>: …`.
  - `pushFor(a: { label: string; short: string; grade: number | null; code: string; n: string }): PushItem` (from `@/lib/push`).
  - `needsNudge(row: { status: CheckedStatus; created_at: string }, nowIso: string): boolean` — waiting_file ≥ 48 h.
  - `const OU_ASSIGNMENT_HOST: string` (from Task 0), `parseHandoff(origin: string, data: unknown): { name: string; bytes: ArrayBuffer; code: string; n: string } | null` — null unless origin is `https://${OU_ASSIGNMENT_HOST}`, code `^\d{5}$`, n `^\d{1,3}$`, bytes start with `%PDF`, size ≤ 50 MB.
  - `interface MistakeLine { n: string; part: string | null; topic: string; source: "hint" | "tutor"; at: string | null }`, `mistakeLog(hints: HintLogLine[], notes: { n: string; part: string | null; kind: NoteKind; takeaway: string | null; tutor_note: string; created_at: string }[]): MistakeLine[]` — tutor lines only for kind mistake/missing; topic = takeaway ?? tutor_note cut to 120; tutor lines first, then hints in their existing order; same n+part from both → one line, source "tutor".

- [ ] **Step 1: Write failing tests** — `nextStatus(null,"mail")==="waiting_file"`; `nextStatus("done","mail")==="done"`; `nextStatus("done","file")==="pending"`; `nextStatus("waiting_file","done")==="waiting_file"`; `checkedPath("u","20474","01",0)` matches `/^u\/20474\/2027a\/0-checked-01\.pdf$/`; `stuckTopic("ממ״ן 01","2א","x".repeat(200))` starts `"ממ״ן 01 ש׳2א: "` and has length `"ממ״ן 01 ש׳2א: ".length + 120`; `pushFor({label:"ממ״ן 01",short:"אינפי",grade:100,code:"20474",n:"01"})` deep-equals title `"ממ״ן 01 באינפי נבדק (100)"`, body/url per Global Constraints, key `"checked|20474|01"`; `needsNudge` false at 47 h, true at 48 h, false when pending; `parseHandoff` null for origin `https://evil.example`, for bytes `"<html"`, for code `"2047"`; non-null for a valid PDF from the OU origin; `mistakeLog` puts a tutor `mistake` before a hint, drops `praise`, merges a hint and a tutor note on `01`/`2א` into one tutor line.
- [ ] **Step 2:** `npx vitest run tests/checked.test.ts` → FAIL (module not found).
- [ ] **Step 3:** Implement `src/lib/checked.ts` (client-safe: no server imports).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(checked): pure status, paths, handoff and mistake log`.

### Task 2: Migration 0049

**Files:**
- Create: `supabase/migrations/0049_checked_assignments.sql`
- Test: `tests/checkedMigration.test.ts` (static checks on the SQL text, like `practiceSeed.test.ts`)

**Interfaces:**
- Produces:
  - `checked_assignments(id uuid pk, user_id uuid default auth.uid() → auth.users cascade, course_code text ~'^\d{5}$', semester text, n text ~'^\d{1,3}$', grade int null check 0..100, gmail_id text null, status text default 'waiting_file' check in CheckedStatus, file_path text null, file_name text null check len ≤200, file_url text null check ~'^https://', sheet_url text null check ~'^https://', error text null check len ≤300, created_at, file_at timestamptz, done_at timestamptz, unique (user_id, course_code, semester, n))` + RLS + policy `own checked assignments`.
  - `checked_notes(id uuid pk, checked_id uuid → checked_assignments cascade, user_id …, position int default 0, part text null (same check as proof_review_comments.part), page int null 1..500, points_lost numeric(5,1) null 0..100, tutor_note text 1..600, my_line text null ≤300, kind text check in NoteKind, takeaway text null ≤400, understood bool default false, created_at)` + index `(checked_id, position)` + RLS + policy `own checked notes`.
  - `checked_open(p_token text, p_course text, p_n text, p_grade int, p_gmail_id text) returns boolean` SECURITY DEFINER, `search_path ''`: user from `ingest_tokens` exactly like `mail_rules_apply` (raise `bad token`); returns false and inserts nothing unless `profiles.is_admin` for that user (owner only); otherwise inserts `(uid, course, '2027א', n, grade, gmail_id)` on conflict do update `grade = coalesce(excluded.grade, grade)`, `gmail_id = coalesce(gmail_id, excluded.gmail_id)`; returns true only when a new row was inserted. `grant execute … to anon, authenticated`.

- [ ] **Step 1: Failing test** — the SQL's `checked_open` body references `is_admin`; the SQL contains `create table if not exists public.checked_assignments`, `public.checked_notes`, exactly two `create policy`, each inside its own `do $$ … if not exists` block, `security definer`, `set search_path to ''`, and `on conflict (user_id, course_code, semester, n)`.
- [ ] **Step 2:** `npx vitest run tests/checkedMigration.test.ts` → FAIL.
- [ ] **Step 3:** Write the migration (pattern: `0045_study_tools.sql`; `returns boolean` via `xmax = 0` on `insert … returning`).
- [ ] **Step 4:** Run → PASS. Apply to the live project only after the owner's go-ahead (one `apply_migration` call), then: `select checked_open('<bad>', '20474','01',100,'x')` → error `bad token`.
- [ ] **Step 5:** Commit `feat(checked): tables and checked_open RPC (0049)`.

### Task 3: The grading mail opens the row and pushes

**Files:**
- Modify: `src/lib/mailRules.ts` (`RuleResult`, §3 "Assignment checked")
- Modify: `src/app/api/ingest/mail/route.ts`
- Test: `tests/checkedMail.test.ts`

**Interfaces:**
- Consumes: `checked_open` (Task 2), `pushFor` (Task 1).
- Produces: `RuleResult.checked?: { course_code: string; n: string; grade: number | null; label: string; short: string }` — set in §3 only when the matched assignment has `type === "file"`.

- [ ] **Step 1: Failing tests** — `runMailRules` on a grading mail whose attachment text is the 9.12 letter ("לידיעתך הסתיימה בדיקת מטלה 01 … (20474) … ציונך במטלה 100") with a fixture course where 01 is a file assignment → `checked` deep-equals `{course_code:"20474", n:"01", grade:100, label:"ממ״ן 01", short:<course short>}` and the existing `grade` update is still there; same mail where 01 is `online` → `checked` undefined; a submission confirmation → `checked` undefined.
- [ ] **Step 2:** `npx vitest run tests/checkedMail.test.ts` → FAIL.
- [ ] **Step 3:** Set `result.checked` in §3. In the route, after `mail_rules_apply`: when `rules.checked` and the semester matches, `rpc("checked_open", …)`; if it returns `true` and `priv`, `sendPush(token, priv.feed.subscriptions, [pushFor(...)])`. Errors from the RPC are swallowed (the grade update must still go through).
- [ ] **Step 4:** Run → PASS; `npm test` green.
- [ ] **Step 5:** Commit `feat(checked): grading mail opens the checked row and pushes`.

### Task 4: Server actions and the attach helper

**Files:**
- Create: `src/lib/checkedAttach.ts` (`import "server-only"`), `src/app/checkedActions.ts` (`"use server"`)
- Modify: `src/app/act.ts` (re-export the new actions)
- Test: `tests/checkedAttach.test.ts` (fake Supabase client, as in `unitPracticeProgress.test.ts`)

**Interfaces:**
- Consumes: Task 1, Task 2 tables, `assignmentUploadUrl` (existing), `sheetForTask` logic from `studyToolActions.ts` (extract it to `src/lib/sheetLink.ts` and import from both).
- Produces:
  - `attachChecked(supabase: SupabaseClient, userId: string, code: string, n: string, file: { path: string; name: string }): Promise<{ status: CheckedStatus }>` — path must start with `<userId>/<code>/<semesterSlug>/` and end `.pdf`; signs a 7-day `file_url`; sets `sheet_url`; upsert on the unique key with `status = nextStatus(prev, "file")`, `file_at = now()`, `error = null`; removes the previous file from storage unless equal.
  - Actions (all via `action()` from `guard.ts`, owner-only where they write): `getChecked(code, n): Promise<CheckedState | Failed>` (viewUrl 1 h), `attachCheckedFile(code, n, file)`, `retryChecked(code, n)` (failed → pending, fresh 7-day link), `setCheckedUnderstood(noteId, understood)` (also resolves/reopens the stuck point whose topic equals `stuckTopic(...)` for that note), `getMistakeLog(code): Promise<MistakeLine[] | Failed>`.

- [ ] **Step 1: Failing tests** — `attachChecked` rejects `../` and `.png` paths with Hebrew errors; on no row it inserts `status:"pending"`, `grade:null`; on a `done` row it sets `pending` and removes the old path; on a `waiting_file` row with grade 100 it keeps the grade.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(checked): attach helper and actions`.

### Task 5: Bookmark handoff (skip if Task 0 says the file can't be fetched)

**Files:**
- Modify: `src/lib/sheilta.ts` — `bookmarklet(origin)` gains a branch for `location.host === OU_ASSIGNMENT_HOST`
- Create: `src/app/(app)/checked/receive/page.tsx` + `src/components/CheckedReceive.tsx` (client)
- Test: extend `tests/checked.test.ts`

**Interfaces:**
- Consumes: `parseHandoff`, `assignmentUploadUrl`, `attachCheckedFile`.
- Produces: the OU branch reads the open assignment's course/n and checked file per Task 0, `window.open(origin + "/checked/receive")`, waits for `{type:"unihub-ready"}`, posts `{type:"unihub-checked", name, code, n, bytes}` (transferable). The Sheilta host keeps today's behaviour. Any other host → `location.href` to the assignment list page. Failure alert (exact): `לא הצלחתי לקרוא את המטלה הבדוקה. להתחבר למערכת המטלות, לפתוח את המטלה ולנסות שוב.`
- Receive page: signed-in, owner-only; posts `unihub-ready` to `window.opener`; on a valid handoff uploads (PUT to the signed URL), calls `attachCheckedFile`, then shows `התקבל. ההערות יהיו מוכנות מחר בבוקר.` with a link to the assignment; invalid → ignored silently; nothing after 20 s → `לא התקבל קובץ. לחזור לחלון של האוניברסיטה וללחוץ שוב על הסימנייה.`

- [ ] **Step 1: Failing test** — `bookmarklet("https://x")` decoded contains `OU_ASSIGNMENT_HOST`, `unihub-checked`, and still `coursesApi/get`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement the branch, the page and the component.
- [ ] **Step 4:** Run → PASS; check in the browser with a stub opener posting a small PDF (harness, invented data).
- [ ] **Step 5:** Commit `feat(checked): bookmark handoff and receive page`.

### Task 6: Shortcut endpoint

**Files:**
- Create: `src/app/api/share/checked/route.ts`, `src/app/api/share/checked/done/route.ts`
- Modify: `src/lib/unitPractice/share.ts` → generalise `signShare`/`unsignShare` payload to a discriminated union `{ kind: "practice", … } | { kind: "checked", uid, code, n, path, name, exp }` (practice tokens without `kind` still verify as practice)
- Test: `tests/practiceShare.test.ts` (extend)

**Interfaces:**
- Same auth as `/api/share/practice` (`bookCaller` + `is_admin`).
- `GET` → `{ "<label> ב<short> (מחכה)": "<code>-<n>", … }`: rows `waiting_file` first, then every file assignment of the semester. `POST { name, pick: "<code>-<n>" }` → `{ upload, finish, message }` with path from `checkedPath`; `done?t=` → `attachChecked`, answers `התקבל: <label> ב<short>. ההערות מחר בבוקר.`
- Settings → Google tab: build steps for "Unihub ממ״ן בדוק" next to the practice Shortcut's.

- [ ] **Step 1: Failing tests** — a `checked` token round-trips; an old practice token (no `kind`) still unsigns as practice; an expired token → null.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(checked): share-sheet Shortcut endpoint`.

### Task 7: UI and the nightly step

**Files:**
- Create: `src/components/CheckedNotes.tsx`
- Modify: `src/components/AssignmentTools.tsx` (tool `"checked"` labelled `הערות`, opened by `?tool=checked`), `src/components/AssignmentChecklist.tsx` (grade + `הערות הבודק` link when a row exists), `src/components/StudyHelp.tsx` (exam list uses `getMistakeLog`), Today card (waiting line when `needsNudge`), `docs/scheduled-tasks.md` (new section "Checked assignment notes (step 9)"), `docs/PLAN.md` (entry)

**Interfaces:**
- `CheckedNotes({ code, n, label })` states: no row → `עוד לא נבדק`; `waiting_file` → button `לפתוח את מערכת המטלות` (OU URL from Task 0) + one line on the bookmark / Shortcut; `pending` → `ההערות יהיו מוכנות מחר בבוקר`; `failed` → error + `לנסות שוב הלילה`; `done` → notes grouped by part (`byPart`-style), each: tutor note, `-<points>` when set, my line in a quote, `מה ללמוד מזה (Claude)` takeaway, link `עמוד <page>` (viewUrl#page=N), checkbox `הבנתי`; no mistakes → `אין הערות. כל הכבוד`.
- Step 9 prompt text (copy of the proof-review step's structure): select `pending` rows of the owner, limit 2, file_at within 7 days; download `file_url` (and `sheet_url`) and read pages as images; delete existing `checked_notes` of that row; insert one row per tutor remark (tutor_note verbatim, points_lost if written, my_line quoted, kind, takeaway: 1–2 Hebrew sentences on what to remember — allowed, the assignment is graded); for each mistake/missing insert a `stuck_points` row with `stuckTopic` text unless an unresolved one with that topic exists; set `done`; insert notification `הערות הבודק ל<label> מוכנות` / `<M> שאלות עם הערות` / url `?tool=checked`; download failure → `failed` with `לא הצלחתי להוריד את הקובץ`; report line `הערות בודק: …`.

- [ ] **Step 1:** Failing component-free tests are already in Task 1 (`mistakeLog`, `needsNudge`); add a test that `TOOLS` includes `["checked","הערות"]` and that `?tool=checked` selects it (pure `pickTool(search, saved)` extracted from AssignmentTools).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement UI + docs. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(checked): notes tab, exam list, Today line, task step 9`.

### Task 8: Verify and hand over

- [ ] **Step 1:** `npm test`, `npm run lint`, `npm run build` → all green.
- [ ] **Step 2:** Browser check on a harness with invented data: each tab state, phone width, RTL.
- [ ] **Step 3:** After the owner approves: apply 0049 live; add step 9 to the 05:25 task (`trig_01D196ZFdNdjMGTezSj9FyPx`) — show the owner the exact step text first.
- [ ] **Step 4:** First real run: attach 20474 ממ"ן 01 (grade 100, already in the inbox), check the next morning with
  `select a.status, a.error, n.part, n.kind, n.points_lost, n.tutor_note from checked_assignments a left join checked_notes n on n.checked_id = a.id order by a.created_at desc, n.position;`
- [ ] **Step 5:** Push the branch, open the PR, update the project doc `claude/CHECKED-ASSIGNMENTS.md` with status.
