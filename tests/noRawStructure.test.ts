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

// Ratchet: structure controls come from src/components/ui (Radix: keyboard, RTL, themed).
describe("structure controls use the shared components", () => {
  it("no <details>", () => {
    expect(using(/<details\b/)).toEqual([]);
  });
});
