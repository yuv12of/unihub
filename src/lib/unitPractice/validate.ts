import katex from "katex";
import type { UnitSource } from "./types";

/** The math runs of a text: $…$ inline and $$…$$ display; \$ is a literal dollar. */
export function mathRuns(text: string): { tex: string; display: boolean }[] | null {
  const out: { tex: string; display: boolean }[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] === "\\" && text[i + 1] === "$") {
      i += 2;
      continue;
    }
    if (text[i] !== "$") {
      i++;
      continue;
    }
    const display = text[i + 1] === "$";
    const open = display ? 2 : 1;
    let j = i + open;
    let found = -1;
    while (j < text.length) {
      if (text[j] === "\\") {
        j += 2;
        continue;
      }
      if (text[j] === "$" && (!display || text[j + 1] === "$")) {
        found = j;
        break;
      }
      j++;
    }
    if (found < 0) return null;
    out.push({ tex: text.slice(i + open, found), display });
    i = found + open;
  }
  return out;
}

/** Errors in the math of one text: unbalanced dollars, or TeX that KaTeX can't parse. */
export function texErrors(text: string): string[] {
  const runs = mathRuns(text);
  if (!runs) return [`unbalanced $ in: ${text.slice(0, 60)}`];
  const errs: string[] = [];
  for (const r of runs) {
    try {
      katex.renderToString(r.tex, { throwOnError: true, displayMode: r.display });
    } catch (e) {
      errs.push(`tex: ${r.tex.slice(0, 60)} (${e instanceof Error ? e.message.slice(0, 80) : "error"})`);
    }
  }
  return errs;
}

/** Every rule an authored unit must meet. Empty when valid. */
export function validateUnit(u: UnitSource): string[] {
  const errs: string[] = [];
  const texts: [string, string][] = [];
  if (!/^\d{5}$/.test(u.course)) errs.push("course must be 5 digits");
  if (!u.title) errs.push("title missing");
  try {
    new RegExp(u.chapter_match);
  } catch {
    errs.push("chapter_match is not a regex");
  }

  const n = u.items.length;
  if (n < 10 || n > 12) errs.push(`items: ${n}, need 10–12`);
  const mcq = u.items.filter((i) => i.kind === "mcq").length;
  if (mcq > n / 2) errs.push(`mcq: ${mcq} of ${n}, at most half`);
  const recall = u.items.filter((i) => i.kind === "recall").length;
  if (recall < 3) errs.push(`recall: ${recall}, need at least 3`);
  u.items.forEach((it, k) => {
    const at = `item ${k + 1}`;
    texts.push([at, it.prompt], [at, it.explanation]);
    if (it.kind === "mcq") {
      if (!it.options || it.options.length < 2) errs.push(`${at}: mcq needs options`);
      else {
        it.options.forEach((o) => texts.push([at, o]));
        if (typeof it.answer !== "number" || it.answer < 0 || it.answer >= it.options.length) errs.push(`${at}: answer index out of range`);
      }
    } else if (it.kind === "truefalse") {
      if (typeof it.answer !== "boolean") errs.push(`${at}: truefalse answer must be boolean`);
    } else {
      if (typeof it.answer !== "string" || !it.answer) errs.push(`${at}: recall needs a model answer`);
      else texts.push([at, it.answer]);
    }
  });

  const qn = u.questions.length;
  if (qn < 4 || qn > 5) errs.push(`questions: ${qn}, need 4–5`);
  const ns = new Set<number>();
  for (const q of u.questions) {
    const at = `question ${q.n}`;
    if (ns.has(q.n)) errs.push(`${at}: duplicate n`);
    ns.add(q.n);
    texts.push([at, q.title], [at, q.intro]);
    if (!q.parts.length) errs.push(`${at}: no parts`);
    for (const p of q.parts) {
      const pat = `${at}${p.label}`;
      texts.push([pat, p.prompt], [pat, p.solution]);
      if (!p.solution) errs.push(`${pat}: solution missing`);
      if (!p.checklist.length) errs.push(`${pat}: empty checklist`);
      p.checklist.forEach((c) => texts.push([pat, c]));
      if (p.checkpoints.length < 1 || p.checkpoints.length > 3) errs.push(`${pat}: ${p.checkpoints.length} checkpoints, need 1–3`);
      p.checkpoints.forEach((c, k) => {
        const cat = `${pat} checkpoint ${k + 1}`;
        texts.push([cat, c.prompt], [cat, c.explanation], [cat, c.nudge]);
        c.options.forEach((o) => texts.push([cat, o]));
        if (c.options.length < 2) errs.push(`${cat}: needs options`);
        if (!Number.isInteger(c.answer) || c.answer < 0 || c.answer >= c.options.length) errs.push(`${cat}: answer index out of range`);
      });
    }
  }

  for (const [at, t] of texts) for (const e of texErrors(t ?? "")) errs.push(`${at}: ${e}`);
  return errs;
}
