"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/**
 * A "pick one" row: chips (filters, mood) or a segmented control (theme, text size, calendar view).
 * Unlike a bare single ToggleGroup it can't be emptied: tapping the picked option keeps it.
 * With `name` it posts a hidden input, so it works inside FormData forms.
 */
export function ChoiceChips<T extends string>({
  value,
  onChange,
  options,
  variant = "chip",
  name,
  className,
  "aria-label": label,
}: {
  value: T | null;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; ariaLabel?: string }[];
  variant?: "chip" | "seg";
  name?: string;
  "aria-label": string;
  className?: string;
}) {
  return (
    <>
      <ToggleGroup
        type="single"
        variant={variant}
        aria-label={label}
        value={value ?? ""}
        onValueChange={(v) => {
          if (v) onChange(v as T);
        }}
        className={cn(className)}
      >
        {options.map((o) => (
          <ToggleGroupItem key={o.value} value={o.value} aria-label={o.ariaLabel}>
            {o.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {name && value != null && <input type="hidden" name={name} value={value} />}
    </>
  );
}
