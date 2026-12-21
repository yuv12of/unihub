"use client";

import { useState, type ReactNode } from "react";
import { useMinWidth } from "@/components/focusShared";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";

/** Same breakpoint as Tailwind's `sm`: below it editors slide up from the bottom. */
const DESKTOP = 640;

/**
 * One pop-up for the whole app: a centred dialog from `sm` up, a bottom drawer on the phone.
 * `full` covers the whole screen at every width (focus timer, video player); its title is for
 * screen readers only, since full-screen views bring their own header.
 */
export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  full = false,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  full?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const wide = useMinWidth(DESKTOP);
  // Decide dialog vs drawer when it opens and keep it while open: rotating a phone to landscape
  // crosses the breakpoint, and switching would rebuild the form and lose what was typed.
  const [locked, setLocked] = useState<boolean | null>(open ? wide : null);
  if (open && locked === null) setLocked(wide);
  if (!open && locked !== null) setLocked(null);
  const desktop = open && locked !== null ? locked : wide;

  if (desktop || full)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          aria-modal="true"
          showCloseButton={!full}
          // Full-screen views have their own keyboard shortcuts (space pauses or scrolls the book),
          // so focus the view itself rather than its first button.
          onOpenAutoFocus={
            full
              ? (e) => {
                  e.preventDefault();
                  (e.currentTarget as HTMLElement | null)?.focus();
                }
              : undefined
          }
          className={cn(
            "max-h-[92dvh] overflow-y-auto sm:max-w-md",
            full &&
              "inset-0 top-0 start-0 h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 rounded-none border-0 p-0 rtl:translate-x-0 sm:max-w-none",
            className,
          )}
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <DialogHeader className={cn("text-start", full && "sr-only")}>
            <DialogTitle className="section-title pe-10">{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    );

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent aria-modal="true" {...(description ? {} : { "aria-describedby": undefined })} className={cn("pb-[env(safe-area-inset-bottom)]", className)}>
        <DrawerHeader className="relative">
          <DrawerTitle className="section-title pe-10">{title}</DrawerTitle>
          {description && <DrawerDescription>{description}</DrawerDescription>}
          <DrawerClose
            aria-label="סגירה"
            className="absolute top-2 end-2 grid size-10 place-items-center rounded-full text-ink-soft hover:bg-accent hover:text-ink"
          >
            ✕
          </DrawerClose>
        </DrawerHeader>
        <div className="overflow-y-auto px-4 pb-4">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}
