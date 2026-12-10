import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The iPad Shortcut for practice PDFs (Notability → share → "Unihub תרגול"): the labels its pop-up
 * lists show, reading the picks back, and the signed link that carries an upload from step to step.
 */

export const questionLabel = (n: number, title: string) => `שאלה ${n} · ${title}`;
export const unitLabel = (unit: number, title: string) => `יחידה ${unit} · ${title}`;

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

/** Each kind of share signs with its own derived key, so one kind's token is never accepted as another's. */
const mac = (purpose: string, body: string, key: string) => createHmac("sha256", createHmac("sha256", purpose).update(key).digest()).update(body).digest();

export function signToken(purpose: string, p: { exp: number }, key: string): string {
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${body}.${mac(purpose, body, key).toString("base64url")}`;
}

export function unsignToken<T extends { exp: number }>(purpose: string, t: string, key: string): T | null {
  const [body, sig] = String(t ?? "").split(".");
  if (!body || !sig) return null;
  const want = mac(purpose, body, key);
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as T;
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}

export const signShare = (p: PracticeShare, key: string) => signToken("unihub-practice-share", p, key);
export const unsignShare = (t: string, key: string) => unsignToken<PracticeShare>("unihub-practice-share", t, key);
