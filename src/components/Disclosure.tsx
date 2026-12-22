"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Chevron } from "@/components/Icon";

/**
 * "Show more": a line you tap to open more below it. Replaces the native details element. Closed content stays in the
 * page (hidden), so find-in-page and server rendering still see it. The root is a `group` with
 * data-state, so children style the open state with `group-data-[state=open]:`.
 */
export function Disclosure({
  summary,
  children,
  defaultOpen = false,
  className,
  summaryClassName,
  chevron = false,
}: {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  summaryClassName?: string;
  /** a small arrow after the summary, for summaries that are plain text (the native ▸ is gone) */
  chevron?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible data-disclosure="" open={open} onOpenChange={setOpen} className={cn("group", className)}>
      <CollapsibleTrigger className={cn("block w-full cursor-pointer text-start", summaryClassName)}>{summary}
        {chevron && <Chevron className="ms-1 inline size-4 align-middle" />}
      </CollapsibleTrigger>
      <CollapsibleContent forceMount hidden={!open}>
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
