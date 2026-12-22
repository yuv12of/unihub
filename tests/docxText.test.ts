import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { BadDocx, docxContent } from "@/lib/docxText";

const NS = `xmlns:w="w" xmlns:m="m" xmlns:r="r" xmlns:a="a" xmlns:mc="mc" xmlns:v="v"`;
const doc = (body: string, more: Record<string, Uint8Array | string> = {}) =>
  zipSync({
    "word/document.xml": strToU8(`<?xml version="1.0"?><w:document ${NS}><w:body>${body}</w:body></w:document>`),
    ...Object.fromEntries(Object.entries(more).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v])),
  });
const p = (inner: string, pr = "") => `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ""}${inner}</w:p>`;
const r = (t: string, pr = "") => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const read = (...a: Parameters<typeof doc>) => docxContent(doc(...a));
const text = (...a: Parameters<typeof doc>) => read(...a).blocks.map((b) => ("text" in b ? b.text : "<img>")).join("").trim();
const mr = (t: string) => `<m:r><m:t>${t}</m:t></m:r>`;
const math = (x: string) => text(p(`<m:oMath>${x}</m:oMath>`)).replace("[1] ", "");

describe("docxContent", () => {
  it("keeps exponents and indices, also when Word splits them over runs", () => {
    const up = `<w:vertAlign w:val="superscript"/>`;
    expect(text(p(r("n") + r("1", up) + r("0", up) + r(" x") + r("i", `<w:vertAlign w:val="subscript"/>`)))).toBe("[1] n^(10) x_(i)");
  });
  it("writes equations as text without changing what they mean", () => {
    const f = (a: string, b: string) => `<m:f><m:num>${a}</m:num><m:den>${b}</m:den></m:f>`;
    expect(math(f(mr("1"), mr("n+1")))).toBe("1/(n+1)");
    expect(math(f(mr("1"), mr("(a)(b)")))).toBe("1/((a)(b))");
    expect(math(`<m:sSup><m:e>${f(mr("a"), mr("b"))}</m:e><m:sup>${mr("n")}</m:sup></m:sSup>`)).toBe("(a/b)^n");
    expect(math(`<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${mr("x+1")}</m:e></m:rad>`)).toBe("sqrt(x+1)");
    expect(math(`<m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub>${mr("i=1")}</m:sub><m:sup>${mr("n")}</m:sup><m:e>${mr("i")}</m:e></m:nary>`)).toBe("sum_(i=1)^(n) i");
    expect(math(`<m:d><m:dPr><m:begChr m:val="|"/><m:endChr m:val="|"/></m:dPr><m:e>${mr("A")}</m:e></m:d>`)).toBe("|A|");
  });
  it("writes out automatic numbers: Hebrew letters, nesting, restarts, empty lines that still count", () => {
    const lvl = (i: number, fmt: string, t: string) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${t}"/></w:lvl>`;
    const numbering = `<w:numbering ${NS}><w:abstractNum w:abstractNumId="1">${lvl(0, "decimal", "שאלה %1")}${lvl(1, "hebrew1", "%2.")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="5"/></w:lvlOverride></w:num></w:numbering>`;
    const styles = `<w:styles ${NS}><w:style w:styleId="Q"><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style></w:styles>`;
    const li = (t: string, l: number, id = 1) => p(t && r(t), `<w:numPr><w:ilvl w:val="${l}"/><w:numId w:val="${id}"/></w:numPr>`);
    const out = text(p(r("זמן"), `<w:pStyle w:val="Q"/>`) + li("ראשון", 1) + li("", 1) + li("שלישי", 1) + li("עצים", 0) + li("שוב", 1) + li("קפיצה", 0, 2), { "word/numbering.xml": numbering, "word/styles.xml": styles });
    expect(out.split("\n")).toEqual(["[1] שאלה 1 זמן", "[2] א. ראשון", "[3] ג. שלישי", "[4] שאלה 2 עצים", "[5] א. שוב", "[6] שאלה 5 קפיצה"]);
  });
  it("puts a picture where it stands, and says so when it can't be read", () => {
    const pic = (id: string) => `<w:r><w:drawing><a:blip r:embed="${id}"/></w:drawing></w:r>`;
    const rels = `<Relationships><Relationship Id="r1" Target="media/a.png"/><Relationship Id="r2" Target="media/b.wmf"/></Relationships>`;
    const d = read(p(r("לפני") + pic("r1")) + p(pic("r2")) + p(`<w:r><w:pict/></w:r>`), { "word/_rels/document.xml.rels": rels, "word/media/a.png": new Uint8Array([1, 2]), "word/media/b.wmf": new Uint8Array([1]) });
    expect(d.blocks.map((b) => ("text" in b ? b.text.trim() : b.image.mediaType))).toEqual(["[1] לפני [תמונה 1]", "[תמונה 1]", "image/png", expect.stringContaining("[2] [ציור או תמונה שאי אפשר לקרוא]")]);
    expect(d.unread).toBe(2);
  });
  it("reads tables, text boxes, footnotes and tracked changes as they look, each once", () => {
    const tc = (t: string) => `<w:tc>${p(r(t))}</w:tc>`;
    expect(text(`<w:tbl><w:tr>${tc("n")}${tc("f")}</w:tr></w:tbl>`)).toBe("[1] טבלה: n | f");
    const box = `<w:txbxContent>${p(r("בתיבה"))}</w:txbxContent>`;
    expect(text(p(`<w:r><mc:AlternateContent><mc:Choice><w:drawing>${box}</w:drawing></mc:Choice><mc:Fallback><w:pict>${box}</w:pict></mc:Fallback></mc:AlternateContent></w:r>`)).match(/בתיבה/g)).toHaveLength(1);
    expect(text(p(`<w:del><w:r><w:delText>ישן</w:delText></w:r></w:del><w:ins>${r("חדש")}</w:ins>`))).toBe("[1] חדש");
    expect(text(p(r("א") + `<w:r><w:footnoteReference w:id="2"/></w:r>`), { "word/footnotes.xml": `<w:footnotes ${NS}><w:footnote w:id="2">${p(r("הערה"))}</w:footnote></w:footnotes>` })).toBe("[1] א [הערה: הערה]");
  });
  it("refuses what isn't a Word file; an empty one has nothing in it", () => {
    expect(() => docxContent(new Uint8Array([1, 2, 3]))).toThrow(BadDocx);
    expect(() => docxContent(zipSync({ "x.txt": strToU8("x") }))).toThrow(BadDocx);
    expect(read(p("")).blocks).toEqual([]);
  });
});
