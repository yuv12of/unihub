"use server";
/**
 * Study tools around an assignment: its progress inside the focus timer, the course's books next
 * to the sheet, the numbered statements of the course (citation finder and cite check), graduated
 * hints, and proof review. Hints are written by the Claude API when it's open (lib/ai), otherwise
 * by the owner's scheduled Claude task (docs/scheduled-tasks.md), which also writes the reviews;
 * these actions only read them, ask for them, open one more hint and tick a comment.
 */
import { action, must } from "@/app/guard";
import { adminClient } from "@/lib/supabase/admin";
import { BUCKET, WEEK, sheetForTask } from "@/lib/sheetLink";
import { answerFor, semesterSlug } from "@/lib/assignmentFiles";
import { chapterUrl, getBooks } from "@/lib/books";
import { readingByCourse } from "@/lib/books";
import { NUMBER_LIKE, isStatementList, parseStatements, type Statement } from "@/lib/statements";
import { findSolutionNote, solutionNumbers } from "@/lib/submitCheck";
import type { SubmitCheck } from "@/lib/submitState";
import { PART, TAGS, hintLog, hintPart, missingParts, readLevels, type HintLogLine, type HintPart, type ProofReview, type ReviewComment, type ReviewTag } from "@/lib/studyTools";
import { coursesFor, getProgress, progressKey } from "@/lib/progress";
import { paceWindow, type PacePoint } from "@/lib/pace";
import { getChecks, getPaceLog, getQuestions, getSubmitStates } from "@/lib/trackerData";
import type { QStatus } from "@/lib/tracker";
import { getCourses } from "@/lib/userdata";
import { CURRENT_SEMESTER, addDays, daysBetween, formatHebrewDate, semester, todayInIsrael, typeLabel } from "@/lib/semester";
import { gate, nextRun, whenFor, type When } from "@/lib/ai/policy";
import { CHECKABLE, compareRounds, estimate, readResults, readSheetParts, weights, type Estimate, type PartResult, type Rounds, type SheetPoints } from "@/lib/solutionCheck";
import { adminStore } from "@/lib/ai/run";
import { israelNow } from "@/lib/privateFeed";
import type { ActionCtx, Failed } from "@/app/guard";

const CODE = /^\d{5}$/;
const N = /^\d{1,3}$/;
const UUID = /^[0-9a-f-]{36}$/;
const missing = (msg: string) => /does not exist|schema cache|column/i.test(msg);
const NOT_READY = "התכונה תעבוד אחרי עדכון מסד הנתונים";
type Sb = ActionCtx["supabase"];

// ---------- the assignment's progress, for the focus timer ----------

export interface FocusProgress {
  code: string;
  color: string;
  n: string;
  /** ממ״ן 04 */
  label: string;
  /** 3.12 */
  dueLabel: string;
  due: string;
  daysLeft: number;
  questions: { q: number; status: QStatus }[];
  checks: string[];
  pace: PacePoint[];
  window: { start: string; target: string } | null;
  /** the sheet's parts and what the solution has (null when it couldn't be read) */
  state: SubmitCheck | null;
}

/**
 * Where I am in the course's current file assignment: assignment n when it is one, else the next
 * one due that isn't submitted or waived. Null when the course has none open.
 */
export async function getFocusProgress(input: { courseCode: string | null; n?: string | null }): Promise<FocusProgress | null | Failed> {
  return action("getFocusProgress", async () => {
    const code = input.courseCode && CODE.test(input.courseCode) ? input.courseCode : null;
    if (!code) return null;
    const progress = await getProgress();
    const course = coursesFor(progress, await getCourses()).find((c) => c.code === code);
    if (!course) return null;
    const today = todayInIsrael();
    const files = course.assignments.filter((a) => a.type === "file");
    const closed = (n: string) => ["submitted", "skipped"].includes(progress[progressKey(code, n)]?.status ?? "");
    const a =
      files.find((x) => x.n === input.n) ??
      files.filter((x) => x.due >= today && !closed(x.n)).sort((x, y) => x.due.localeCompare(y.due))[0];
    if (!a) return null;
    // reading the sheet may fill the question list, so the questions are read after it
    const states = await getSubmitStates(code, [a.n], course.assignments);
    const [questions, checks, pace] = await Promise.all([getQuestions(code), getChecks(code), getPaceLog(code)]);
    return {
      code,
      color: course.color,
      n: a.n,
      label: `${typeLabel[a.type]} ${a.n}`,
      dueLabel: formatHebrewDate(a.due, { day: "numeric", month: "numeric" }),
      due: a.due,
      daysLeft: daysBetween(today, a.due),
      questions: questions[a.n] ?? [],
      checks: checks[a.n] ?? [],
      pace: pace[a.n] ?? [],
      window: paceWindow(course.assignments, a.n, CURRENT_SEMESTER.starts),
      state: states[a.n] ?? null,
    };
  });
}

// ---------- the course's books, next to the sheet ----------

export interface CourseBooks {
  books: { id: string; title: string; chapters: { idx: number; title: string; done: boolean }[] }[];
  /** where to open: the chapter I'm in the middle of */
  reading: { bookId: string; idx: number } | null;
}

export async function getCourseBooks(code: string): Promise<CourseBooks | Failed> {
  return action("getCourseBooks", async () => {
    if (!CODE.test(code)) throw new Error("קורס לא תקין");
    const books = await getBooks(code);
    const r = readingByCourse(books)[code] ?? null;
    return {
      books: books.map((b) => ({ id: b.id, title: b.title, chapters: b.chapters.map((c) => ({ idx: c.idx, title: c.title, done: !!c.done_at })) })),
      reading: r ? { bookId: r.bookId, idx: r.idx } : null,
    };
  });
}

// ---------- numbered statements: citation finder and cite check ----------

/** The course's numbered definitions and theorems, from the books' own lists, in order. */
async function loadStatements(supabase: ActionCtx["supabase"], code: string): Promise<Statement[]> {
  const books = await getBooks(code);
  let lists = books.flatMap((b) => b.chapters.filter((c) => isStatementList(c.title)).map((c) => ({ b, c })));
  // a booklet of its own ("חוברת הגדרות ומשפטים") has every volume's list: no need for the volumes' copies
  const booklets = lists.filter((x) => isStatementList(x.b.title));
  if (booklets.length) lists = booklets;
  if (!lists.length) return [];
  const { data, error } = await supabase
    .from("book_chapters")
    .select("id, text_content")
    .in("id", lists.map((x) => x.c.id));
  if (error) throw new Error(error.message);
  const textOf = new Map((data ?? []).map((r) => [r.id as string, (r.text_content as string | null) ?? ""]));
  const out: Statement[] = [];
  const seen = new Set<string>();
  for (const { b, c } of lists.sort((x, y) => x.b.position - y.b.position || x.c.idx - y.c.idx)) {
    const parsed = parseStatements(textOf.get(c.id) ?? "");
    // the same list printed in two books: the first one wins
    if (parsed.length && parsed.every((s) => seen.has(s.num))) continue;
    for (const s of parsed) {
      seen.add(s.num);
      out.push({ ...s, bookId: b.id, bookTitle: b.title, chapterId: c.id, chapterIdx: c.idx });
    }
  }
  return out;
}

export async function getStatements(code: string): Promise<Statement[] | Failed> {
  return action("getStatements", async ({ supabase }) => {
    if (!CODE.test(code)) throw new Error("קורס לא תקין");
    return loadStatements(supabase, code);
  });
}

/** A signed link (1 hour) to one of my book chapters, to draw a statement as printed. */
export async function getChapterUrl(chapterId: string): Promise<string | null | Failed> {
  return action("getChapterUrl", async ({ supabase }) => {
    if (!UUID.test(chapterId)) throw new Error("פרק לא תקין");
    // RLS: only my own chapter comes back
    const { data } = await supabase.from("book_chapters").select("storage_path").eq("id", chapterId).maybeSingle();
    return data?.storage_path ? chapterUrl(data.storage_path as string) : null;
  });
}

/** My solution to assignment n among the synced Notability notes (the same pick as "ready to submit"). */
async function solutionNote(supabase: Sb, userId: string, code: string, n: string) {
  const course = (await getCourses()).find((c) => c.code === code);
  if (!course?.assignments.some((a) => a.n === n && a.type === "file")) throw new Error("מטלה לא מוכרת");
  const { data: notes } = await supabase
    .from("notes")
    .select("id, name, folder, course_code, url, modified_at")
    .match({ user_id: userId, course_code: code })
    .order("modified_at", { ascending: false })
    .limit(200);
  return findSolutionNote(notes ?? [], code, solutionNumbers(course.assignments, n), addDays(CURRENT_SEMESTER.starts, 1));
}

export interface CiteSource {
  /** my solution note, or null when none was found */
  note: { name: string; url: string | null; modified: string | null; read: boolean } | null;
  /** everything in its recognised text that looks like a statement number ("2.30", "13.18") */
  tokens: string[];
}

/** The number-like pieces of my solution's recognised text; the browser matches them to the list. */
export async function getCiteSource(code: string, n: string): Promise<CiteSource | Failed> {
  return action("getCiteSource", async ({ supabase, userId }) => {
    if (!CODE.test(code) || !N.test(n)) throw new Error("מטלה לא תקינה");
    const note = await solutionNote(supabase, userId, code, n);
    if (!note) return { note: null, tokens: [] };
    const { data } = await supabase.from("notes").select("text_content").match({ id: note.id, user_id: userId }).maybeSingle();
    const text = ((data?.text_content as string | null) ?? "").slice(0, 200_000);
    const tokens = [...new Set([...text.matchAll(NUMBER_LIKE)].map((m) => m[0]))].slice(0, 400);
    return { note: { name: note.name.replace(/\.pdf$/i, ""), url: note.url, modified: note.modified_at, read: !!text.trim() }, tokens };
  });
}

// ---------- graduated hints ----------

const HINT_COLS = "n, part, topic, levels, revealed, revealed_at";

export interface Hints {
  /** hints are written only in the owner's account */
  available: boolean;
  /** none yet, and the request to write them is recorded */
  requested: boolean;
  /** when they will be written: right now, or by the next scheduled run */
  when: When | null;
  /** the saved request, for /api/ai/run when it can be answered now */
  requestId: string | null;
  /** parts of the sheet that have no hints although the others do */
  missing: string[];
  /** the assignment has no sheet of its own to write hints from */
  noSheet: boolean;
  /** why the last attempt to write them failed, as the scheduled task reported it */
  error: string | null;
  parts: HintPart[];
}

type HintKey = { user_id: string; course_code: string; semester: string; n: string };

/** Records (or renews) the request to write hints: the sheet's part keys and a week-long link to it. */
async function recordHintRequest(supabase: Sb, key: HintKey): Promise<Pick<Hints, "requested" | "noSheet">> {
  const course = (await getCourses()).find((c) => c.code === key.course_code);
  if (!course?.assignments.some((a) => a.n === key.n && a.type === "file")) throw new Error("מטלה לא מוכרת");
  const sheet = await sheetForTask(supabase, key.course_code, key.n);
  if (!sheet) return { requested: false, noSheet: true };
  const state = (await getSubmitStates(key.course_code, [key.n], course.assignments))[key.n];
  const parts = state?.questions.flatMap((q) => q.items.map((i) => i.key)) ?? [];
  const { error } = await supabase.from("hint_requests").upsert({ ...key, parts, sheet_url: sheet.url, sheet_url_at: new Date().toISOString(), error: null });
  return { requested: !error, noSheet: false };
}

/** Puts the assignment on the AI request list (or finds it there) and says when it will be answered. */
async function queueHints(key: HintKey): Promise<Pick<Hints, "when" | "requestId">> {
  const now = israelNow();
  try {
    const store = adminStore(adminClient()!);
    const subject = { course: key.course_code, semester: key.semester, n: key.n };
    const id = await store.open(key.user_id, "hints", hintSubject(key), subject);
    const [row, state, spent] = await Promise.all([store.get(id), store.state(key.user_id), store.spent(key.user_id)]);
    return { when: whenFor(gate(state, spent, { date: now.date, iso: new Date().toISOString() }), row?.attempts ?? 0, now.minutes), requestId: id };
  } catch (e) {
    // the overnight task still finds the request in hint_requests
    console.error("[queueHints]", e);
    return { when: "morning", requestId: null };
  }
}
const hintSubject = (k: HintKey) => `${k.course_code}|${k.semester}|${k.n}`;
const NOT_ASKED = { requested: false, noSheet: false, error: null, when: null, requestId: null, missing: [] as string[] };

/**
 * The hints of an assignment (only the opened ones travel). In the owner's account, opening this
 * on an assignment without hints records the request to write them, and renews its link to the
 * sheet when it gets old. With `asked` (a request already started) it only looks: it never asks again.
 */
export async function getHints(code: string, n: string, asked?: string): Promise<Hints | Failed> {
  return action("getHints", async ({ supabase, userId, isAdmin }) => {
    if (!CODE.test(code) || !N.test(n)) throw new Error("מטלה לא תקינה");
    const key = { user_id: userId, course_code: code, semester: semester.semester, n };
    const { data, error } = await supabase.from("assignment_hints").select(HINT_COLS).match(key);
    if (error) throw new Error(missing(error.message) ? NOT_READY : error.message);
    if (data?.length || !isAdmin) {
      const { data: q } = data?.length ? await supabase.from("hint_requests").select("parts").match(key).maybeSingle() : { data: null };
      const missing = missingParts((q?.parts as string[] | undefined) ?? [], (data ?? []).map((r) => r.part as string));
      return { ...NOT_ASKED, available: isAdmin, parts: (data ?? []).map(hintPart), missing };
    }

    if (asked) {
      if (!UUID.test(asked)) throw new Error("בקשה לא תקינה");
      const { data: r } = must(await supabase.from("ai_requests").select("status, attempts, error").eq("id", asked).maybeSingle());
      const got = { ...NOT_ASKED, available: true, requested: true, requestId: asked, parts: [] };
      if (r?.status === "failed") return { ...got, error: (r.error as string | null) ?? "משהו השתבש" };
      // tried and put back: it waits for the scheduled run (or the next tick, if that comes first)
      const back = r?.status === "waiting" && (r.attempts as number) > 0;
      return { ...got, when: back ? nextRun(israelNow().minutes) : "now" };
    }

    const { data: request } = await supabase.from("hint_requests").select("sheet_url_at, error").match(key).maybeSingle();
    // a failed request waits for "try again"; a waiting one is renewed when its link is 4 days old
    const { data: last } = await supabase
      .from("ai_requests")
      .select("status, error")
      .match({ user_id: userId, kind: "hints", dedupe: hintSubject(key) })
      .order("requested_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const failed = (request?.error as string | null) || (last?.status === "failed" ? ((last.error as string | null) ?? "משהו השתבש") : null);
    if (failed) return { ...NOT_ASKED, available: true, requested: true, error: failed, parts: [] };
    const fresh = !!request?.sheet_url_at && Date.now() - new Date(request.sheet_url_at as string).getTime() < 4 * 24 * 3600 * 1000;
    const rec = fresh ? { requested: true, noSheet: false } : await recordHintRequest(supabase, key);
    return { ...NOT_ASKED, available: true, parts: [], ...rec, ...(rec.requested && (await queueHints(key))) };
  });
}

/** "Try again" after the task reported a failure: a fresh link, the error cleared. */
export async function retryHints(code: string, n: string): Promise<Hints | Failed> {
  return action("retryHints", async ({ supabase, userId, isAdmin }) => {
    if (!CODE.test(code) || !N.test(n)) throw new Error("מטלה לא תקינה");
    if (!isAdmin) throw new Error("רמזים נכתבים כרגע רק בחשבון הראשי");
    const key = { user_id: userId, course_code: code, semester: semester.semester, n };
    const rec = await recordHintRequest(supabase, key);
    return { ...NOT_ASKED, available: true, parts: [], ...rec, ...(rec.requested && (await queueHints(key))) };
  });
}

/** Opens the next hint of one part and returns the part with it. Opening is remembered. */
export async function revealHint(code: string, n: string, part: string): Promise<HintPart | Failed> {
  return action("revealHint", async ({ supabase, userId }) => {
    if (!CODE.test(code) || !N.test(n) || !PART.test(part)) throw new Error("סעיף לא תקין");
    const key = { user_id: userId, course_code: code, semester: semester.semester, n, part };
    const { data, error } = await supabase.from("assignment_hints").select(HINT_COLS).match(key).maybeSingle();
    if (error) throw new Error(missing(error.message) ? NOT_READY : error.message);
    if (!data) throw new Error("לסעיף הזה עוד אין רמזים");
    const total = readLevels(data.levels).length;
    const next = Math.min(total, (data.revealed ?? 0) + 1);
    if (next === (data.revealed ?? 0)) return hintPart(data);
    const at = new Date().toISOString();
    must(await supabase.from("assignment_hints").update({ revealed: next, revealed_at: at }).match(key));
    return hintPart({ ...data, revealed: next, revealed_at: at });
  });
}

/** Every part of the course's assignments this semester where I opened a hint. */
export async function getHintLog(code: string): Promise<HintLogLine[] | Failed> {
  return action("getHintLog", async ({ supabase, userId }) => {
    if (!CODE.test(code)) throw new Error("קורס לא תקין");
    const { data, error } = await supabase.from("assignment_hints").select(HINT_COLS).match({ user_id: userId, course_code: code, semester: semester.semester }).gt("revealed", 0);
    if (error) {
      if (missing(error.message)) return [];
      throw new Error(error.message);
    }
    return hintLog(data ?? []);
  });
}

// ---------- proof review ----------

export interface ProofReviewState {
  /** reviews are written only in the owner's account */
  available: boolean;
  /** my synced Notability solution, when there is one (only to tell that it changed since the upload) */
  note: { name: string; url: string | null; modified: string | null } | null;
  review: ProofReview | null;
  /** a check that is waiting or running: when it will be answered, and the request for /api/ai/run */
  ai: { when: When; requestId: string; resume: boolean } | null;
  /** the file I saved as my submission; `ok`: it's a kind the check can read */
  submitted: { name: string; ok: boolean } | null;
  /** the grade range and the parts behind it, when the last check has them */
  score: { estimate: Estimate | null; parts: (PartResult & { weight: number })[]; before: Estimate | null; rounds: Rounds | null; grade: number | null } | null;
}

const TAG_SET = new Set<ReviewTag>(TAGS);

/** The latest file I saved as what I submitted. */
async function submittedFile(supabase: Sb, userId: string, code: string, n: string): Promise<{ name: string; path: string } | null> {
  const { data } = await supabase.from("assignment_files").select("n, kind, name, path").match({ user_id: userId, course_code: code, semester: semester.semester, n, kind: "answer" }).not("path", "is", null).order("created_at");
  const f = answerFor((data ?? []) as { n: string; kind: "answer"; name: string; path: string }[], n);
  return f && { name: f.name, path: f.path };
}

async function reviewState(supabase: Sb, userId: string, isAdmin: boolean, code: string, n: string): Promise<ProofReviewState> {
  const note = await solutionNote(supabase, userId, code, n);
  const shown = note ? { name: note.name.replace(/\.pdf$/i, ""), url: note.url, modified: note.modified_at } : null;
  const answer = await submittedFile(supabase, userId, code, n);
  const submitted = answer && { name: answer.name, ok: CHECKABLE.test(answer.path) };
  const { data: row, error } = await supabase
    .from("proof_reviews")
    .select("id, status, summary, error, requested_at, done_at, note_modified_at, solution_name, sheet_parts, result, draft")
    .match({ user_id: userId, course_code: code, semester: semester.semester, n })
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (missing(error.message)) return { available: isAdmin, note: shown, review: null, ai: null, score: null, submitted };
    throw new Error(error.message);
  }
  if (!row) return { available: isAdmin, note: shown, review: null, ai: null, score: null, submitted };
  const asked = row.status === "pending" ? await checkRequest(supabase, userId, code, n, !!row.draft) : null;
  const { data: rows } = await supabase.from("proof_review_comments").select("id, part, page, line, tag, comment, resolved, lost, sure").eq("review_id", row.id).order("position");
  const comments: ReviewComment[] = (rows ?? [])
    .filter((c) => TAG_SET.has(c.tag as ReviewTag))
    .map((c) => ({ id: c.id as string, part: c.part as string | null, page: c.page as number | null, line: c.line as string | null, tag: c.tag as ReviewTag, comment: c.comment as string, resolved: !!c.resolved, lost: (c.lost as number | null) ?? null, sure: c.sure !== false }));
  const read = row.note_modified_at ? new Date(row.note_modified_at as string).getTime() : 0;
  return {
    available: isAdmin,
    note: shown,
    review: {
      id: row.id as string,
      file: (row.solution_name as string | null) ?? "",
      status: asked?.failed ? "failed" : (row.status as ProofReview["status"]),
      requestedAt: row.requested_at as string,
      doneAt: row.done_at as string | null,
      summary: row.summary as string | null,
      error: asked?.failed ?? (row.error as string | null),
      stale: !!note?.modified_at && !!read && new Date(note.modified_at).getTime() > read,
      comments,
    },
    submitted,
    ai: asked?.ai ?? null,
    score: row.status === "done" ? await scoreOf(supabase, userId, code, n, row) : null,
  };
}

/** The AI request behind an uploaded solution: when it will be answered, or why it failed. */
async function checkRequest(supabase: Sb, userId: string, code: string, n: string, resume: boolean): Promise<{ ai: ProofReviewState["ai"]; failed: string | null } | null> {
  const { data: r } = await supabase
    .from("ai_requests")
    .select("id, status, attempts, error")
    .match({ user_id: userId, kind: "check", dedupe: `${code}|${semester.semester}|${n}` })
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!r) return null;
  if (r.status === "failed") return { ai: null, failed: (r.error as string | null) ?? "משהו השתבש" };
  const admin = adminClient();
  if (r.status === "running" || !admin) return { ai: { when: r.status === "running" ? "now" : nextRun(israelNow().minutes), requestId: r.id as string, resume: false }, failed: null };
  const store = adminStore(admin);
  const [state, spent] = await Promise.all([store.state(userId), store.spent(userId)]);
  const now = israelNow();
  const when = whenFor(gate(state, spent, { date: now.date, iso: new Date().toISOString() }), r.attempts as number, now.minutes);
  // some of it is already read: the next run goes on from there
  return { ai: { when, requestId: r.id as string, resume: resume && when === "now" }, failed: null };
}

/** The grade range of a finished check, next to the one before it and to the real grade. */
async function scoreOf(supabase: Sb, userId: string, code: string, n: string, row: { id: unknown; requested_at: unknown; sheet_parts: unknown; result: unknown }): Promise<ProofReviewState["score"]> {
  const parts = readResults(row.result);
  if (!parts.length) return null;
  const sheet = readSheetParts(row.sheet_parts);
  const key = { user_id: userId, course_code: code, semester: semester.semester, n };
  const [{ data: prev }, { data: p }] = await Promise.all([
    supabase.from("proof_reviews").select("sheet_parts, result").match({ ...key, status: "done" }).not("result", "is", null).lt("requested_at", row.requested_at as string).order("requested_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("assignment_progress").select("grade").match(key).maybeSingle(),
  ]);
  const before = readResults(prev?.result);
  const { of } = weights(parts, sheet);
  return {
    estimate: estimate(parts, sheet),
    parts: parts.map((r) => ({ ...r, weight: of.get(r.part) ?? 0 })),
    before: estimate(before, readSheetParts(prev?.sheet_parts)),
    rounds: compareRounds(before, parts),
    grade: (p?.grade as number | null | undefined) ?? null,
  };
}

export async function getProofReview(code: string, n: string): Promise<ProofReviewState | Failed> {
  return action("getProofReview", async ({ supabase, userId, isAdmin }) => {
    if (!CODE.test(code) || !N.test(n)) throw new Error("מטלה לא תקינה");
    return reviewState(supabase, userId, isAdmin, code, n);
  });
}

/**
 * Queues a review of the PDF I just uploaded (exported from Notability; `file.path` is where the
 * signed upload put it, in my folder of the course). One waiting request per assignment: asking
 * again replaces its file. Earlier copies of this assignment's solution are removed from storage.
 * Without a file it takes the one I saved as my submission.
 */
export async function requestProofReview(code: string, n: string, file: { path: string; name: string } | null): Promise<ProofReviewState | Failed> {
  return action("requestProofReview", async ({ supabase, userId, isAdmin }) => {
    if (!CODE.test(code) || !N.test(n)) throw new Error("מטלה לא תקינה");
    if (!isAdmin) throw new Error("בדיקת פתרונות זמינה כרגע רק בחשבון הראשי");
    const folder = `${userId}/${code}/${semesterSlug(semester.semester)}/`;
    const source = file ?? (await submittedFile(supabase, userId, code, n));
    if (!source) throw new Error("לא שמור כאן קובץ שהגשת למטלה הזו");
    let path = String(source.path ?? "");
    if (!path.startsWith(folder) || path.includes("..")) throw new Error("נתיב לא תקין");
    if (!CHECKABLE.test(path)) throw new Error("אפשר לבדוק קובץ PDF או Word (docx)");
    const admin = adminClient();
    if (!admin) throw new Error("העלאת קבצים לא מוגדרת באתר (חסר מפתח שרת)");
    if (!file) {
      // a copy of its own: the check deletes its older files, and my submission must stay
      const copy = `${folder}${Date.now().toString(36)}-check${path.match(CHECKABLE)![0].toLowerCase()}`;
      const { error } = await admin.storage.from(BUCKET).copy(path, copy);
      if (error) throw new Error("לא הצלחתי לפתוח את הקובץ שהגשת. נסו להעלות אותו כאן.");
      path = copy;
    }
    const key = { user_id: userId, course_code: code, semester: semester.semester, n };
    const { data: before, error } = await supabase.from("proof_reviews").select("id, status, solution_path").match(key);
    if (error) throw new Error(missing(error.message) ? NOT_READY : error.message);
    const { data: signed } = await admin.storage.from(BUCKET).createSignedUrl(path, WEEK);
    if (!signed?.signedUrl) throw new Error("הקובץ לא נמצא אחרי ההעלאה. נסו שוב.");
    // the note is optional here: it only lets the tab say later that the solution changed
    const note = await solutionNote(supabase, userId, code, n).catch(() => null);
    const sheet = await sheetForTask(supabase, code, n);
    const check = sheet ? (await getSubmitStates(code, [n], (await getCourses()).find((c) => c.code === code)?.assignments ?? []))[n] : null;
    const sheet_parts: SheetPoints[] = check?.questions.flatMap((q) => q.items.map((i) => ({ part: i.key, points: q.points }))) ?? [];
    const row = {
      solution_path: path,
      solution_name: String(source.name ?? "").trim().slice(0, 200) || "פתרון",
      solution_url: signed.signedUrl,
      note_id: note?.id ?? null,
      note_modified_at: note?.modified_at ?? null,
      sheet_url: sheet?.url ?? null,
      sheet_parts,
      // what was read from an earlier file says nothing about this one
      draft: null,
      requested_at: new Date().toISOString(),
    };
    const waiting = (before ?? []).find((r) => r.status === "pending");
    if (waiting) must(await supabase.from("proof_reviews").update(row).eq("id", waiting.id));
    else must(await supabase.from("proof_reviews").insert({ ...key, ...row }));
    const old = (before ?? []).map((r) => r.solution_path as string).filter((p) => p && p !== path);
    if (old.length) await admin.storage.from(BUCKET).remove(old).catch(() => {});
    const id = await adminStore(admin).open(userId, "check", `${code}|${semester.semester}|${n}`, { course: code, semester: semester.semester, n });
    // a new file gets its own tries
    must(await admin.from("ai_requests").update({ attempts: 0, requested_at: row.requested_at }).match({ id, status: "waiting" }));
    return reviewState(supabase, userId, isAdmin, code, n);
  });
}

export async function setReviewCommentResolved(id: string, resolved: boolean): Promise<boolean | Failed> {
  return action("setReviewCommentResolved", async ({ supabase, userId }) => {
    if (!UUID.test(id)) throw new Error("הערה לא תקינה");
    must(await supabase.from("proof_review_comments").update({ resolved: !!resolved }).match({ id, user_id: userId }));
    return !!resolved;
  });
}
