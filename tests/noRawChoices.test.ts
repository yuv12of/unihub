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

const using = (re: RegExp) => [...new Set(files(src).filter((f) => re.test(readFileSync(f, "utf8"))).map((f) => basename(f)))].sort();

// Every <input …/> tag, read with brace depth so `=>` inside handlers doesn't end the tag early.
function inputTags(text: string): string[] {
  const tags: string[] = [];
  for (let i = text.indexOf("<input"); i !== -1; i = text.indexOf("<input", i + 1)) {
    let depth = 0;
    for (let j = i; j < text.length; j++) {
      const c = text[j];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (depth === 0 && c === ">") {
        tags.push(text.slice(i, j + 1));
        break;
      }
    }
  }
  return tags;
}

// Visible native <input>s of a type. Hidden ones (sr-only) that drive styled chips are Phase 3 (ToggleGroup).
const visibleInputs = (type: string) =>
  [
    ...new Set(
      files(src)
        .filter((f) => inputTags(readFileSync(f, "utf8")).some((tag) => tag.includes(`type="${type}"`) && !tag.includes("sr-only")))
        .map((f) => basename(f)),
    ),
  ].sort();

// Ratchet: choice controls come from src/components/ui (themed, RTL, same FormData).
describe("choice controls use the shared components", () => {
  it("no raw checkboxes", () => {
    expect(visibleInputs("checkbox")).toEqual([]);
  });
  it("no raw radios", () => {
    expect(visibleInputs("radio")).toEqual([]);
  });
  it("no raw selects", () => {
    // BookReader's chapter select becomes the searchable chapter jump (next task)
    expect(using(/<select\b/)).toEqual(["BookReader.tsx"]);
  });
  it("no raw ranges", () => {
    expect(visibleInputs("range")).toEqual([]);
  });
});
