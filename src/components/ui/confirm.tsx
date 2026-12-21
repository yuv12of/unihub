"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export type ConfirmOptions = {
  title: string;
  body?: string;
  /** confirm button label (default "מחיקה") */
  confirm?: string;
  /** cancel button label (default "ביטול") */
  cancel?: string;
  /** red confirm button, for deletions */
  destructive?: boolean;
};

type Request = ConfirmOptions & { resolve: (ok: boolean) => void };

/* One confirm at a time, shared by the whole app; ConfirmHost (in the app layout) shows it. */
let current: Request | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

function settle(ok: boolean) {
  const r = current;
  current = null;
  emit();
  r?.resolve(ok);
}

/** Answer an open question with "no" from outside, e.g. when the exam clock runs out under it. */
export function dismissConfirm() {
  if (current) settle(false);
}

/** The app's "are you sure?": `if (await confirm({ title })) …`. Replaces window.confirm. */
export function useConfirm() {
  return useCallback(
    (opts: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        current?.resolve(false);
        current = { ...opts, resolve };
        emit();
      }),
    [],
  );
}

export function ConfirmHost() {
  const req = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  // Keep the last question on screen while the box closes, so Radix closes it the normal way
  // (and gives focus back) instead of the content vanishing mid-close.
  const [last, setLast] = useState<Request | null>(null);
  if (req && req !== last) setLast(req);
  const shown = req ?? last;
  return (
    <AlertDialog open={!!req} onOpenChange={(o) => !o && settle(false)}>
      {shown && (
        <AlertDialogContent size="sm" {...(shown.body ? {} : { "aria-describedby": undefined })}>
          <AlertDialogHeader>
            <AlertDialogTitle>{shown.title}</AlertDialogTitle>
            {shown.body && <AlertDialogDescription>{shown.body}</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => settle(false)}>{shown.cancel ?? "ביטול"}</AlertDialogCancel>
            <AlertDialogAction variant={shown.destructive ? "destructive" : "default"} onClick={() => settle(true)}>
              {shown.confirm ?? "מחיקה"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
