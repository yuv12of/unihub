"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Toggle } from "@/components/ui/toggle";
import { duration } from "@/lib/time";

const LENGTHS = [30, 45, 60, 90, 120];

/** "How long did you really study?": marks a session done with other minutes than planned. */
export function StudiedDialog({ title, planned, onClose, onSave }: { title: string; planned: number; onClose: () => void; onSave: (minutes: number) => void }) {
  const [text, setText] = useState(String(planned));
  const minutes = Math.round(Number(text));
  const ok = Number.isFinite(minutes) && minutes >= 1 && minutes <= 600;
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title="כמה זמן למדת?" description={`${title} · תוכנן ל${duration(planned)}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          onSave(minutes);
          onClose();
        }}
      >
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          {[...new Set([...LENGTHS, planned])].filter((m) => m > 0).sort((a, b) => a - b).map((m) => (
            <Toggle variant="chip" key={m} pressed={minutes === m} onPressedChange={() => setText(String(m))} className="text-sm">
              {duration(m)}
            </Toggle>
          ))}
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={600}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-20 rounded-lg border border-rule-strong bg-surface px-2 py-1.5 text-center tabular-nums"
          />
          דקות
        </label>
        <div className="mt-5 flex gap-2">
          <Button type="submit" disabled={!ok}>
            בוצע
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            ביטול
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
