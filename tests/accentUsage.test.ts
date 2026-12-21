import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const src = join(root, "src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return p.endsWith(join("components", "ui")) ? [] : files(p);
    return /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

const UTIL = /\b(?:bg|text|border|ring|outline|fill|stroke|divide|from|via|to|shadow|decoration|caret|placeholder)-accent(?:\/\d+)?\b/;

describe("accent colour utility", () => {
  // shadcn uses `accent` for a pale hover surface; app code means the navy fill, which is `primary`.
  it("no app code uses the accent colour utility", () => {
    const hits: string[] = [];
    for (const f of files(src)) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => UTIL.test(line) && hits.push(`${relative(root, f)}:${i + 1}`));
    }
    expect(hits).toEqual([]);
  });

  it("primary maps to the navy accent surface", () => {
    const css = readFileSync(join(src, "app", "globals.css"), "utf8");
    expect(css).toContain("--color-primary: var(--accent-bg);");
    expect(css).toContain("--color-primary-foreground: var(--on-accent);");
  });
});
