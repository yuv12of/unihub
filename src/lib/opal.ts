/**
 * Opal's assignment system (mod/ouilassign): reading a course's assignment list and a ממ"ן's page, and
 * checking what the bookmark sends to Unihub. Pure and client-safe.
 *
 * Recon 11.12.2026 (owner signed in):
 * - list: /mod/ouilassign/index.php?id=<course> → li rows; h3 a → own page (ouilassign/view.php or
 *   quiz/view.php for online ones), its first span = "01"; [ouilassign-status] = checked | checking | wait |
 *   submitted (online, not yet graded) | notsubmitted; [index-item=grade] = the grade or "-".
 * - ממ"ן page: "מרכיבי הציון" = .ouilassign_section_row_grade_item (name, "15 נק'"); the checked file =
 *   #ouilassigntype_file_feedbacks_list_annotated a[data-viewtype=editpdf] (data-filepath = file number),
 *   whose download (editpdf/download.php) is the PDF with the tutor's pen marks drawn in; the submission id
 *   is in the submitted file's viewfile.php path and in the page's {"submission":N}.
 * - No CSP and no Cross-Origin-Opener-Policy: a bookmark can run a script and hand data to a window it opened.
 *
 * parseOpalIndex, parseOpalView and checkedDownloadUrl are sent to Opal as part of /opal-sync.js
 * (lib/opalScript), so each must stay self-contained: no imports, no module constants, no calls to each other.
 */

export const OPAL_ORIGIN = "https://opal.openu.ac.il";

export type OpalStatus = "checked" | "checking" | "wait" | "submitted" | "notsubmitted" | "other";
export const OPAL_STATUSES: OpalStatus[] = ["checked", "checking", "wait", "submitted", "notsubmitted", "other"];
export const OPAL_STATUS_LABEL: Record<OpalStatus, string> = { checked: "נבדק", checking: "בבדיקה", wait: "ממתין לבדיקה", submitted: "הוגש", notsubmitted: "טרם הוגש", other: "" };

export interface OpalRow {
  n: string;
  kind: "file" | "online";
  url: string;
  status: OpalStatus;
  grade: number | null;
}

export interface OpalPart {
  name: string;
  points: number;
}

export interface OpalItem extends OpalRow {
  code: string;
  /** "מרכיבי הציון" (checked file assignments) */
  parts: OpalPart[];
  /** the page offers a checked (marked-up) file */
  hasChecked: boolean;
}

/** A course's assignment list → its rows. Self-contained (runs on Opal too). */
export function parseOpalIndex(doc: ParentNode): OpalRow[] {
  const out: OpalRow[] = [];
  const known = ["checked", "checking", "wait", "submitted", "notsubmitted"];
  for (const a of Array.from(doc.querySelectorAll('h3 a[href*="/mod/ouilassign/view.php"], h3 a[href*="/mod/quiz/view.php"]'))) {
    const href = a.getAttribute("href") ?? "";
    const id = href.match(/view\.php\?id=(\d+)/)?.[1];
    const n = (a.querySelector("span")?.textContent ?? "").trim();
    if (!id || !/^\d{1,3}$/.test(n)) continue;
    const quiz = /\/mod\/quiz\//.test(href);
    const li = a.closest("li");
    const st = li?.querySelector("[ouilassign-status]")?.getAttribute("ouilassign-status") ?? "";
    const g = (li?.querySelector("[index-item=grade]")?.textContent ?? "").replace("ציון", "").trim();
    const grade = /^\d{1,3}(\.\d+)?$/.test(g) ? Math.round(Number(g)) : null;
    out.push({
      n: n.padStart(2, "0"),
      kind: quiz ? "online" : "file",
      url: `https://opal.openu.ac.il/mod/${quiz ? "quiz" : "ouilassign"}/view.php?id=${id}`,
      status: (known.includes(st) ? st : "other") as OpalStatus,
      grade: grade !== null && grade >= 0 && grade <= 100 ? grade : null,
    });
  }
  return out;
}

/** A ממ"ן's page → the submission, the points per question, and the checked (marked-up) files. Self-contained. */
export function parseOpalView(doc: ParentNode & { documentElement?: Element }): { submission: string | null; parts: OpalPart[]; checkedFiles: { filenum: string; name: string }[] } {
  const fromPath = doc.querySelector('a[href*="/type/file/viewfile.php/"]')?.getAttribute("href")?.match(/viewfile\.php\/\d+\/\d+\/(\d+)\//)?.[1];
  const html = (doc as Document).documentElement?.innerHTML ?? "";
  const submission = fromPath ?? html.match(/"submission"\s*:\s*(\d+)/)?.[1] ?? null;
  const parts: OpalPart[] = [];
  for (const li of Array.from(doc.querySelectorAll(".ouilassign_section_row_grade_item"))) {
    const name = (li.querySelector(".ouilassign_section_row_grade_name")?.textContent ?? "").trim().slice(0, 40);
    const pts = (li.querySelector(".ouilassign_section_row_grade_grade")?.textContent ?? "").match(/\d+(\.\d+)?/)?.[0];
    if (name && pts !== undefined) parts.push({ name, points: Number(pts) });
  }
  const checkedFiles: { filenum: string; name: string }[] = [];
  for (const a of Array.from(doc.querySelectorAll('#ouilassigntype_file_feedbacks_list_annotated a[data-viewtype="editpdf"]'))) {
    const filenum = a.getAttribute("data-filepath") ?? "";
    if (/^\d{1,3}$/.test(filenum)) checkedFiles.push({ filenum, name: (a.textContent ?? "").trim().slice(0, 150) || `checked-${filenum}` });
  }
  return { submission, parts: parts.slice(0, 20), checkedFiles };
}

/** The download of a checked file: the PDF with the tutor's pen marks drawn in. Self-contained. */
export function checkedDownloadUrl(submission: string, filenum: string): string {
  return `https://opal.openu.ac.il/mod/ouilassign/view/editpdf/download.php?submissionid=${encodeURIComponent(submission)}&filenum=${encodeURIComponent(filenum)}&forcedownload=1`;
}

export const isOpalCourseList = (url: string) => /^https:\/\/opal\.openu\.ac\.il\/mod\/ouilassign\/index\.php\?id=\d+$/.test(url);
const isOpalPage = (url: unknown) => typeof url === "string" && /^https:\/\/opal\.openu\.ac\.il\/mod\/(ouilassign|quiz)\/view\.php\?id=\d+$/.test(url);

const MAX_BYTES = 50 * 1024 * 1024;
const isPdf = (b: unknown): b is ArrayBuffer =>
  b instanceof ArrayBuffer && b.byteLength >= 5 && b.byteLength <= MAX_BYTES && new TextDecoder().decode(new Uint8Array(b, 0, 5)) === "%PDF-";

export interface OpalFile {
  code: string;
  n: string;
  name: string;
  bytes: ArrayBuffer;
}

/**
 * What the bookmark posts from Opal, checked: only from Opal, only my courses; a link off Opal or a bad
 * grade/status is dropped from that row (not the row); files only for my file assignments, PDFs only.
 */
export function cleanOpalMessage(origin: string, data: unknown, mine: { code: string; files: string[] }[]): { items: OpalItem[]; files: OpalFile[] } | null {
  if (origin !== OPAL_ORIGIN || !data || typeof data !== "object") return null;
  const d = data as { type?: unknown; items?: unknown; files?: unknown };
  if (d.type !== "unihub-opal" || !Array.isArray(d.items)) return null;
  const course = (code: unknown) => mine.find((m) => m.code === code);
  const items: OpalItem[] = [];
  for (const raw of d.items.slice(0, 200)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const n = String(r.n ?? "");
    if (!course(r.code) || !/^\d{2,3}$/.test(n)) continue;
    const grade = typeof r.grade === "number" && Number.isInteger(r.grade) && r.grade >= 0 && r.grade <= 100 ? r.grade : null;
    const parts = Array.isArray(r.parts)
      ? (r.parts as unknown[])
          .slice(0, 20)
          .map((p) => (p ?? {}) as Record<string, unknown>)
          .filter((p) => typeof p.name === "string" && p.name.trim() && typeof p.points === "number" && p.points >= 0 && p.points <= 100)
          .map((p) => ({ name: String(p.name).trim().slice(0, 40), points: Number(p.points) }))
      : [];
    items.push({
      code: String(r.code),
      n,
      kind: r.kind === "online" ? "online" : "file",
      url: isOpalPage(r.url) ? (r.url as string) : (null as unknown as string),
      status: OPAL_STATUSES.includes(r.status as OpalStatus) ? (r.status as OpalStatus) : "other",
      grade,
      parts,
      hasChecked: r.hasChecked === true,
    });
  }
  const files: OpalFile[] = [];
  for (const raw of Array.isArray(d.files) ? d.files.slice(0, 20) : []) {
    const f = (raw ?? {}) as Record<string, unknown>;
    const n = String(f.n ?? "");
    if (!course(f.code)?.files.includes(n) || !isPdf(f.bytes)) continue;
    const name = String(f.name ?? "").trim().slice(0, 150) || `checked-${n}`;
    files.push({ code: String(f.code), n, name: /\.pdf$/i.test(name) ? name : `${name}.pdf`, bytes: f.bytes });
  }
  return { items, files };
}

/**
 * What an Opal sync writes: every grade Opal shows (my progress); for checked file assignments, the
 * checked row's grade, and "done" when the tutor returned no marked-up file (nothing to read).
 */
export function planOpalSync(
  items: OpalItem[],
  checkedRows: { course_code: string; n: string; status: string }[],
): { grades: { code: string; n: string; grade: number }[]; checked: { code: string; n: string; grade: number | null; status: "done" | null }[] } {
  const grades = items.filter((i) => i.grade !== null).map((i) => ({ code: i.code, n: i.n, grade: i.grade as number }));
  const checked = items
    .filter((i) => i.kind === "file" && i.status === "checked")
    .map((i) => {
      const row = checkedRows.find((r) => r.course_code === i.code && r.n === i.n);
      const noFile = !i.hasChecked && (!row || row.status === "waiting_file");
      return { code: i.code, n: i.n, grade: i.grade, status: noFile ? ("done" as const) : null };
    });
  return { grades, checked };
}
