"use client";

import { useCallback, useSyncExternalStore } from "react";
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
  return (
    <AlertDialog open={!!req} onOpenChange={(o) => !o && settle(false)}>
      {req && (
        <AlertDialogContent size="sm" {...(req.body ? {} : { "aria-describedby": undefined })}>
          <AlertDialogHeader>
            <AlertDialogTitle>{req.title}</AlertDialogTitle>
            {req.body && <AlertDialogDescription>{req.body}</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => settle(false)}>{req.cancel ?? "ביטול"}</AlertDialogCancel>
            <AlertDialogAction variant={req.destructive ? "destructive" : "default"} onClick={() => settle(true)}>
              {req.confirm ?? "מחיקה"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
