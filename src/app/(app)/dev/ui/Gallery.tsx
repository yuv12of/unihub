"use client";

import { useState, type ReactNode } from "react";
import { MathText } from "@/components/MathText";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="section-title">{title}</h2>
      <div className="mt-3 flex flex-wrap items-center gap-3">{children}</div>
    </section>
  );
}

const BODY = "זמן הלימוד הבא: פרק 3, מציאת ערך עצמי של A כאשר det(A - λI) = 0.";

export function Gallery() {
  const [result, setResult] = useState("");
  return (
    <div className="max-w-3xl">
      <Row title="כפתורים">
        <Button>שמירה</Button>
        <Button variant="outline">ביטול</Button>
        <Button variant="ghost">עוד</Button>
        <Button variant="secondary">משני</Button>
        <Button variant="destructive">מחיקה</Button>
        <Button variant="link">קישור</Button>
        <Button disabled>לא זמין</Button>
      </Row>
      <Row title="גדלים">
        <Button size="sm">קטן</Button>
        <Button>רגיל</Button>
        <Button size="lg">התחלת ריכוז</Button>
        <Button size="icon" variant="outline" aria-label="סגירה">
          ✕
        </Button>
      </Row>
      <Row title="חלונות">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline">דיאלוג</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>עריכת מפגש</DialogTitle>
              <DialogDescription>מפגש לימוד מהתוכנית.</DialogDescription>
            </DialogHeader>
            <p className="text-sm">
              <MathText text={BODY} />
            </p>
            <DialogFooter>
              <Button>שמירה</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Drawer>
          <DrawerTrigger asChild>
            <Button variant="outline">מגירה</Button>
          </DrawerTrigger>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>רישום לימוד</DrawerTitle>
              <DrawerDescription>כמה זמן למדת עכשיו?</DrawerDescription>
            </DrawerHeader>
            <p className="px-4 text-sm">
              <MathText text={BODY} />
            </p>
            <DrawerFooter>
              <Button>שמירה</Button>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline">אישור מחיקה</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>למחוק את הבחינה?</AlertDialogTitle>
              <AlertDialogDescription>אי אפשר לבטל את זה.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setResult("בוטל")}>ביטול</AlertDialogCancel>
              <AlertDialogAction onClick={() => setResult("נמחק")}>מחיקה</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <span role="status" className="text-sm text-ink-soft">
          {result}
        </span>
      </Row>
    </div>
  );
}
