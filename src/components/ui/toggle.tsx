"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Toggle as TogglePrimitive } from "radix-ui"

// "chip" and "seg" reproduce globals.css .chip / .seg-item; on = the accent surface, as before.
const toggleVariants = cva(
  "inline-flex items-center justify-center gap-[0.4rem] text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ink/40 disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "rounded-lg text-ink-soft hover:text-ink data-[state=on]:bg-primary data-[state=on]:text-primary-foreground",
        chip: "rounded-full border border-rule-strong bg-surface px-[0.85rem] text-ink hover:border-ink data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground",
        seg: "rounded-[0.45rem] px-3 text-ink-soft hover:text-ink data-[state=on]:bg-primary data-[state=on]:font-medium data-[state=on]:text-primary-foreground",
      },
      size: {
        default: "min-h-10 min-w-10",
        sm: "min-h-9 min-w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Toggle({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> &
  VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Toggle, toggleVariants }
