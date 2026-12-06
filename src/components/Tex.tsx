import { Fragment } from "react";
import katex from "katex";
import { parseTex, type TexRun } from "@/lib/unitPractice/texRuns";

/** KaTeX HTML for one formula; a formula KaTeX can't parse shows in red instead of throwing. */
function tex(src: string, display: boolean): string {
  return katex.renderToString(src, { displayMode: display, throwOnError: false, strict: "ignore", output: "html" });
}

/** Text with **bold**. Line breaks inside a paragraph are kept. */
function Text({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/).map((s, i) =>
        s.startsWith("**") && s.endsWith("**") && s.length > 4 ? (
          <strong key={i}>{s.slice(2, -2)}</strong>
        ) : (
          <Fragment key={i}>
            {s.split("\n").map((l, k) => (
              <Fragment key={k}>
                {k > 0 && <br />}
                {l}
              </Fragment>
            ))}
          </Fragment>
        ),
      )}
    </>
  );
}

function Runs({ runs }: { runs: TexRun[] }) {
  return (
    <>
      {runs.map((r, i) =>
        r.kind === "text" ? (
          <Text key={i} text={r.text} />
        ) : (
          <bdi key={i} dir="ltr" className="tex-math" dangerouslySetInnerHTML={{ __html: tex(r.tex, false) }} />
        ),
      )}
    </>
  );
}

/**
 * Practice content: Hebrew Markdown-lite with $…$ and $$…$$ math (rules in lib/unitPractice/texRuns).
 * Text runs right-to-left; every formula is isolated left-to-right. No hooks, so it renders in
 * server and client components alike.
 */
export function Tex({ src, className, inline }: { src: string; className?: string; inline?: boolean }) {
  const blocks = parseTex(src);
  if (inline && blocks.length === 1 && blocks[0].kind === "p") {
    return (
      <span dir="rtl" className={className}>
        <Runs runs={blocks[0].runs} />
      </span>
    );
  }
  const out: React.ReactNode[] = [];
  let list: { ordered: boolean; items: TexRun[][] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    out.push(
      <Tag key={out.length} className={list.ordered ? "list-decimal ps-6" : "list-disc ps-6"}>
        {list.items.map((runs, i) => (
          <li key={i}>
            <Runs runs={runs} />
          </li>
        ))}
      </Tag>,
    );
    list = null;
  };
  for (const b of blocks) {
    if (b.kind === "li") {
      if (!list || list.ordered !== b.ordered) {
        flush();
        list = { ordered: b.ordered, items: [] };
      }
      list.items.push(b.runs);
      continue;
    }
    flush();
    if (b.kind === "p") {
      out.push(
        <p key={out.length}>
          <Runs runs={b.runs} />
        </p>,
      );
    } else {
      out.push(<div key={out.length} dir="ltr" className="tex-display" dangerouslySetInnerHTML={{ __html: tex(b.tex, true) }} />);
    }
  }
  flush();
  return (
    <div dir="rtl" className={`tex-block space-y-2 ${className ?? ""}`}>
      {out}
    </div>
  );
}
