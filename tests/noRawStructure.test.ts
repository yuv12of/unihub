import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(__dirname, "..", "src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return p.endsWith(join("components", "ui")) ? [] : files(p);
    return name.endsWith(".tsx") ? [p] : [];
  });
}

// Opening tags of the given elements, read with brace depth so `=>` inside handlers doesn't end them.
function tags(text: string, names: string[]): string[] {
  const out: string[] = [];
  for (const name of names) {
    for (let i = text.indexOf(`<${name}`); i !== -1; i = text.indexOf(`<${name}`, i + 1)) {
      let depth = 0;
      for (let j = i; j < text.length; j++) {
        const c = text[j];
        if (c === "{") depth++;
        else if (c === "}") depth--;
        else if (depth === 0 && c === ">") {
          out.push(text.slice(i, j + 1));
          break;
        }
      }
    }
  }
  return out;
}

const using = (re: RegExp) => [...new Set(files(src).filter((f) => re.test(readFileSync(f, "utf8"))).map((f) => basename(f)))].sort();

// Ratchet: structure controls come from src/components/ui (Radix: keyboard, RTL, themed).
describe("structure controls use the shared components", () => {
  it("no <details>", () => {
    expect(using(/<details\b/)).toEqual([]);
  });
  it("no hand-built pressed chips or segments", () => {
    // pressed .chip / .seg-item buttons become Toggle / ChoiceChips; bespoke toggles (swatches, tools) stay buttons
    const hits = files(src).filter((f) =>
      tags(readFileSync(f, "utf8"), ["button", "label"]).some((t) => /aria-pressed/.test(t) && /(["`\s])(chip|seg-item)(["`\s$])/.test(t)),
    );
    expect([...new Set(hits.map((f) => basename(f)))].sort()).toEqual([]);
  });
  it("no .seg rows", () => {
    expect(using(/className=[^>]*\bseg\b/)).toEqual([]);
  });
  it("icon buttons use IconTip, not title", () => {
    const hits = files(src).filter((f) => tags(readFileSync(f, "utf8"), ["button"]).some((t) => /\stitle=/.test(t)));
    expect([...new Set(hits.map((f) => basename(f)))].sort()).toEqual([]);
  });
});
