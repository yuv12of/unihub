/**
 * A small Markdown-with-TeX reader for practice content: paragraphs (blank line), "- " and "1. "
 * list items, $…$ inline math, $$…$$ display math (always its own block), \$ for a literal dollar.
 * **bold** may span inline math; bold runs carry bold: true.
 */
export type TexRun = { kind: "text"; text: string; bold?: true } | { kind: "math"; tex: string; display: boolean; bold?: true };
export type TexBlock =
  | { kind: "p"; runs: TexRun[] }
  | { kind: "li"; ordered: boolean; runs: TexRun[] }
  | { kind: "display"; tex: string };

function pushText(runs: TexRun[], text: string) {
  if (!text) return;
  const last = runs[runs.length - 1];
  if (last && last.kind === "text") last.text += text;
  else runs.push({ kind: "text", text });
}

/** Runs of one chunk of text. An unclosed $ is kept as text. */
export function splitRuns(src: string): TexRun[] {
  const runs: TexRun[] = [];
  let i = 0;
  let buf = "";
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\" && src[i + 1] === "$") {
      buf += "$";
      i += 2;
      continue;
    }
    if (ch !== "$") {
      buf += ch;
      i++;
      continue;
    }
    const display = src[i + 1] === "$";
    const open = display ? 2 : 1;
    let j = i + open;
    let end = -1;
    while (j < src.length) {
      if (src[j] === "\\") {
        j += 2;
        continue;
      }
      if (src[j] === "$" && (!display || src[j + 1] === "$")) {
        end = j;
        break;
      }
      j++;
    }
    if (end < 0) {
      buf += src.slice(i);
      break;
    }
    pushText(runs, buf);
    buf = "";
    runs.push({ kind: "math", tex: src.slice(i + open, end).trim(), display });
    i = end + open;
  }
  pushText(runs, buf);
  return runs;
}

/** Splits text runs on "**" and marks what lies between pairs as bold (math included). */
export function applyBold(runs: TexRun[]): TexRun[] {
  const out: TexRun[] = [];
  let on = false;
  const push = (r: TexRun) => {
    const last = out[out.length - 1];
    if (r.kind === "text" && last?.kind === "text" && !!last.bold === !!r.bold) last.text += r.text;
    else out.push(r);
  };
  for (const r of runs) {
    if (r.kind === "math") {
      push(on ? { ...r, bold: true } : r);
      continue;
    }
    r.text.split("**").forEach((piece, k) => {
      if (k > 0) on = !on;
      if (piece) push(on ? { kind: "text", text: piece, bold: true } : { kind: "text", text: piece });
    });
  }
  return out;
}

/** Paragraph runs → blocks, lifting display math out as its own blocks. */
function liftDisplay(runs: TexRun[], make: (runs: TexRun[]) => TexBlock): TexBlock[] {
  const out: TexBlock[] = [];
  let cur: TexRun[] = [];
  const flush = () => {
    const trimmed = trimRuns(cur);
    if (trimmed.length) out.push(make(trimmed));
    cur = [];
  };
  for (const r of runs) {
    if (r.kind === "math" && r.display) {
      flush();
      out.push({ kind: "display", tex: r.tex });
    } else cur.push(r);
  }
  flush();
  return out;
}

function trimRuns(runs: TexRun[]): TexRun[] {
  const out = runs.map((r) => ({ ...r }));
  const first = out[0];
  if (first?.kind === "text") first.text = first.text.replace(/^\s+/, "");
  const last = out[out.length - 1];
  if (last?.kind === "text") last.text = last.text.replace(/\s+$/, "");
  return out.filter((r) => r.kind !== "text" || r.text);
}

export function parseTex(src: string): TexBlock[] {
  const blocks: TexBlock[] = [];
  for (const para of src.replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = para.split("\n");
    let textLines: string[] = [];
    const flushText = () => {
      if (textLines.length) blocks.push(...liftDisplay(applyBold(splitRuns(textLines.join("\n"))), (runs) => ({ kind: "p", runs })));
      textLines = [];
    };
    for (const line of lines) {
      const m = /^\s*(-|\d+\.)\s+(.*)$/.exec(line);
      if (m) {
        flushText();
        const ordered = m[1] !== "-";
        blocks.push(...liftDisplay(applyBold(splitRuns(m[2])), (runs) => ({ kind: "li", ordered, runs })));
      } else textLines.push(line);
    }
    flushText();
  }
  return blocks;
}
