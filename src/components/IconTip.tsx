"use client";

import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

type Named = { "aria-label"?: string; children?: ReactNode };

/**
 * A tooltip for a button, replacing the `title` attribute (which phones never show and screen
 * readers read inconsistently). A button with no visible text also gets the label as its name.
 */
export function IconTip({ label, children }: { label?: string; children: ReactElement<Named> }) {
  const child = Children.only(children);
  // words or numbers count as a visible name; a lone glyph like ✕ or ‹ doesn't
  const hasText = Children.toArray(child.props.children).some((c) => (typeof c === "string" || typeof c === "number") && /[\p{L}\p{N}]/u.test(String(c)));
  const trigger = label && isValidElement<Named>(child) && !child.props["aria-label"] && !hasText ? cloneElement(child, { "aria-label": label }) : child;
  // its own provider, so it works on any page (and in tests), not only under the app layout
  return (
    <TooltipProvider delayDuration={300}>
      {/* same tree with or without a label, so the button isn't remounted (keeps focus) when it changes */}
      <Tooltip open={label ? undefined : false}>
        <TooltipTrigger asChild>{trigger}</TooltipTrigger>
        {label && <TooltipContent>{label}</TooltipContent>}
      </Tooltip>
    </TooltipProvider>
  );
}
