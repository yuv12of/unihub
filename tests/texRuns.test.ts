import { describe, expect, it } from "vitest";
import { parseTex } from "@/lib/unitPractice/texRuns";

describe("parseTex", () => {
  it("splits a Hebrew sentence around inline math", () => {
    expect(parseTex("יהי $a_n$ סדרה.")).toEqual([
      { kind: "p", runs: [{ kind: "text", text: "יהי " }, { kind: "math", tex: "a_n", display: false }, { kind: "text", text: " סדרה." }] },
    ]);
  });
  it("makes display math its own block", () => {
    expect(parseTex("א\n\n$$\\sum_{k=1}^n k$$")).toEqual([
      { kind: "p", runs: [{ kind: "text", text: "א" }] },
      { kind: "display", tex: "\\sum_{k=1}^n k" },
    ]);
  });
  it("reads bullet lists", () => {
    expect(parseTex("- ראשון\n- שני")).toEqual([
      { kind: "li", ordered: false, runs: [{ kind: "text", text: "ראשון" }] },
      { kind: "li", ordered: false, runs: [{ kind: "text", text: "שני" }] },
    ]);
  });
  it("reads numbered lists", () => {
    expect(parseTex("1. $x$")).toEqual([{ kind: "li", ordered: true, runs: [{ kind: "math", tex: "x", display: false }] }]);
  });
  it("keeps an escaped dollar as text", () => {
    expect(parseTex("עולה \\$5")).toEqual([{ kind: "p", runs: [{ kind: "text", text: "עולה $5" }] }]);
  });
  it("keeps punctuation after math as its own text run", () => {
    expect(parseTex("$\\varepsilon$.")).toEqual([
      { kind: "p", runs: [{ kind: "math", tex: "\\varepsilon", display: false }, { kind: "text", text: "." }] },
    ]);
  });
  it("joins single newlines inside a paragraph", () => {
    expect(parseTex("שורה\nהמשך")).toEqual([{ kind: "p", runs: [{ kind: "text", text: "שורה\nהמשך" }] }]);
  });
  it("splits display math out of the middle of a paragraph", () => {
    expect(parseTex("לפני $$x^2$$ אחרי").map((b) => b.kind)).toEqual(["p", "display", "p"]);
  });
});

describe("parseTex bold", () => {
  it("carries bold across inline math", () => {
    expect(parseTex("**אפיון $\\varepsilon$:** יהי")).toEqual([
      {
        kind: "p",
        runs: [
          { kind: "text", text: "אפיון ", bold: true },
          { kind: "math", tex: "\\varepsilon", display: false, bold: true },
          { kind: "text", text: ":", bold: true },
          { kind: "text", text: " יהי" },
        ],
      },
    ]);
  });
  it("marks plain bold text", () => {
    expect(parseTex("זה **חשוב** מאוד")).toEqual([
      { kind: "p", runs: [{ kind: "text", text: "זה " }, { kind: "text", text: "חשוב", bold: true }, { kind: "text", text: " מאוד" }] },
    ]);
  });
});
