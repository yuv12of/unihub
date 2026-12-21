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

// Ratchet: these lists only shrink. New pop-ups use ResponsiveDialog; new confirms use useConfirm.
const ALLOWED: string[] = [
  "FocusDesktop.tsx",
  "MeetingEditor.tsx",
  "QuickLog.tsx",
  "RoutinesBoard.tsx",
  "SemesterCalendar.tsx",
  "SessionEditor.tsx",
  "SessionToggle.tsx",
  "SpotifyPlayer.tsx",
  "VideoStrip.tsx",
];
const ALLOWED_CONFIRM: string[] = ["CourseManager.tsx", "GoalParts.tsx", "MockExam.tsx", "PastExamBank.tsx"];

describe("pop-ups use the shared components", () => {
  it("no hand-built dialogs outside the allowed list", () => {
    expect(using(/role=["']dialog["']/)).toEqual([...ALLOWED].sort());
  });

  it("no window.confirm outside the allowed list", () => {
    expect(using(/\bconfirm\(/)).toEqual([...ALLOWED_CONFIRM].sort());
  });
});
