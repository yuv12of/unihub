import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The iPad Shortcut for practice PDFs (Notability → share → "Unihub תרגול"): the labels its pop-up
 * lists show, reading the picks back, and the signed link that carries an upload from step to step.
 */

export const questionLabel = (n: number, title: string) => `שאלה ${n} · ${title}`;
export const unitLabel = (unit: number, title: string) => `יחידה ${unit} · ${title}`;

/** The course from the Shortcut: its code, or the picked label "אינפי 1 (20474)". */
export function courseCode(v: unknown): string | null {
  const m = /(?:^|\D)(\d{5})(?:\D|$)/.exec(String(v ?? ""));
  return m ? m[1] : null;
}

/** The unit from the Shortcut: its id, the picked label "יחידה 2 · …", or just the number. */
export function unitRef(v: unknown): { id: string } | { unit: number } | null {
  const s = String(v ?? "").trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return { id: s };
  const m = /^(?:יחידה\s*)?(\d{1,2})(?:\s|·|$)/.exec(s);
  return m ? { unit: Number(m[1]) } : null;
}

/** Question numbers from what the Shortcut sends back: labels, numbers, or one newline-joined string. */
export function parseQuestionNumbers(picked: unknown): number[] {
  const items = Array.isArray(picked) ? picked : String(picked ?? "").split(/\r?\n/);
  const out: number[] = [];
  for (const it of items) {
    const s = String(it).trim();
    const m = /^(?:שאלה\s*)?(\d{1,3})(?:\s|·|$)/.exec(s);
    if (m) {
      const n = Number(m[1]);
      if (n > 0 && !out.includes(n)) out.push(n);
    }
  }
  return out;
}

export interface PracticeShare {
  uid: string;
  unit: string;
  questions: string[];
  path: string;
  name: string;
  exp: number;
}

const mac = (body: string, key: string) => createHmac("sha256", createHmac("sha256", "unihub-practice-share").update(key).digest()).update(body).digest();

export function signShare(p: PracticeShare, key: string): string {
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${body}.${mac(body, key).toString("base64url")}`;
}

export function unsignShare(t: string, key: string): PracticeShare | null {
  const [body, sig] = String(t ?? "").split(".");
  if (!body || !sig) return null;
  const want = mac(body, key);
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as PracticeShare;
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}
