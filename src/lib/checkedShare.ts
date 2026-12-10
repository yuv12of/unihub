/**
 * The "Unihub ממ״ן בדוק" Shortcut (share sheet → the checked PDF): its pick list and its signed
 * finish link. Server-side (node:crypto); the list and pick parsing are pure.
 */
import { signToken, unsignToken } from "@/lib/unitPractice/share";
import { typeLabel } from "@/lib/semester";

export interface CheckedShare {
  uid: string;
  code: string;
  n: string;
  path: string;
  name: string;
  exp: number;
}

const PURPOSE = "unihub-checked-share";
export const signCheckedShare = (p: CheckedShare, key: string) => signToken(PURPOSE, p, key);
export const unsignCheckedShare = (t: string, key: string) => unsignToken<CheckedShare>(PURPOSE, t, key);

/** { "ממ״ן 03 באינפי (מחכה)": "20474-03", … }: assignments waiting for their file first. */
export function checkedChoices(assignments: { code: string; short: string; n: string }[], waiting: { course_code: string; n: string }[]): Record<string, string> {
  const isWaiting = (a: { code: string; n: string }) => waiting.some((w) => w.course_code === a.code && w.n === a.n);
  const ordered = [...assignments.filter(isWaiting), ...assignments.filter((a) => !isWaiting(a))];
  return Object.fromEntries(ordered.map((a) => [`${typeLabel.file} ${a.n} ב${a.short}${isWaiting(a) ? " (מחכה)" : ""}`, `${a.code}-${a.n}`]));
}

export function parsePick(v: unknown): { code: string; n: string } | null {
  const m = String(v ?? "").trim().match(/^(\d{5})-(\d{1,3})$/);
  return m ? { code: m[1], n: m[2] } : null;
}
