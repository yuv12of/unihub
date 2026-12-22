import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "..", "src", "app", "globals.css"), "utf8");

// shadcn's colour names must resolve to Unihub's own tokens, so every palette, style and theme drives them.
const BRIDGE = [
  "--color-background: var(--bg);",
  "--color-foreground: var(--ink);",
  "--color-card: var(--surface);",
  "--color-card-foreground: var(--ink);",
  "--color-popover: var(--surface);",
  "--color-popover-foreground: var(--ink);",
  "--color-primary: var(--accent-bg);",
  "--color-primary-foreground: var(--on-accent);",
  "--color-secondary: var(--shadcn-hover);",
  "--color-secondary-foreground: var(--ink);",
  "--color-muted: var(--shadcn-hover);",
  "--color-muted-foreground: var(--ink-soft);",
  "--color-accent: var(--shadcn-hover);",
  "--color-accent-foreground: var(--ink);",
  "--color-destructive: var(--bad);",
  "--color-border: var(--rule);",
  "--color-input: var(--rule-strong);",
  "--color-ring: var(--ink);",
  "--color-chart-1: var(--c-blue);",
  "--color-chart-2: var(--c-green);",
  "--color-chart-3: var(--c-purple);",
  "--color-chart-4: var(--c-orange);",
  "--color-chart-5: var(--c-teal);",
];

describe("shadcn token bridge", () => {
  it.each(BRIDGE)("maps %s", (line) => {
    expect(css).toContain(line);
  });

  it("defines the hover surface from the palette", () => {
    expect(css).toContain("--shadcn-hover: color-mix(in srgb, var(--rule) 60%, var(--surface));");
  });

  it("never maps a colour to the page background gradient", () => {
    expect(css).not.toMatch(/--color-[\w-]+:\s*var\(--page-bg\)/);
  });

  it("uses the highlighter only for its own colour", () => {
    const uses = css.match(/--color-[\w-]+:\s*var\(--highlight[\w-]*\)/g) ?? [];
    expect(uses.every((u) => u.startsWith("--color-highlight"))).toBe(true);
  });

  it("keeps the glass overlay rule in the components layer, so bg-* utilities still win", () => {
    // unlayered CSS beats Tailwind utilities; the full-screen focus timer sets bg-surface and must stay solid
    const layered = /@layer components \{\s*:root\[data-style="glass"\] \.overlay-surface/;
    expect(css).toMatch(layered);
  });

  it("turns chevrons only inside a Disclosure, not inside Fold (which rotates its own)", () => {
    expect(css).toContain("[data-disclosure][data-state=open] > [data-slot=collapsible-trigger] .chev-rot");
    expect(css).not.toContain("[data-slot=collapsible][data-state=open] > [data-slot=collapsible-trigger] .chev-rot");
  });
});
