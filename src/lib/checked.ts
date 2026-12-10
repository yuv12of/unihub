/**
 * Checked assignments: the tutor's checked PDF of a ממ"ן, read overnight into notes per question.
 * Pure and client-safe: row states, the storage path, the push, the bookmark handoff and the list of
 * mistakes to go over before the exam. Spec: docs/superpowers/specs/2026-12-09-checked-assignments-design.md
 */
import { semesterSlug } from "@/lib/assignmentFiles";
import { semester } from "@/lib/semester";
import type { PushItem } from "@/lib/push";
import type { HintLogLine } from "@/lib/studyTools";

export type CheckedStatus = "waiting_file" | "pending" | "done" | "failed";
export type NoteKind = "mistake" | "missing" | "presentation" | "praise";
export const NOTE_KINDS: NoteKind[] = ["mistake", "missing", "presentation", "praise"];

export interface CheckedNote {
  id: string;
  part: string | null;
  page: number | null;
  pointsLost: number | null;
  /** the tutor's words, as written */
  tutorNote: string;
  /** my line the note points at */
  myLine: string | null;
  kind: NoteKind;
  /** Claude's "what to learn from this" */
  takeaway: string | null;
  understood: boolean;
}

export interface CheckedState {
  /** the checked file and its reading are the owner's only */
  available: boolean;
  status: CheckedStatus | null;
  grade: number | null;
  fileName: string | null;
  /** a 1-hour link to the checked PDF */
  viewUrl: string | null;
  error: string | null;
  /** when the grading mail opened the row (waiting for the file) */
  waitingSince: string | null;
  /** the course's page in the OU assignment system */
  ouUrl: string;
  notes: CheckedNote[];
}

/**
 * The host of the OU assignment system (Opal's "ouilassign" module; each course's assignments_url points
 * there), where the bookmark hands the checked file over. PROVISIONAL until the recon (plan Task 0)
 * confirms where the checked files themselves are served.
 */
export const OU_ASSIGNMENT_HOST = "opal.openu.ac.il";

/** Where to send the owner to fetch a checked file when the course has no assignments link of its own. */
export const OU_ASSIGNMENTS_FALLBACK = "https://opal.openu.ac.il/my/";

const MAX_BYTES = 50 * 1024 * 1024;
const DAY = 86_400_000;
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

/** The grading mail opens a row; a file always queues a reading; done/failed only end a pending one. */
export function nextStatus(current: CheckedStatus | null, event: "mail" | "file" | "done" | "failed"): CheckedStatus {
  if (event === "file") return "pending";
  if (event === "mail") return current ?? "waiting_file";
  if (current === "pending") return event;
  return current ?? "waiting_file";
}

export function checkedPath(uid: string, code: string, n: string, now: number): string {
  return `${uid}/${code}/${semesterSlug(semester.semester)}/${now.toString(36)}-checked-${n}.pdf`;
}

/** The stuck point a mistake opens: "ממ״ן 01 ש׳2א: <takeaway>". */
export function stuckTopic(label: string, part: string | null, takeaway: string): string {
  return `${label}${part ? ` ש׳${part}` : ""}: ${cut(takeaway.trim(), 120)}`;
}

export function pushFor(a: { label: string; short: string; grade: number | null; code: string; n: string }): PushItem {
  return {
    key: `checked|${a.code}|${a.n}`,
    title: `${a.label} ב${a.short} נבדק${a.grade === null ? "" : ` (${a.grade})`}`,
    body: "לחצו כדי להביא את הערות הבודק",
    url: `/courses/${a.code}/assignment/${a.n}?tool=checked`,
  };
}

/** Still no file two full days after the grading mail: one line on Today. */
export function needsNudge(row: { status: CheckedStatus; created_at: string }, nowIso: string): boolean {
  return row.status === "waiting_file" && Date.parse(nowIso) - Date.parse(row.created_at) >= 2 * DAY;
}

/**
 * What the bookmark posts from the OU page; anything else (other sites, other files) → null. The course
 * and number are optional (the receive page asks, see guessChecked); when sent, they must be valid.
 */
export function parseHandoff(origin: string, data: unknown): { name: string; bytes: ArrayBuffer; code: string | null; n: string | null; title: string } | null {
  if (origin !== `https://${OU_ASSIGNMENT_HOST}`) return null;
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.type !== "unihub-checked") return null;
  const code = d.code == null ? null : String(d.code);
  const n = d.n == null ? null : String(d.n);
  if ((code !== null && !/^\d{5}$/.test(code)) || (n !== null && !/^\d{1,3}$/.test(n))) return null;
  const bytes = d.bytes;
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 5 || bytes.byteLength > MAX_BYTES) return null;
  if (new TextDecoder().decode(new Uint8Array(bytes, 0, 5)) !== "%PDF-") return null;
  const raw = String(d.name ?? "").trim().slice(0, 200);
  const name = raw ? (/\.pdf$/i.test(raw) ? raw : `${raw}.pdf`) : `checked-${n}.pdf`;
  return { name, bytes, code, n, title: String(d.title ?? "").trim().slice(0, 200) };
}

/**
 * Which assignment the Opal page is about: "ממ״ן 12" + a course code in the title → that course's second
 * file assignment (OU numbers ממ"נים 11, 12, … in order); else the one assignment waiting for its file.
 */
export function guessChecked(title: string, files: { code: string; n: string }[], waiting: { course_code: string; n: string }[] = []): { code: string; n: string } | null {
  const code = [...title.matchAll(/(?<!\d)(\d{5})(?!\d)/g)].map((m) => m[1]).find((c) => files.some((f) => f.code === c));
  const num = title.match(/ממ["״']?ן\s*(\d{2})(?!\d)/)?.[1];
  if (code && num && Number(num) >= 11) {
    const hit = files.filter((f) => f.code === code)[Number(num) - 11];
    if (hit) return hit;
  }
  return waiting.length === 1 ? { code: waiting[0].course_code, n: waiting[0].n } : null;
}

export interface MistakeLine {
  n: string;
  part: string | null;
  topic: string;
  source: "hint" | "tutor";
  at: string | null;
  /** hint lines: how many of the part's hints I opened */
  hints: { opened: number; levels: number } | null;
}

/** What to go over before the exam: the tutor's mistakes first, then the parts where I opened hints. */
export function mistakeLog(
  hints: HintLogLine[],
  notes: { n: string; part: string | null; kind: NoteKind; takeaway: string | null; tutor_note: string; created_at: string }[],
): MistakeLine[] {
  const tutor: MistakeLine[] = notes
    .filter((x) => x.kind === "mistake" || x.kind === "missing")
    .map((x) => ({ n: x.n, part: x.part, topic: cut((x.takeaway ?? x.tutor_note).trim(), 120), source: "tutor" as const, at: x.created_at, hints: null }));
  const seen = new Set(tutor.map((t) => `${t.n}|${t.part ?? ""}`));
  const fromHints: MistakeLine[] = hints
    .filter((h) => !seen.has(`${h.n}|${h.part}`))
    .map((h) => ({ n: h.n, part: h.part, topic: h.topic ?? "", source: "hint" as const, at: h.at, hints: { opened: h.opened, levels: h.levels } }));
  return [...tutor, ...fromHints];
}

// ---------- attaching the checked file ----------

/** Null when the uploaded path is mine, of this course and semester, and a PDF; else the Hebrew error. */
export function checkFilePath(userId: string, code: string, path: string): string | null {
  if (!path.startsWith(`${userId}/${code}/${semesterSlug(semester.semester)}/`) || path.includes("..")) return "נתיב לא תקין";
  if (!/\.pdf$/i.test(path)) return "מעלים את המטלה הבדוקה כקובץ PDF";
  return null;
}

/**
 * What attaching a checked file writes to its row (the grade is never touched: it comes from the
 * mail), and which earlier file to remove from storage.
 */
export function planAttach(
  prev: { status: CheckedStatus; file_path: string | null } | null,
  file: { path: string; name: string },
  fileUrl: string,
  sheetUrl: string | null,
  nowIso: string,
): {
  row: { status: CheckedStatus; file_path: string; file_name: string; file_url: string; sheet_url: string | null; file_at: string; error: null; done_at: null };
  remove: string | null;
} {
  const raw = String(file.name ?? "").trim().slice(0, 200);
  return {
    row: {
      status: nextStatus(prev?.status ?? null, "file"),
      file_path: file.path,
      file_name: raw || "מטלה בדוקה.pdf",
      file_url: fileUrl,
      sheet_url: sheetUrl,
      file_at: nowIso,
      error: null,
      done_at: null,
    },
    remove: prev?.file_path && prev.file_path !== file.path ? prev.file_path : null,
  };
}
