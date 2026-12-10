# Checked assignments: tutor notes per question (design, 9.12.2026)

Status: APPROVED by the owner 9.12.2026. Size: a project. Next: build plan.

## Why
Grades and checked ממ"נים started arriving (first: 20474 ממ"ן 01, 100, 9.12.2026). The owner wants to see the
tutor's notes question by question inside Unihub and learn from the mistakes before the exam, with as little
manual work as possible.

## Goals
- When an assignment is checked, Unihub tells the owner and gets the checked PDF in with about one tap.
- Overnight, the tutor's notes are read and split per question / part: what the tutor wrote, points lost, the
  line it refers to.
- Each mistake feeds what already exists for learning: a stuck point (the planner weights the course) and the
  "לחזור על זה לפני הבחינה" review list.

## Non-goals
- Storing the OU password or signing in to the OU on the owner's behalf (rejected 9.12 by the owner: one tap instead).
- Online assignments (ממ"ח): no checked file; the grade only, as today.
- The "redo the question until you get it right" loop with the practice checker: the planned next step, not now.
- Older semesters: only 2027א onward (my call).

## Anti-goals
- Putting words in the tutor's mouth: the tutor's note is transcribed as written; anything Claude adds is labelled
  as Claude's.
- Notification noise: one push when an assignment is checked, one when the notes are ready, at most one reminder.

## What we know (recon 9.12)
- The grading email ("הודעה על סיום בדיקת מטלה", do-not-reply@openu.ac.il) has ONE attachment: a one-page grade
  letter (course, assignment number, grade, "פרטים בשאילתא ובמערכת המטלות"). The checked file itself is NOT in
  the mail. It lives in the OU assignment system, behind the owner's sign-in.
- lib/mailRules.ts already reads that letter (section 3) and offers a "grade" update.
- Existing patterns to reuse: the Sheilta sync bookmarklet (runs on the OU site while signed in, no password);
  the iPad Shortcut + /api/share ingest key (unit practice); the private `assignment-files` bucket + 7-day signed
  links for the 05:25 task (works since the storage host was allowed on 6.12); proof_reviews / practice review
  tables and UI; stuck_points; push notifications.

## Approaches considered
1. Fully automatic: store the OU credentials, sign in on a schedule. Rejected by the owner: stores the
   university password, breaks on login changes or an SMS step.
2. Manual upload/tagging only: no automation, the owner does it every time. Too much manual work.
3. **One tap (chosen):** the grading email triggers a push; the tap leads to the assignment system, where a
   bookmark (or the Shortcut, on iPhone/iPad) hands the checked PDF to Unihub. Everything after that is automatic.

## The design
1. **Trigger.** When mailRules sees a grading notice for a file assignment it can match (course + number), it also
   creates a `checked_assignments` row (user, course_code, n, grade, mail id, status `waiting_file`) and sends a
   push: "ממ״ן 01 בחשבון אינפי נבדק (100). לחצו כדי להביא את הערות הבודק". The tap opens a Unihub page for that
   assignment with one big button to the OU assignment system and a reminder to tap the bookmark there.
2. **Getting the file (two ways, same result).**
   - Bookmark: the existing Sheilta bookmark learns the assignment-system page. There it fetches the checked
     file(s) of that assignment (same origin, signed in), opens a Unihub receive page and hands the file over to
     it (the PDF is too big for the URL hash used by the Sheilta sync). The Unihub page uploads it to
     `assignment-files` and sets the row to `pending`.
   - Shortcut: "Unihub ממ״ן בדוק" from the share sheet (download the PDF in Safari/the OU app → share), on the
     /api/share pattern with the same ingest key; defaults to the assignment that is waiting, else a picker.
   - No file after 2 days: one line on the Today card, no more pushes.
3. **Reading (05:25 task, new step).** For each `pending` row: download the checked PDF and the assignment sheet
   (signed links), look at every page as an image, and write one `checked_notes` row per question/part:
   tutor's note as written, points lost (if marked), the owner's line it points at (quoted), page, kind
   (mistake / missing / presentation / praise), and a short "מה ללמוד מזה" takeaway labelled as Claude's
   (allowed: the assignment is already graded). Pages it can't read → status `failed` with the reason, shown with
   "לנסות שוב הלילה". Then a morning push: "הערות הבודק לממ״ן 01 מוכנות: 2 שאלות עם הערות".
4. **Seeing it.** On the assignment: the checklist row shows the grade and "הערות הבודק"; the assignment tools
   panel gets a "הערות" tab: per question the tutor's note, points, my line, the takeaway, a link to that page of
   the checked PDF (1-hour link), and a "הבנתי" tick. No notes at all → "אין הערות. כל הכבוד".
5. **Learning from it.** Each mistake opens a stuck point ("ממ״ן 01 ש׳2: <short takeaway>") so the planner weights
   that course, and joins the "לחזור על זה לפני הבחינה" list next to opened hints. "הבנתי" resolves the stuck
   point; the item stays on the exam list.

Owner only (isAdmin), like the other study tools. Tests for the new pure parts (matching the mail to the
assignment, row states, the exam-list merge).

## Left to the builder
- Step one is recon with the owner signed in: how the assignment system lists and serves checked files (URL,
  one file or several, file type). If a fetch from the bookmark isn't possible, the Shortcut becomes the main way.
- Exact table columns, the handoff between the bookmark and the receive page, and the push wording.

## Calls made by Claude (owner may override)
- Only 2027א onward; earlier grading emails are ignored.
- Claude's takeaway is shown, clearly separated from the tutor's words.
- A grade-100 assignment is still read (praise and small remarks can be worth seeing).
- Reminder after 2 days, once.
