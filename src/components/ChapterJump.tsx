"use client";

import { useState } from "react";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Chevron } from "@/components/Icon";

export type JumpChapter = { idx: number; title: string; done: boolean };

const label = (c: JumpChapter) => `${c.idx + 1}. ${c.title}`;

/**
 * The reader's chapter picker: shows the current chapter, opens a searchable list. Search by
 * title or by number ("43"), Enter jumps, Esc closes. Replaces a native select that was hard to
 * use with 111 chapters.
 */
export function ChapterJump({ chapters, current, onPick }: { chapters: JumpChapter[]; current: number; onPick: (idx: number) => void }) {
  const [open, setOpen] = useState(false);
  const cur = chapters.find((c) => c.idx === current);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`פרק: ${cur ? cur.title : ""}`}
          className="flex min-h-10 w-full min-w-0 items-center gap-1.5 text-start font-medium"
        >
          <span className="truncate">
            {cur?.done ? "✓ " : ""}
            {cur?.title}
          </span>
          <Chevron className="size-4 shrink-0 text-ink-soft" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(22rem,calc(100vw-2rem))] p-0">
        <Command defaultValue={cur ? label(cur) : undefined}>
          <CommandInput placeholder="חיפוש פרק או מספר" />
          <CommandList>
            <CommandEmpty>אין פרק כזה</CommandEmpty>
            {chapters.map((c) => (
              <CommandItem
                key={c.idx}
                value={label(c)}
                onSelect={() => {
                  onPick(c.idx);
                  setOpen(false);
                }}
                className={c.idx === current ? "font-semibold" : undefined}
              >
                {c.done ? "✓ " : ""}
                {label(c)}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
