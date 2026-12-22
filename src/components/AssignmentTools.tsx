"use client";

import { useState, useSyncExternalStore } from "react";
import { AssignmentQuestions, type TrackedAssignment } from "@/components/AssignmentQuestions";
import { CitationFinder, CiteCheck, type OpenInBook } from "@/components/Citations";
import { ProofReviewPanel } from "@/components/SolutionCheck";
import { Hints } from "@/components/StudyHelp";
import { CheckedNotes } from "@/components/CheckedNotes";
import { TOOLS, pickTool, type Tool } from "@/lib/assignmentTools";
const KEY = "assignment:tool";
const CHANGED = "unihub:assignment-tool";
const subscribe = (change: () => void) => {
  window.addEventListener(CHANGED, change);
  window.addEventListener("storage", change);
  return () => {
    window.removeEventListener(CHANGED, change);
    window.removeEventListener("storage", change);
  };
};
const readSaved = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/**
 * Everything beside an assignment's sheet: where I am question by question, the course's numbered
 * statements (find one, and check the ones my solution cites), hints one at a time, the review
 * of my solution, and the tutor's notes once it is checked. One tab at a time; a tab loads when first opened and then keeps its state.
 */
export function AssignmentTools({ code, color, tracked, onOpenBook }: { code: string; color: string; tracked: TrackedAssignment; onOpenBook: OpenInBook }) {
  // the tab I used last, remembered on this device (read after hydration, so the server's "track" matches)
  const saved = useSyncExternalStore(subscribe, readSaved, () => null);
  // a link with ?tool=checked (the "assignment checked" push) opens that tab
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => "");
  const [picked, setPicked] = useState<Tool | null>(null);
  const tab: Tool = picked ?? pickTool(search, saved);
  const [opened, setOpened] = useState<Tool[]>([]);
  const seen = new Set<Tool>([...opened, tab]);
  const choose = (t: Tool) => {
    setPicked(t);
    setOpened((o) => (o.includes(t) ? o : [...o, t]));
    try {
      localStorage.setItem(KEY, t);
    } catch {}
    window.dispatchEvent(new Event(CHANGED));
  };
  const id = (t: Tool) => `tool-${tracked.n}-${t}`;

  return (
    <div className="panel">
      <div role="tablist" aria-label="כלים למטלה" className="flex gap-1 border-b border-rule px-3">
        {TOOLS.map(([t, label]) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`${id(t)}-tab`}
            aria-selected={tab === t}
            aria-controls={id(t)}
            onClick={() => choose(t)}
            className={`relative min-h-11 flex-1 whitespace-nowrap px-2 py-2.5 text-sm transition-colors ${
              tab === t ? "font-semibold text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-ink" : "text-ink-soft hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {TOOLS.filter(([t]) => seen.has(t)).map(([t]) => (
        <div key={t} id={id(t)} role="tabpanel" aria-labelledby={`${id(t)}-tab`} hidden={tab !== t} className="px-5 pb-5 pt-4">
          {t === "track" && (
            <>
              <h2 className="section-title">איפה אני ב{tracked.label}</h2>
              <p className="mt-1 text-sm text-ink-soft">שאלה אחר שאלה. יומיים לפני ההגשה מופיעה רשימת בדיקה.</p>
              <AssignmentQuestions code={code} color={color} items={[tracked]} editable />
            </>
          )}
          {t === "cite" && (
            <div className="space-y-6">
              <CitationFinder code={code} onOpen={onOpenBook} />
              <div className="border-t border-rule pt-5">
                <CiteCheck code={code} n={tracked.n} checks={tracked.checks} onOpen={onOpenBook} />
              </div>
            </div>
          )}
          {t === "hints" && <Hints code={code} n={tracked.n} label={tracked.label} />}
          {t === "review" && <ProofReviewPanel code={code} n={tracked.n} label={tracked.label} />}
          {t === "checked" && <CheckedNotes code={code} n={tracked.n} label={tracked.label} />}
        </div>
      ))}
    </div>
  );
}
