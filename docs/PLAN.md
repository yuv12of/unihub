# Unihub — University Smart Assistant: Starting Plan

_Drafted 2026-10-15_

## 1. Goal
A personal web app (usable on phone, iPad and PC) that acts as an AI study assistant for Open University courses:
- Builds and maintains a daily routine and shows the schedule
- Helps you learn from the actual course books and your own notes
- Tracks progress per course (chapters, assignments, exams)
- Pushes reminders and updates through Google Calendar and Gmail

## 2. Core features (MVP first, in order)
| # | Feature | What it does |
|---|---------|--------------|
| 1 | Courses & semester setup | Add courses, units/chapters, assignment (ממ"ן) and exam dates |
| 2 | Progress tracker | Mark chapters read/summarised/practised; % done per course; "behind schedule" warnings |
| 3 | Routine & schedule | Weekly availability -> AI builds a study plan that hits deadlines; daily "today" view |
| 4 | Google Calendar sync | Study blocks and deadlines written to a dedicated "Unihub" calendar |
| 5 | Course book Q&A | Upload course PDFs; ask questions, get answers with page citations; quiz/flashcard generation |
| 6 | Notability integration | Ingest your handwritten notes so the assistant knows what you've covered |
| 7 | Email digests | Morning "today's plan" + weekly progress email via Gmail |

## 3. How each integration realistically works
- **Notability:** it has no public API. Practical route: turn on Notability's auto-backup to Google Drive / OneDrive (as PDF). Unihub watches that folder, runs OCR/handwriting recognition on new pages, and indexes them alongside the course books.
- **Course books:** upload the course PDFs (from the course website) once per semester. They get split into chunks and embedded for search (RAG), so answers quote the real material. Hebrew text needs to be checked early (OCR quality, right-to-left UI).
- **Phone access:** build as a PWA (installable web app) — one codebase, works on iPhone/Android/iPad, supports push notifications.
- **Google Calendar & Gmail:** Google OAuth sign-in, then Calendar API and Gmail API (send-only scope for digests).
- **AI:** Claude API for planning, tutoring, summarising and quizzes.

## 4. Suggested tech stack
- **Frontend + backend:** Next.js (React, TypeScript) as a PWA
- **Database / auth / file storage:** Supabase (Postgres + pgvector for book search)
- **AI:** Claude API (Anthropic)
- **Hosting:** Vercel (free tier is enough to start)
- **Background jobs:** scheduled functions (daily plan, email digest, Notability folder sync)

Cost to start: roughly free, except Claude API usage (a few dollars/month for one person at normal use).

## 5. Phased roadmap
**Phase 0 — Setup (week 1)**
Repo, Next.js app, Supabase project, Google OAuth sign-in, deploy to Vercel, install on phone.

**Phase 1 — Organiser (weeks 2-3)**
Courses, chapters, deadlines, progress tracker, "Today" dashboard.

**Phase 2 — Planner (weeks 4-5)**
Availability input, AI-generated weekly plan, Google Calendar sync, rescheduling when you miss a session.

**Phase 3 — Study buddy (weeks 6-8)**
PDF upload + indexing, chat with citations, quizzes/flashcards, spaced-repetition review queue.

**Phase 4 — Notes & notifications (weeks 9-10)**
Notability backup ingestion, morning/weekly Gmail digests, push notifications.

## 6. Feature ideas for later
- Exam countdown mode: auto-shifts the plan toward revision as the exam nears
- Weak-spot detection from quiz results -> extra review sessions
- Assignment helper that explains concepts and checks your reasoning (without writing the answer for you)
- Pomodoro / focus timer that logs real study time against the plan
- Weekly reflection: "what went well, what slipped" -> plan adjusts
- Formula / definition sheet auto-built from each course
- Voice mode on the phone for quick questions on the go

## 7. Decisions (2026-10-15)
- University: Open University of Israel. Course data comes from Opal (opal.openu.ac.il, Moodle-based) behind SSO login.
- Books are in Hebrew: UI must be RTL-first; use Hebrew-capable PDF text extraction (fall back to OCR for scanned books); Claude handles Hebrew Q&A natively.
- Claude builds the app; user reviews.
- Courses and dates are detected automatically from Opal, not entered by hand.

## 8. Opal integration approach
Opal is Moodle, so the preferred route is Moodle's mobile web service (the same one the official app uses) with a per-user token: it exposes enrolled courses, calendar events (assignment/ממ"ן due dates), course contents and files. If the token route is blocked by the university's SSO, fallback is a scheduled sync that reads the pages with a logged-in session. Login details are entered by the user only, never stored in plain text.

## 9. Semester 2027א — detected from Opal (2026-10-15)
Full data: `data/semester-2027a.json`.

| Course | Code | Assignments | Required weight | First due |
|---|---|---|---|---|
| אלגברה לינארית 1 | 20109 | 8 (5 file, 3 online) | 11 min / 20 max | 19/11/2026 |
| חשבון אינפיניטסימלי 1 | 20474 | 11 (7 file, 4 online) | 10 min / 20 max | 12/11/2026 |
| מבני נתונים ומבוא לאלגוריתמים | 20407 | 6 (5 file + participation) | 15 min / 25 max; at least 3 of 01-05 | 12/11/2026 |

All three end in a classroom exam (dates not yet published). The busiest weeks are around 12/11, 26/11, 10/12 and 31/12, when several assignments are due within days of each other.

**Findings that affect the build**
- Due dates come from the public course-requirements page (`academic.openu.ac.il/course-requirements/course/{code}/semester/{sem}`), with no login needed. This is the simplest reliable sync source.
- Opal's own calendar API returns no events yet: course sites open only about a week before the semester starts. Re-sync then for tutorial times and assignment details.
- Course books are served through Opal's digital e-book viewer, not as plain PDF links. Getting the text into Unihub needs checking (export/print from the viewer, or the printed books scanned via the iPad). This is the main open risk for book Q&A.

## DEGREE PLAN (1.11.2026, 0032)
/degree "תכנית התואר" (nav, study group). degree_plans (one jsonb row per user, owner RLS). src/lib/degree.ts (pure): program AF rules (120 total, ≥111 science, ≥76 CS, ≥28 CS advanced, ≥24 advanced, ≤36 opening, math 35 all mandatory, CS core 42, CS electives ≥28, 1 seminar + 1 workshop, English content courses per settings), course catalog with prerequisites (needs = AND of OR-groups), minCs/minCredits, biblio, afterAdvanced, approval, offered pattern + known offerings (course-requirements 2025א–2027א and Sheilta offer search 2027ב/ג, fetched 1.11). itemIssues (prereq / offering / thresholds / biblio), requirements, totals, actions (to-dos), autoPlan (per-semester best subset under the credit cap, weighted by dependency depth + single-term offering). DegreePlanner.tsx: summary + finish semester vs target, to-dos, semester columns (drag or select to move), unplaced pool + add from the program list, requirement bars, settings. Tests src/lib/__tests__/degree.test.ts.
Owner's plan (Sheilta draft 395269 + agreed swaps: 20554 replaces 20562 because 20937 needs it; 20954 English seminar replaces 20368 for the 2nd English content course; later 20229 → 2028א, 20466 → 2027ב, 20554 → 2028ב; 20905 then needs לוגיקה to count as CS for its 36-credit rule — confirm with an advisor): 2027ב 20475 20417 20466 · 2028א 20425 20604 20229 · 2028ב 20594 20554 20905 20942 · 2029א 20551 20580 20944 20954 · 2029ב 20937 20973 (swapped 1.11 after the official table: 20937 runs ב+ג only). Totals 120 / CS 76 / electives 28 (no slack). OPEN: bibliographic training not done (needed before 2028א advanced courses); confirm with an advisor how the English exemption was obtained (2 content courses rule for students from 2022); update the Sheilta draft to match.

## DEGREE PLAN 2 (1.11.2026, 0033 applied): Sheilta sync, registration, scenarios, exam load, average
- OFFERINGS now from the official two-year table (www3.openu.ac.il/ouweb/owal/kursim.draw_form, POST windows-1255, departments 321+322, 2027א–2028ג): inside the range offered-or-not (error), beyond it the table's terms = "usually" (warn). Found: 20937 runs ב+ג only (plan had it in 2029א → warning).
- SHEILTA SYNC (lib/sheilta.ts): Sheilta's own JSON endpoint /Main/api/coursesApi/get (courseId, semester, innerStudentCourse.studyStatus.calculatedStatusCode 1 הצלחה / 2 בלימוד / 4 הרשמה מחדש / 13 אי עמידה, finalGrade, examGrade, points). Bookmarklet (bookmarklet(origin)) runs on Sheilta, opens /degree/sync#d=<compact rows>; the page calls importSheilta (no password stored, nothing sent by the browser to our server except via the signed-in action). Paste fallback (raw endpoint JSON). applySync: pass → done + grade (adds AF courses / outside courses with credits); latest attempt failed while planned at/before it → unplaced + failedIn; registered + unplaced → placed. Applied to main + every scenario. degree_plans.sheilta = {syncedAt, records}.
- REGISTRATION (lib/registration.ts, data/registration.json from openu.ac.il/registration/sesoneanddates): windows 2027א/ב/ג published; later = same term shifted by 364·k days (estimated). registrationStates → /degree #registration panel (✓/✗/? per planned course, extras with "add/move" buttons) + Today DegreeTodayCard (section key "degree"; also a grades-sync nudge from 3 weeks into the exams). Push (tick, degree_feed RPC for the caller, admin select for others): reg|S|open (day it opens), |week (7 days before regular end), |last, |late — only while planned courses aren't registered; 09:30–21:00; rough days only last/late.
- SCENARIOS: degree_plans.scenarios [{id,name,plan}] ≤5; chips on /degree, copy of the shown plan, rename/delete/promote (old main kept as "התכנית הקודמת"); DegreeCompare (finish, failing reqs, errors, heaviest semester, max exams, projected average, credits per semester, planDiff).
- EXAM LOAD (lib/examLoad.ts, data/exam-sittings.json from yedion2027/exams/bhinot.aspx): course.exam (all בחינת כיתה except seminars/workshops); estimated level by count vs. מועד א׳ window (4 busy, 5+ heavy), real gaps once exams rows exist (≤4 days close, ≤2 heavy). Badge per semester column + to-do lines.
- AVERAGE (lib/grades.ts): OU rule (yedion/procedure/finals.aspx): credits; advanced + seminars ×1.5; recognized studies excluded; honors 85+/top 20%, high honors 90+/top 20% of those; needed average for settings.gradeTarget; expected grades per remaining course (item.expected) → projection.
- Tests: src/lib/__tests__/degreeSync.test.ts (+ degree.test.ts updated).

MODULES (13.11, branch modules-phase0, no migration): Unihub for non-students, phase 0 of the plan in the claude.ai project doc LIFE-MODE-PLAN. profiles.prefs.modules {study, goals, hobbies}; missing key = default (study on, hobbies on, goals off) so old accounts are unchanged. lib/modules.ts (client-safe): modulesOf, pathAllowed/moduleOfPath (study = /courses /study /books /degree /mail /log /meetup), STUDY_TODAY_KEYS, tabsFor/defaultTabs, isStudyPush (s| d| mf|), MODE_PRESETS, GOALS_BUILT=false (flip when /goals ships; hides the goals switch and tab until then). saveModules action (stores the full set; saveLook never touches modules). Nav + TabBar filter by modules; proxy redirects a page of an off module to /?off=<module> (ModuleOffNote on Today); Today hides study sections through the existing hidden set and the unkeyed study cards; ModePicker on Today for accounts with no choice and no courses (לימודים / מטרות וחיים / גם וגם); Settings tab "כללי" (#modules) with ModuleSwitches, the "זמני לימוד" tab is hidden when study is off; FirstSteps per mode; QuickLog FAB and the sidebar semester label are students only; push tick drops study/deadline/degree/pace pushes for study-off users (lookup failure = treated as student). Tests: src/lib/__tests__/modules.test.ts. STILL OPEN in phase 0: profile page (program/year, stat tiles), badge groups, "weekly focus goal" wording, the separate league for non-students (phase 2).

GOALS (13.11, branch modules-phase0, migration 0039_goals.sql NOT APPLIED): tables goals / goal_milestones / tasks (goal_id null = plain task; repeat + source reserved for moving routine to-dos here) / goal_logs, owner RLS. lib/goalMeta.ts (client-safe, pure: progressAt for the 4 modes tasks|milestones|number|manual, series, spark, projectedFinish = pace of the last 28 days, plannedNow, stalledDays ≥10, nextStep, todaySteps, goalPushes, TEMPLATES, WIP_LIMIT 4) + lib/goals.ts (loadGoals(sb, userId?) returns empty if the tables are missing; getGoals; demo data under UNIHUB_DEMO). app/goalActions.ts (createGoal, updateGoal, deleteGoal, logGoal = one value/percent per day, tasks, milestones), wrapped in app/act.ts. /goals (week strip "N מתוך M מטרות התקדמו", GoalNew with templates, GoalBoard = status tabs on phone / 4 columns from xl, loose tasks) and /goals/[id] (GoalChart actual/planned/projected, 3 tiles, update form, milestones, tasks, settings). components/GoalViz.tsx (ProgressRing, Spark, GoalChart), GoalParts.tsx. Today: GoalsToday card "הצעד הבא" (hide key "goals"); calendar: goal/milestone/task dates as all-day items; tick: goalPushesFor (gd| step due tomorrow from 18:00, gs| stalled on day 10 then every 7). Nav item מטרות (module goals); GOALS_BUILT = true; userdata.getModules() (UNIHUB_DEMO shows all modules, UNIHUB_DEMO=life the non-student app). NOT BUILT: drag between columns, focus timer on a goal (goal_logs.minutes is ready), weekly time as a routine (goals.weekly_minutes/routine_id are ready), goals badges, the non-student league, weekly review, shared goals. Tests: src/lib/__tests__/goals.test.ts. UI v2 proposal: claude.ai project doc UI-V2.

GOALS 2 (13.11, migrations 0039 + 0040 APPLIED): goal_logs.routine_date; RPC focus_minutes(p_user) → {study, days} (minutes per day on goals + hobbies, for me or someone I follow who shares hours; security definer, authenticated only). Time on a goal: GoalTime on /goals/[id] (FocusTimer 25/45/60 → logGoalTime, quick log chips, weekly slider → setGoalWeekly = flexible routine category habit, like hobbies; toggleRoutine logs/removes goal time via routine_date; updateGoal keeps the routine's name/active in step; deleteGoal removes it). Board: cards drag between columns from xl (optimistic, reverts on error). Badges: group "goals" (step1, step25, goal1, goal5, moving3, comeback, focus10) from goalBadgeStats; study + course badges are not computed when student mode is off. Friends: two leagues (students by study minutes; others by focus minutes; a friend appears only in the league of their kind), heatmap follows; share box "שעות" covers both. Profile: non-student tiles (focus this week, goals active/done), "ימי פעילות" heatmap, program/year hidden in the editor. Quick add: a line starting with "משימה" is a task (parseTask: optional day/date = due, "למטרה <name>" ties it to a goal); only when the goals module is on. userdata.getFocus(id). Tests: goals.test.ts, quickTask.test.ts. Still open: weekly review, shared goals, balance view, friend profile page for non-students (still shows study framing).

GOALS 3 (14.11, migration 0041 APPLIED): chart rebuilt after feedback that it didn't look like the sketch on a new goal. goalMeta.timeline(g, d, nowMs) builds the line from real event times (task/milestone done_at, log created_at) from created_at to now: one point per step; curveSlopes()/curveAt() give a smooth monotone curve through them (never overshoots; level from the last step to now). An earlier stepped version was replaced on request. components/GoalChart.tsx (client): filled line, dashed plan to the end of the due day, dotted projection, "היום" marker, and a read-out row above the chart (date, actual, planned, projection, last step) that follows the pointer / finger / arrow keys. The old static chart and legend were removed from GoalViz; series() stays for tests. Words: goals.description (shown under the title, edited in the goal settings and the new-goal form), note on tasks and milestones (pencil button per row, setStepNote), goal_notes = progress journal (GoalJournal on the goal page, addGoalNote/deleteGoalNote; newest entry shows on the board card; an entry counts as movement for the "stuck" rule). Demo data has a goal created hours ago ("clip") to check that case.

GOALS 4 (14.11, migration 0042 APPLIED): milestone steps + target dates. tasks.milestone_id (FK goal_milestones, on delete cascade): a step is a task of the same goal that points at its milestone. goalMeta.stepsOf; in milestones mode a split milestone counts by the share of its steps done (milestoneShare/milestonesProgress, used by progressAt and timeline, where every step tick is a chart point); in tasks mode steps are simply tasks. Server: syncMilestone keeps goal_milestones.done_at = "all steps done" after addTask/setTaskDone/deleteTask; setMilestoneDone refuses a milestone that has steps. UI: MilestoneList (own component now, not CheckList): "פיצול לשלבים" on a plain milestone, a "2/3" counter instead of the checkbox once it has steps, nested step list with its own add field; the goal's task list hides steps. Target dates: label on the row (late / today / tomorrow / in N days / until d.m), "תאריך יעד" link when missing, date + description in the pencil editor (setStepNote(kind, id, note, due?)), and diamonds on the chart's time axis (GoalChart marks; the read-out names the milestone when the pointer is near one).

GOAL TEMPLATES (14.11, migration 0043 APPLIED): table goal_templates (name, data jsonb; owner RLS; max 50 per user). goalMeta: GoalTemplateData (measure, description, why, milestones with steps, loose tasks; every date kept as days from the goal's start; no progress), templateFrom(goal, data), cleanTemplate(raw) (tolerant reader, used on every read and before creating), templateSummary. Actions: saveGoalTemplate(goalId, name), deleteGoalTemplate(id), createGoal({templateId}) builds milestones (ids made in the app), steps and tasks with dates moved to the same distance from today. lib/goals getGoalTemplates. UI: "שמירה כתבנית" at the bottom of the goal's settings (SaveTemplate); the new-goal form lists "התבניות שלי" above the built-in ones, shows what will be created, and can delete the chosen template. Not included: weekly time, journal, recurrence.

GOALS 5 (15.11, no migration): completion times. The chart always used done_at to the millisecond; what looked like "same time" was (a) several things ticked in one sitting and (b) hours being thinner than the line on a long goal. So: setDoneAt(kind, id, iso) corrects when a task, step or plain milestone was completed (not in the future; a milestone with steps follows its last step, syncMilestone now also updates on corrections); DoneTime in GoalParts shows "הושלם 15.11 08:11" under every done row and opens a datetime-local editor (Israel wall-clock via lib/time israelLocal/fromIsraelLocal, tested across both clock changes). timeline(): sorts by the moment (not by text), and a completion set before the goal's created_at moves the line's start to one minute before it. GoalChart: range buttons הכול / שבוע / יום (offered only when they'd show less than the whole chart), drawing is clipped to the plot instead of clamped, a dot on every completion, faint lines at midnights and times in the read-out and axis labels when the window is under 10 days, "עכשיו" instead of "היום" there.

GOALS 6 (15.11, no migration): the two list kinds are kept apart. Report was "a משימות goal is created as an אבני דרך one"; the database showed every goal saved as progress_mode tasks with tasks and no milestones, so creation was right and the page was the problem: it showed an empty "אבני דרך" section above "משימות" on every goal. Now /goals/[id] shows the section of the goal's kind only (the other one only if such items already exist; number/percent goals keep both), and the header line says "לפי משימות / לפי אבני דרך / לפי מספר / לפי הערכה". Tasks: any order, each can have a target date (add form + pencil editor; setStepNote already took `due`). Milestones in a milestones goal are a sequence: goalMeta.inOrder/blockedBy; MilestoneList `ordered` numbers them, marks the open one "עכשיו", disables the later ones (and their steps) with "נפתחת אחרי ״X״"; the pencil editor has להקדים / לדחות (moveMilestone renumbers sort 0..n). Server: assertInOrder in setMilestoneDone and setTaskDone (steps) for milestones goals only. nextStep in a milestones goal = first open step of the first open milestone, else that milestone. MODES descriptions in the new-goal form say the difference.

GOALS 7 (15.11, migration 0044 APPLIED): sub-tasks. tasks.parent_id (FK tasks, on delete cascade; one level, kept by addTask: only a plain task, not a step or a sub-task, can be split). goalMeta.subsOf; tasks-mode progress = average over top-level tasks, a split task counting by the share of its sub-tasks done (taskShare/tasksProgress in progressAt, progressText and timeline, where each sub-task tick is a point); nextStep = first open sub-task of the first open task. Server: syncParent keeps the parent's done_at = "all sub-tasks done, at the time of the last" after addTask/setTaskDone/deleteTask/setDoneAt; setTaskDone and setDoneAt refuse a task that has sub-tasks. UI: CheckList rows carry `subs`; "תת־משימה" button on a plain task, a "1/3" counter instead of the checkbox once split, nested list with its own add field and completion times; the loose list on /goals keeps all sub-tasks of a shown task. Templates carry `subs` inside each task (older templates read as subs: []).

STUDY TOOLS (29.11, branch study-tools, PR #8; migration 0045_study_tools.sql applied 30.11; scheduled-task steps ADDED 29.11 as steps 6 and 7 of trig_01D196ZFdNdjMGTezSj9FyPx, skipped while the tables are missing): six things around an assignment.
1. Progress inside the focus timer: components/FocusAssignment (getFocusProgress in app/studyToolActions.ts) shows the course's current file assignment in the timer (desktop side panel under the tasks, phone under the task list): parts bar + pace word, the parts grid with question status (same pieces as the assignments board: PartsGrid, QuestionStatus, Questions, now exported). Which assignment: the sheet open in the timer, else the session's assignment, else the next open file assignment by due date.
2. The book next to the sheet: AssignmentReader has a sheet/book switch (segmented control on a computer, a tab on a phone, key B). The book opens at the chapter being read (getCourseBooks + getFocusBook), the header picker lists every chapter of the course's books. Both stay loaded; each keeps its page (a "returning" guard ignores page reports until the jump back is done; a new chapter starts from the top).
3. Side panel = components/AssignmentTools, four tabs (remembered per device): מעקב (the old tracker), משפטים, רמזים, בדיקה. Phone tab renamed "מעקב וכלים".
4. Citation finder + cite check (no AI, no migration): lib/statements.ts parses the books' own lists ("ההגדרות והמשפטים…"; a booklet book wins over the volumes' copies) into numbered statements: heading() reads either order, shuffled kind words ("נה טע"), a drifted digit ("4.5 7"); the longest non-decreasing run of numbers drops stray references; owner stamps and running heads are removed. searchStatements: by number/prefix, words (particles and final letters folded), kind. The stored text has scrambled formulas, so StatementView draws the statement as printed: finds its heading among the page's text rows (cropFor / leadCrop for a statement that ends on the next page) and cuts that part of the page from the chapter PDF with pdf.js. Cite check: numbers found in the solution note's recognised text (citedNumbers: only numbers that exist in the list; "1.1.21" and "13.18" repaired), each next to its statement; "לא ציטטתי" / manual add stored in assignment_checks as citeno:<num> / cite:<num> (CITE_KEY accepted by toggleCheck). A number that isn't in the list is refused with a message. "לפתוח בספר" switches the stage to that page.
5. Graduated hints (tables hint_requests, assignment_hints): opening the רמזים tab on an assignment without hints records a request (part keys + a 7-day signed link to the sheet, renewed after 4 days; owner only, isAdmin). The 05:25 task writes 2–3 levels per part (docs/scheduled-tasks.md) or sets hint_requests.error, shown with "לנסות שוב הלילה" (retryHints). The site sends only opened hints (hintPart), revealHint opens the next and stamps revealed/revealed_at; "לחזור על זה לפני הבחינה" = getHintLog (parts with opened hints, most-needed first).
6. Proof review (tables proof_reviews, proof_review_comments): the בדיקה tab uploads the solution as a PDF exported from Notability (assignmentUploadUrl → PUT → requestProofReview; the copy lives in the assignment-files bucket, older copies of that assignment are removed) and queues one pending row with 7-day links to the solution and the sheet. The task writes comments (gap / citation / slip / notation / ok) by part with the quoted line; each can be ticked "טופל"; a synced note newer than the upload marks the review stale. The task may point at a line, never write the fix.
WHY UPLOAD + LINKS: the 05:25 task has no Google Drive connector and can't open the private bucket. Checked 29.11: a session in the task's environment cannot reach aajoigtmsvtzcehrnzvz.supabase.co, so hints and reviews stay "failed: couldn't download" until the owner allows that host in the environment's network settings. Features 1–4 don't depend on it.
Tests: src/lib/__tests__/statements.test.ts, studyTools.test.ts. Checked in the browser on a harness with invented data (not on the live database). TODO before use: for hints and review allow the storage host in the 05:25 task's environment (the steps are already in the task).

## MEETING EDITS (30.11.2026, 0046 applied)
One university meeting (a timed event from Sheilta, Opal or a mail update; not Google, not my own) can be changed by hand when the university moved it: day, hours, place, or cancelled. lib/eventEdit.ts (rules + "moved by hand from…" note, client-safe), app/eventEditActions.ts (editMeeting, restoreMeeting), components/MeetingEditor.tsx (dialog + MeetingEditButton).
- The change is written to the user_events row itself, so the planner, reminders, feed and meetup pages follow with no code of their own. event_edits (user, source, external_id → the calendar's version + mine) keeps it across a sync: trigger user_events_keep_edit (before insert, synced rows with an external id) puts my version back when the calendar still says what it said; if the calendar changed that meeting, its version wins and the edit is dropped. A place I never changed keeps following the calendar.
- RPCs event_edit_set / event_edit_clear do the row + the record in one step (setting it back to the calendar's version removes the record); a tutorial's meetup_notes and meetup_files follow a change of day. Up to 60 days from the calendar's date.
- UI: week grid drag/resize (undo toast), day panel "שינוי מועד", pencil on the course's meetups tab and on Today's tutorial rows. getEvents attaches UserEvent.edit (the original).
- Tests: src/lib/__tests__/eventEdit.test.ts; the SQL was run on a local Postgres (pglite) with re-sync scenarios; UI checked in the browser on a harness with invented data.
- DIDN'T TAKE PLACE (8.12.2026, no migration): the meetup page offers "המפגש לא התקיים" once a university meeting has started (a quiet link in the status bar while live, a chip next to "הייתי במפגש?" after). It is editMeeting(id, { cancelled: true }), so it survives a sync like any edit. "מצב מפגש N מתוך M" comes from lib/meetup meetupCount, which skips cancelled meetings; the page of a cancelled meeting has no number, no wrap-up, and "בעצם התקיים" (editMeeting cancelled: false). Tests: meetupCount / canMarkNotHeld in src/lib/__tests__/meetup.test.ts, page states in tests/meetupNotHeld.test.ts.

## UNIT PRACTICE (6.12.2026, 0047 applied)

Spec `docs/superpowers/specs/2026-12-06-unit-practice-design.md`, plan `docs/superpowers/plans/2026-12-06-unit-practice.md`.
Per unit: knowledge check (≥ pass_pct, default 80, on the latest complete run) → exam-style questions with inline
checkpoints → self-check (solution + checklist, grade full/partial/none) + overnight review of the Notability note
`תרגול <course> יחידה <u> שאלה <n>`. Content tables (practice_units, knowledge_items, practice_questions,
practice_parts, practice_checkpoints) are readable by signed-in users; authored as JSON in `content/practice/<course>/`
and loaded with `node scripts/practice-seed.mjs <file>` (prints SQL; natural-key upserts keep ids,
so re-seeding keeps answers and grades). Follow-ups written overnight use n ≥ 101. Per-user tables: knowledge_runs,
knowledge_answers, checkpoint_picks, part_attempts, part_grades, practice_reviews, practice_review_comments.
LATEST UPLOAD WINS (7.12.2026, 0048 applied): one waiting practice review per question (unique partial index
practice_reviews_one_pending). lib/practiceAttach: a waiting review takes a new file only from a request at least as new
(isNewerRequest, update guarded by requested_at); an insert that hits the index updates the waiting review instead; a file
that ends up used by no question is deleted. Re-sharing before the 05:25 run replaces the file.

## CHECKED ASSIGNMENTS (10.12.2026, 0049 APPLIED live 11.12)
The tutor's checked ממ"ן, per question. Spec docs/superpowers/specs/2026-12-09-checked-assignments-design.md, plan docs/superpowers/plans/2026-12-09-checked-assignments.md.
- Trigger: the grading mail (lib/mailRules §3; FIXED 10.12: the letter says "ציונך במטלה", the old pattern wanted "ציון", so grades were never recorded) → `checked_open` RPC (owner only, once) → push "ממ״ן 01 באינפי נבדק (100)" to `?tool=checked`.
- File in: bookmark on Opal's assignment system (OU_ASSIGNMENT_HOST in lib/checked, provisional until checked with the owner signed in) → /checked/receive; Shortcut "Unihub ממ״ן בדוק" (/api/share/checked, Settings → Google tab); or upload in the הערות tab. All end in lib/checkedAttach.
- Reading: 05:25 task step 9 (docs/scheduled-tasks.md) → checked_notes (tutor's words as written + Claude's takeaway apart), stuck points, notification.
- Site: הערות tab (components/CheckedNotes), "הערות הבודק" on the course board's done row, Today card after 2 days without the file, exam list in the רמזים tab merges tutor mistakes (getMistakeLog).

## OPAL SYNC (11.12.2026, 0050 not yet applied)
Recon with the owner signed in (lib/opal header has the details): Opal's mod/ouilassign list has each assignment's own page, status (checked/checking/wait/notsubmitted) and grade; a ממ"ן page has "מרכיבי הציון" and, once checked, a marked-up file whose editpdf/download.php is the PDF with the tutor's pen strokes. No CSP or COOP.
- The bookmark on any Opal page opens /checked/receive, then loads /opal-sync.js (public; lib/opalScript), which says hello, gets my courses' lists + files already here, reads every list, opens checked ממ"נים, downloads marked-up files it doesn't have, and posts it all back.
- /checked/receive (OpalReceive) checks it (cleanOpalMessage: Opal origin, opener only, my courses), saveOpalSync writes opal_assignments + grades into progress; checked with no marked-up file → done ("הבודק לא החזיר קובץ עם הערות"); files → attachCheckedFile → tonight's reading.
- Site: "באופל" on every assignment card and in the הערות tab (own page), Opal status on cards, points per question in the tab. The old one-file handoff (parseHandoff/guessChecked/CheckedReceive) is gone.

## PAST SESSIONS + DELETE (22.12.2026, no migration)
- The plan starts today, so past sessions used to vanish. lib/planfor.ts pastSessionsFor() plans each of the last PAST_DAYS (14) days again as of that day: only marks/submissions made by then count (session_status.updated_at, assignment_progress.updated_at), so marking late never reshuffles a past day. UserPlan.pastSessions(from?). Calendar shows them ("עבר. בוצע או דולג?", "למדתי הכול ביום הזה"); Today has YesterdayCard for yesterday's unmarked sessions. The calendar feed (Google) still starts today.
- Delete a session: study_prefs.moves["<date>|cut|<start>"] = {date,start,minutes,deleted:true}; a hand-moved one is "<planned key>|cut" with key. Matched by time, not key, because the course in a slot changes from day to day. The planner places it, then drops it: the hour stays free, the rest of the day is unchanged, the work goes to other days. setSessionCut(cut, deleted) in app/planMoveActions.ts; undo = false.
- Moved to a later day (fixed 22.12): once its planned day passed, buildPlan rebuilds the session from its key (`carried`, sessionFromKey) and counts its minutes as planned work. Hours marked on it still count on the planned day (the key's date).
- "זמן אחר" (StudiedDialog) on past sessions: marks done with the minutes really studied; UserPlan.studied = minutes per done key, shown in the calendar when they differ.

## STUDY DESK, PART 1: INSTANT HINTS (22.12.2026, migration 0051 APPLIED 22.12)
Design: `claude/STUDY-DESK-DESIGN.md` in the Claude project. Plan: docs/superpowers/plans/2026-12-22-study-desk-1-requests.md.
- Replaces the decision "no Claude API key": the owner's Max plan has monthly API credits. ANTHROPIC_API_KEY (Vercel, Production + Preview, sensitive) is read only in src/lib/ai/client.ts. Owner only, and OFF until turned on in Settings → AI.
- ai_requests (one row per request, saved before anything runs), ai_calls (tokens and list price per call), ai_state (switch, $2 a day / $40 a month, pause). ai_claim / ai_finish: one worker at a time, a claim runs out after 10 minutes.
- src/lib/ai: models.ts (model per task, prices), policy.ts (what an API error means, when instant is open, "עכשיו / עד הצהריים / עד הבוקר"), run.ts (runs a request; out of credits → pause 3 hours, bad key → pause 6 hours + one notification, busy → waits, 3 instant tries at most), hints.ts, usage.ts. A new kind = a handler in deps.ts + the `kind` check in a migration.
- The hints tab posts to /api/ai/run (the work happens in after(), maxDuration 300) and looks for the result every 5 seconds. The push tick resumes one request nobody ran.
- Scheduled fallback: docs/scheduled-tasks.md, "AI request list".
- Settings → AI: cost per day (shadcn chart: components/ui/chart, AiCostChart, loaded only when the tab opens), month total, forecast, per-task table, limits. Seen with invented data on /dev/ui.

SPLIT VIEW (22.12, branch split-view): the assignment screen has a third view, "מפוצל": the sheet and the course's book together.
- components/SplitReader.tsx (two panes that each scroll on their own, on shadcn Resizable), lib/splitView.ts (on/off and divider place, localStorage "reader:split"). Side by side from 1280 px or on an iPad on its side; stacked (sheet on top) upright; not offered below 768 px.
- AssignmentReader owns the pages, the book and the keys: S splits, B switches side, arrows turn the side touched last. The tools open over the book's side; "open in the book" moves only the book.
- The group is dir=ltr on purpose (the library measures from the left); the panes inside are rtl.
- BookReader `Pages` with a scrollRoot: only that box scrolls, resizing keeps the exact place, and "the page I'm on" is the one near the top (small pages: several fit). The focus timer's reader uses the same path.
- Signed links last an hour: switching views after 50 minutes gets new ones first.

SOLUTION CHECK (22.12, study desk part 2, migration 0052): the "בדיקה" tab gives a grade range, a fix list and the state of every part within minutes.
- lib/solutionCheck.ts is all the arithmetic (joining two looks, weights, range, rounds) and has the tests. lib/ai/check.ts makes the calls: two separate looks at every part (Opus 5.6, at most 4 calls each; the PDFs are cached after the first call), the second as a strict grader, then Haiku stops comments that give the fix away (PLAIN is shown instead).
- A mistake counts only when both looks found it; otherwise "כדאי לבדוק", which only widens the range. The grade isn't stored: it is worked out from proof_reviews.result and sheet_parts.
- proof_reviews.draft keeps what was already paid for when a run is cut; the next run goes on from there.
- Not measured yet against real grades: the tab says "ניסיוני". The bar is in claude/STUDY-DESK-DESIGN.md. The real grade shows beside the range when it's entered.
- Word (docx) is read by lib/docxText.ts in the site itself: numbered paragraphs, automatic list numbers, equations as text, tables, footnotes, pictures in place. Checked against LibreOffice. What can't be read (drawn shapes, WMF equations) is marked, and the checker answers "unclear" there. Old .doc is refused.
- "לבדוק את מה שהגשתי" takes the file saved as my submission (kind answer) and copies it first, because the check deletes its older files.
- Not built: the iPad Shortcut for assignments, "ללמד אותי את זה" (needs the tutor), checking cited theorem numbers.
- First real result (22.12, 20109 ממ"ן 01, real grade 90): 13 of 13 "right", 94–100, in 28 seconds and $0.17. The verdicts were given without working anything out (37 to 700 output tokens a part group), and only problems got a second look. Since then every part gets two looks, in groups of 3, with adaptive thinking on (it is off unless `thinking` is sent). Don't ask for the working inside the answer: PR #33 did, and the API refused every call (`refusal`, probably `reasoning_extraction`). A refusal is now logged with its category and isn't retried.
- Second real result (22.12, same file, PR #34, 34 s, $0.36): still 13 of 13 "right". The grader's marks show why: nearly every point went on completeness and explanation, not on wrong maths (3ב: values of a, b not listed and no general solution; 4: method not explained, "how did you get this?"). The rules now say that these cost points. Check it on 20474 ממ"ן 01 too (real grade 100): it mustn't invent problems there.
- OLD BOOKMARK (22.12): the bookmark saved before 11.12 08:35 picks ordinary PDF links on Opal, and the marked-up file isn't one, so it saved the sheet as the checked file (20474 01). Bookmarks don't update: /checked/receive now says so after 8 seconds of silence, a sheet is refused as a checked file, and one already saved is fetched again.
