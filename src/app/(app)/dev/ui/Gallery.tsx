"use client";

import { useState, type ReactNode } from "react";
import { MathText } from "@/components/MathText";
import { QuickLog } from "@/components/QuickLog";
import { SessionEditor } from "@/components/SessionEditor";
import { useConfirm } from "@/components/ui/confirm";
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

const COURSES = [
  { code: "20109", short: "אלגברה", color: "var(--c-blue)" },
  { code: "20474", short: "חדו״א", color: "var(--c-green)" },
  { code: "20407", short: "אלגוריתמים", color: "var(--c-purple)" },
];

export function Gallery() {
  const [result, setResult] = useState("");
  const [session, setSession] = useState(false);
  const confirm = useConfirm();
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
      <Row title="חלונות מהאפליקציה">
        <Button variant="outline" onClick={() => setSession(true)}>
          עריכת מפגש לימוד
        </Button>
        <Button variant="outline" onClick={async () => setResult((await confirm({ title: "להסיר את הקורס?", body: "ההתקדמות במטלות נשמרת.", confirm: "הסרה", destructive: true })) ? "הוסר" : "בוטל")}>
          אישור (useConfirm)
        </Button>
        <span className="text-sm text-ink-soft">רישום לימוד: הכפתור העגול בפינה</span>
      </Row>
      {session && (
        <SessionEditor
          sessionKey="2026-12-22|routine|20109|routine"
          title="לימוד שוטף באלגברה"
          date="2026-12-22"
          start="09:00"
          minutes={60}
          moved={false}
          today="2026-12-21"
          courseCode="20109"
          courses={COURSES}
          onClose={() => setSession(false)}
          onDone={setResult}
        />
      )}
      <QuickLog courses={COURSES} />
    </div>
  );
}
