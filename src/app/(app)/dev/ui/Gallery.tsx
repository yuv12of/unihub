"use client";

import { useState, type ReactNode } from "react";
import { AiPanel } from "@/components/AiUsage";
import { MathText } from "@/components/MathText";
import { QuickLog } from "@/components/QuickLog";
import { SessionEditor } from "@/components/SessionEditor";
import { useConfirm } from "@/components/ui/confirm";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { Toggle } from "@/components/ui/toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Fold, Tabs } from "@/components/Fold";
import type { UsageRow } from "@/lib/ai/usage";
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

/** Invented costs, for looking at the chart. */
const AI_ROWS: UsageRow[] = [0.4, 0, 0.9, 1.3, 0, 0, 0.2, 0.7, 1.9, 0.3, 0, 0.6, 0.1, 0, 1.1, 0.8, 0.004, 0, 0.5, 1.4, 0.2, 2.05].map((cost, i) => ({
  day: `2026-12-${String(i + 1).padStart(2, "0")}`,
  kind: "hints",
  route: cost ? "instant" : "scheduled",
  requests: cost ? 3 : 1,
  cost,
}));

const BODY = "זמן הלימוד הבא: פרק 3, מציאת ערך עצמי של A כאשר det(A - λI) = 0.";

const COURSES = [
  { code: "20109", short: "אלגברה", color: "var(--c-blue)" },
  { code: "20474", short: "חדו״א", color: "var(--c-green)" },
  { code: "20407", short: "אלגוריתמים", color: "var(--c-purple)" },
];

export function Gallery() {
  const [result, setResult] = useState("");
  const [session, setSession] = useState(false);
  const [theme, setTheme] = useState<"system" | "light" | "dark">("system");
  const [filter, setFilter] = useState<"all" | "open" | "done">("open");
  const [pinned, setPinned] = useState(false);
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
      <Row title="בחירות">
        <Label className="flex min-h-10 items-center gap-2">
          <Checkbox defaultChecked /> מסומן
        </Label>
        <Label className="flex min-h-10 items-center gap-2">
          <Checkbox /> לא מסומן
        </Label>
        <Label className="flex min-h-10 items-center gap-2">
          <Checkbox disabled /> לא זמין
        </Label>
        <Label className="flex min-h-10 items-center gap-2">
          <Switch defaultChecked /> מצב מנוחה
        </Label>
        <Label className="flex min-h-10 items-center gap-2">
          <Switch /> זמני שבת
        </Label>
        <NativeSelect defaultValue="haifa" aria-label="עיר">
          <NativeSelectOption value="jerusalem">ירושלים</NativeSelectOption>
          <NativeSelectOption value="haifa">חיפה</NativeSelectOption>
          <NativeSelectOption value="tlv">תל אביב</NativeSelectOption>
        </NativeSelect>
        <RadioGroup defaultValue="once" className="flex gap-4">
          <Label className="flex min-h-10 items-center gap-2">
            <RadioGroupItem value="once" /> רק הפעם
          </Label>
          <Label className="flex min-h-10 items-center gap-2">
            <RadioGroupItem value="all" /> כל השגרה
          </Label>
        </RadioGroup>
        <Slider defaultValue={[40]} max={100} aria-label="עוצמה" className="w-48" />
        <Button disabled>
          <Spinner /> שומר…
        </Button>
      </Row>
      <Row title="מבנה">
        <ChoiceChips
          aria-label="בהיר / כהה"
          variant="seg"
          value={theme}
          onChange={setTheme}
          options={[
            { value: "system", label: "אוטומטי" },
            { value: "light", label: "בהיר" },
            { value: "dark", label: "כהה" },
          ]}
        />
        <ChoiceChips
          aria-label="סינון"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "הכול" },
            { value: "open", label: "פתוחות" },
            { value: "done", label: "הוגשו" },
          ]}
        />
        <Toggle variant="chip" pressed={pinned} onPressedChange={setPinned}>
          נעוץ
        </Toggle>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="icon" variant="outline" aria-label="מחיקה">
              ✕
            </Button>
          </TooltipTrigger>
          <TooltipContent>מחיקה</TooltipContent>
        </Tooltip>
        <Skeleton className="h-10 w-40" />
      </Row>
      <section className="mt-8">
        <h2 className="section-title mb-3">AI: שימוש ועלות (נתונים מומצאים)</h2>
        <AiPanel
          data={{
            month: "2026-12",
            today: "2026-12-22",
            rows: AI_ROWS,
            state: { instantOn: true, dailyLimit: 2, monthlyLimit: 40, liftDate: null, pausedReason: null, retryAt: null },
            gate: { instant: false, why: "daily" },
          }}
          onMonth={() => {}}
          onSave={async () => {}}
          onLift={async () => {}}
          onRetry={async () => {}}
        />
      </section>
      <section className="mt-8 grid gap-6">
        <Tabs
          id="dev-ui"
          tabs={[
            { key: "a", label: "סקירה", panel: <p className="text-sm">תוכן הלשונית הראשונה.</p> },
            { key: "b", label: "מטלות", badge: 3, panel: <p className="text-sm">שלוש מטלות פתוחות.</p> },
            { key: "c", label: "מפגשים", panel: <p className="text-sm">מפגש הנחיה ביום ראשון.</p> },
          ]}
        />
        <Fold id="dev-ui-fold" title="חלק מתקפל" summary="3 פריטים">
          <p className="text-sm">תוכן שמתקפל ונשמר במכשיר.</p>
        </Fold>
      </section>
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
