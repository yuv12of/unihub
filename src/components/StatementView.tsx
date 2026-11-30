"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { getChapterUrl } from "@/app/act";
import { MathText } from "@/components/MathText";
import { cropFor, leadCrop, type Crop, type Statement, type TextPiece } from "@/lib/statements";

/** One open PDF per chapter, shared by every statement drawn from it. */
const docs = new Map<string, Promise<PDFDocumentProxy>>();
function chapterDoc(chapterId: string): Promise<PDFDocumentProxy> {
  let p = docs.get(chapterId);
  if (!p) {
    p = (async () => {
      const url = await getChapterUrl(chapterId);
      if (!url) throw new Error("no file");
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      // the whole file at once: the signed link lasts an hour, the open document as long as the page
      return pdfjs.getDocument({ url, cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, standardFontDataUrl: "/pdfjs/standard_fonts/" }).promise;
    })();
    p.catch(() => docs.delete(chapterId));
    docs.set(chapterId, p);
  }
  return p;
}

const pieces = new Map<string, Promise<TextPiece[]>>();
function pagePieces(doc: PDFDocumentProxy, chapterId: string, n: number): Promise<TextPiece[]> {
  const key = `${chapterId}:${n}`;
  let p = pieces.get(key);
  if (!p) {
    p = (async () => {
      const page = await doc.getPage(n);
      const tc = await page.getTextContent();
      const out: TextPiece[] = [];
      for (const it of tc.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
        if (!it.str || !it.transform) continue;
        out.push({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width ?? 0, h: it.height || Math.abs(it.transform[3]) || 10 });
      }
      return out;
    })();
    p.catch(() => pieces.delete(key));
    pieces.set(key, p);
  }
  return p;
}

/** The last few whole pages drawn, so statements from the same page share one drawing. */
const drawn = new Map<string, Promise<HTMLCanvasElement>>();
function pageCanvas(doc: PDFDocumentProxy, chapterId: string, n: number, scale: number): Promise<HTMLCanvasElement> {
  const key = `${chapterId}:${n}:${Math.round(scale * 50)}`;
  let p = drawn.get(key);
  if (!p) {
    p = (async () => {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      await page.render({ canvas, viewport: vp }).promise;
      return canvas;
    })();
    p.catch(() => drawn.delete(key));
    drawn.set(key, p);
    if (drawn.size > 6) {
      const oldest = drawn.keys().next().value!;
      void drawn.get(oldest)?.then((c) => (c.width = c.height = 0)).catch(() => {});
      drawn.delete(oldest);
    }
  }
  return p;
}

interface Segment {
  page: number;
  crop: Crop;
}

async function segmentsOf(st: Statement, nth: number): Promise<{ doc: PDFDocumentProxy; segments: Segment[] }> {
  const doc = await chapterDoc(st.chapterId);
  const crop = cropFor(await pagePieces(doc, st.chapterId, st.page), st.num, nth);
  if (!crop) return { doc, segments: [] };
  const segments: Segment[] = [{ page: st.page, crop }];
  // the last statement of a page may end at the top of the next one
  if (crop.last && st.page < doc.numPages) {
    const lead = leadCrop(await pagePieces(doc, st.chapterId, st.page + 1));
    if (lead) segments.push({ page: st.page + 1, crop: lead });
  }
  return { doc, segments };
}

async function drawSegment(doc: PDFDocumentProxy, chapterId: string, seg: Segment, target: HTMLCanvasElement, cssWidth: number) {
  const page = await doc.getPage(seg.page);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = (cssWidth / Math.max(1, seg.crop.right - seg.crop.left)) * dpr;
  const vp = page.getViewport({ scale });
  const [ax, ay] = vp.convertToViewportPoint(seg.crop.left, seg.crop.top);
  const [bx, by] = vp.convertToViewportPoint(seg.crop.right, seg.crop.bottom);
  const full = await pageCanvas(doc, chapterId, seg.page, scale);
  const sx = Math.max(0, Math.min(ax, bx));
  const sy = Math.max(0, Math.min(ay, by));
  const sw = Math.min(full.width - sx, Math.abs(bx - ax));
  const sh = Math.min(full.height - sy, Math.abs(by - ay));
  if (sw < 2 || sh < 2) throw new Error("empty crop");
  target.width = Math.round(sw);
  target.height = Math.round(sh);
  target.getContext("2d")?.drawImage(full, sx, sy, sw, sh, 0, 0, target.width, target.height);
}

/**
 * One numbered statement as the book prints it: its part of the page, cut from the chapter's PDF
 * (the stored text has the formulas scrambled). Drawn when it comes near the screen. When the
 * heading can't be found on the page, the stored text is shown instead.
 */
export function StatementView({ st, nth = 0 }: { st: Statement; /** which one, when the number appears twice on the page */ nth?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLCanvasElement>(null);
  const second = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [state, setState] = useState<"wait" | "drawn" | "text">("wait");
  const [two, setTwo] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "400px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    let live = true;
    (async () => {
      try {
        const { doc, segments } = await segmentsOf(st, nth);
        if (!live) return;
        if (!segments.length) return setState("text");
        setTwo(segments.length > 1);
        // the second canvas exists only after this render
        await new Promise((r) => requestAnimationFrame(r));
        const width = box.current?.clientWidth ?? 320;
        const targets = [first.current, second.current];
        for (let i = 0; i < segments.length; i++) {
          const t = targets[i];
          if (!live || !t) return;
          await drawSegment(doc, st.chapterId, segments[i], t, width);
        }
        if (live) setState("drawn");
      } catch {
        if (live) setState("text");
      }
    })();
    return () => {
      live = false;
    };
  }, [near, st, nth]);

  if (state === "text")
    return (
      <div ref={box} className="rounded-lg bg-bg p-3 text-sm leading-relaxed">
        {st.text ? <MathText text={st.text.slice(0, 600)} /> : <span className="text-ink-soft">אין טקסט להצגה.</span>}
        <p className="mt-2 text-xs text-ink-soft">כך נשמר הטקסט מהספר (הנוסחאות מבולבלות). הנוסח המדויק בספר עצמו.</p>
      </div>
    );
  return (
    <div ref={box} role="img" aria-label={`${st.kind} ${st.num}${st.name ? `: ${st.name}` : ""}, כפי שמופיע בספר`} className="overflow-hidden rounded-lg bg-white ring-1 ring-rule" dir="ltr">
      {state === "wait" && <div className="h-20 animate-pulse bg-rule/50" aria-hidden />}
      <canvas ref={first} className={`block h-auto w-full ${state === "drawn" ? "" : "hidden"}`} />
      {two && <canvas ref={second} className={`block h-auto w-full border-t border-dashed border-neutral-300 ${state === "drawn" ? "" : "hidden"}`} />}
    </div>
  );
}
