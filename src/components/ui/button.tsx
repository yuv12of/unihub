import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/* Variants reproduce Unihub's control vocabulary (globals.css .btn-primary / .btn / .btn-ghost):
   pill shape, text-sm, and touch targets of at least 40px (44px for lg). */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-[0.4rem] rounded-full text-sm leading-tight whitespace-nowrap transition-colors outline-none disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground font-semibold hover:bg-primary/90",
        destructive: "bg-destructive text-surface font-semibold hover:bg-destructive/90",
        outline: "border border-rule-strong bg-surface text-ink hover:border-ink",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "text-ink-soft hover:bg-accent hover:text-ink",
        link: "text-ink underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-10 px-[0.95rem] py-[0.35rem]",
        sm: "min-h-9 px-3 py-1 text-[0.8125rem]",
        lg: "min-h-11 px-5 py-2 text-base",
        icon: "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
