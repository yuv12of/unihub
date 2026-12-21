# shadcn Foundation + Dialogs Implementation Plan (Phases 0 and 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Install shadcn/ui onto Unihub's existing theme with no visible change (Phase 0), then move every hand-built pop-up onto one responsive Dialog/Drawer (Phase 1).

**Architecture:** shadcn components are copied into `src/components/ui/` by the CLI with `rtl: true`. A hand-written token bridge in `globals.css` points shadcn's colour names at Unihub's existing tokens, so palettes/styles/dark mode drive them. Phase 1 adds `ResponsiveDialog` (Dialog ≥640px, Drawer below) and migrates the 9 overlay components and the 4 `confirm()` calls onto it, guarded by a ratchet test.

**Tech Stack:** Next.js 16.4, React 19.3, Tailwind v4, shadcn/ui (Radix base, `radix-ui` package), vaul (Drawer), class-variance-authority, clsx, tailwind-merge, vitest + happy-dom + @testing-library/react.

**Spec:** `docs/superpowers/specs/2026-12-21-shadcn-ui-upgrade-design.md`

**Branching:** Phase 0 = Tasks 1–3, branch `shadcn-ui-upgrade` → PR 1. Phase 1 = Tasks 4–8, branch `shadcn-dialogs` from PR 1's head → PR 2. Phases 2–5 get their own plans later.

## Global Constraints
- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (AGENTS.md).
- `components.json` has `"rtl": true`; never run `shadcn migrate rtl` on files already migrated.
- Never let `shadcn init` (or `add`) rewrite `src/app/globals.css`: the token bridge is written by hand. If the CLI edits globals.css, revert that hunk.
- No neutral greys, Geist/Inter or shadcn default radius. Fonts stay Heebo / `--display-face`.
- Highlighter (`--highlight`) is never a default in any shadcn component.
- Touch targets ≥ 40px (2.5rem) on touch screens, 44px for large buttons; contrast rules at the top of globals.css hold.
- Motion is already killed globally by `[data-calm="1"]` and `prefers-reduced-motion` rules in globals.css; don't add `!important` animations that bypass them.
- No change to server actions, data, planner logic or routes.
- `npm test` and `npm run build` pass at the end of every task.

## Review Focus
1. **Every style × light/dark**: in glass/soft/notebook `--page-bg` is a gradient; any shadcn class resolving to it (e.g. `bg-background` if mis-mapped) renders transparent. Expect solid `--bg`. Pinned by `tokenBridge.test.ts` (Task 2).
2. **Existing selected/filled states stay navy** after the `accent` rename (chips, segmented items, hero cards). Pinned by `accentUsage.test.ts` (Task 1).
3. **RTL**: the close button sits at the inline-end (left in Hebrew), the drawer slides up from the bottom, focus order follows reading order. Pinned by the `dir` assertion in `responsiveDialog.test.tsx` (Task 4) and the screenshot pass (Task 8).
4. **Keyboard reader shortcuts** in BookReader skip while a modal is open (`[role=dialog][aria-modal]`). Radix must set both on Dialog and Drawer content. Pinned in `responsiveDialog.test.tsx` (Task 4).
5. **Closing an editor with unsaved typing via backdrop tap** works the same as today (closes), and Esc still closes. Pinned in `responsiveDialog.test.tsx` (Task 4).

---

## Phase 0: foundation (PR 1)

### Task 1: Free the `accent` utility name

**Files:**
- Modify: `src/app/globals.css` (the `@theme inline` block)
- Modify: the 15 files that use `*-accent` utilities (found by the test below; currently RoutinesBoard, FocusDesktop, FriendsParts, Fold, AssignmentReader, SessionToggle, MailBox, ModuleParts, QuickLog, SocialBits, BookReader, SemesterCalendar, `(app)/courses/[code]/page.tsx`, `(app)/study/units/page.tsx`, `(app)/books/page.tsx`)
- Create: `tests/accentUsage.test.ts`

**Interfaces:**
- Produces: Tailwind colours `primary` (= `var(--accent-bg)`) and `primary-foreground` (= `var(--on-accent)`). Later tasks use `bg-primary`/`text-primary-foreground` for the navy selected/hero fill.

- [ ] **Step 1: Write the failing test** `tests/accentUsage.test.ts`:
  - `it("no app code uses the accent colour utility")`: walk `src/**/*.{ts,tsx}` excluding `src/components/ui/`, match `/\b(?:bg|text|border|ring|outline|fill|stroke|divide|from|via|to|shadow|decoration|caret|placeholder)-accent(?:\/\d+)?\b/` (also with `hover:`/`aria-*:` prefixes, which the `\b` already covers); `expect(hits).toEqual([])`, where each hit is `"file:line"`.
  - `it("primary maps to the navy accent surface")`: read `src/app/globals.css`; expect it to contain `--color-primary: var(--accent-bg);` and `--color-primary-foreground: var(--on-accent);`.
- [ ] **Step 2: Run** `npx vitest run tests/accentUsage.test.ts`. Expected: FAIL, listing the current hits and the missing `--color-primary`.
- [ ] **Step 3:** In `@theme inline` add `--color-primary: var(--accent-bg);` and `--color-primary-foreground: var(--on-accent);` next to `--color-accent`. Replace every hit's `-accent` with `-primary` (keep opacity suffixes, e.g. `bg-accent/10` → `bg-primary/10`). Leave `--color-accent` defined for now (Task 2 remaps it).
- [ ] **Step 4: Run** `npx vitest run tests/accentUsage.test.ts && npm test && npm run build`. Expected: all PASS.
- [ ] **Step 5: Commit** `git commit -m "ui: rename accent colour utility to primary (no visual change)"`.

### Task 2: shadcn setup, token bridge, direction

**Files:**
- Create: `components.json`, `src/lib/utils.ts`, `src/components/ui/direction.tsx` (via CLI)
- Modify: `package.json` (deps), `src/app/globals.css`, `src/app/layout.tsx`, `vitest.config.mts`
- Create: `tests/tokenBridge.test.ts`, `tests/utils.test.ts`

**Interfaces:**
- Produces: `cn(...inputs: ClassValue[]): string` in `src/lib/utils.ts`; Tailwind colours `background foreground card card-foreground popover popover-foreground primary primary-foreground secondary secondary-foreground muted muted-foreground accent accent-foreground destructive border input ring chart-1…chart-5`; `<DirectionProvider direction="rtl">` wrapping the app; vitest runs `tests/**/*.test.{ts,tsx}`.

- [ ] **Step 1: Write failing tests.**
  - `tests/utils.test.ts`: `cn("px-2", "px-4") === "px-4"`; `cn("a", false && "b", "c") === "a c"`.
  - `tests/tokenBridge.test.ts` reads globals.css and asserts each line exists exactly:
    `--color-background: var(--bg);`, `--color-foreground: var(--ink);`, `--color-card: var(--surface);`, `--color-popover: var(--surface);`, `--color-popover-foreground: var(--ink);`, `--color-muted-foreground: var(--ink-soft);`, `--color-destructive: var(--bad);`, `--color-border: var(--rule);`, `--color-input: var(--rule-strong);`, `--color-ring: var(--ink);`, `--color-chart-1: var(--c-blue);` … `--color-chart-5: var(--c-teal);` (order blue, green, purple, orange, teal); `--color-accent: var(--shadcn-hover);` and a `:root` definition `--shadcn-hover: color-mix(in srgb, var(--rule) 60%, var(--surface));`. Also assert no line matches `/--color-[\w-]+:\s*var\(--page-bg\)/` and no `--highlight` appears in any `--color-` mapping except `--color-highlight`.
- [ ] **Step 2: Run** `npx vitest run tests/utils.test.ts tests/tokenBridge.test.ts`. Expected: FAIL (no utils module; bridge lines missing).
- [ ] **Step 3: Install and configure.**
  - `npm i clsx tailwind-merge class-variance-authority radix-ui vaul` and `npm i -D @testing-library/react @testing-library/dom`.
  - Write `components.json`: `{"$schema":"https://ui.shadcn.com/schema.json","style":"new-york","rsc":true,"tsx":true,"rtl":true,"tailwind":{"config":"","css":"src/app/globals.css","baseColor":"neutral","cssVariables":true},"aliases":{"components":"@/components","ui":"@/components/ui","utils":"@/lib/utils","lib":"@/lib","hooks":"@/hooks"},"iconLibrary":"lucide"}`. Icons: generated components import `lucide-react`; install it (`npm i lucide-react`). The app's own `Icon.tsx` stays for app code.
  - `src/lib/utils.ts`: `cn` = `twMerge(clsx(inputs))`.
  - `npx shadcn@latest add direction`; revert any globals.css hunk it writes.
  - Write the bridge lines into `@theme inline` (remap `--color-accent` from `var(--accent-bg)` to `var(--shadcn-hover)`; `secondary`/`muted` = `var(--shadcn-hover)`, their foregrounds `--ink`; `accent-foreground` `--ink`; `card-foreground` `--ink`), and add `--shadcn-hover` to the `:root` style-token block.
  - `src/app/layout.tsx`: wrap body content in `<DirectionProvider direction="rtl">` (keep `<html lang="he" dir="rtl">`).
  - `vitest.config.mts`: `include: ["tests/**/*.test.{ts,tsx}"]`, keep `environment: "node"` (component tests opt in with `// @vitest-environment happy-dom`).
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS. Then `npx vitest run tests/accentUsage.test.ts` still PASS.
- [ ] **Step 5: Commit** `git commit -m "ui: add shadcn foundation (rtl, token bridge, direction provider)"`.

### Task 3: Core components, Button variants, `/dev/ui` page

**Files:**
- Create via CLI: `src/components/ui/{button,dialog,drawer,alert-dialog}.tsx`
- Modify: `src/components/ui/button.tsx` (variants), `src/app/globals.css` (overlay surface rules)
- Create: `src/app/(app)/dev/ui/page.tsx`, `src/app/(app)/dev/ui/Gallery.tsx`
- Create: `tests/button.test.tsx`

**Interfaces:**
- Consumes: `cn` (Task 2).
- Produces: `Button` with `variant: "default" | "outline" | "ghost" | "destructive" | "link"` and `size: "default" | "sm" | "lg" | "icon"`; shadcn `Dialog*`, `Drawer*`, `AlertDialog*` exports as generated. CSS class `.overlay-surface` = panel background/border/shadow/radius tokens, frosted in glass style.

- [ ] **Step 1: Write the failing test** `tests/button.test.tsx` (`// @vitest-environment happy-dom`), rendering with @testing-library/react:
  - default variant has classes `bg-primary`, `text-primary-foreground`, `rounded-full`, `min-h-10`.
  - `variant="outline"` has `border-rule-strong`, `bg-surface`; `variant="ghost"` has `text-ink-soft`.
  - `size="lg"` has `min-h-11`; `size="icon"` has `size-10`.
  - `asChild` renders the child element (`<a>`) with the classes.
- [ ] **Step 2: Run** `npx vitest run tests/button.test.tsx`. Expected: FAIL (module not found).
- [ ] **Step 3:** `npx shadcn@latest add button dialog drawer alert-dialog` (revert globals.css hunks). Edit `buttonVariants` so the variants reproduce `.btn-primary`, `.btn`, `.btn-ghost` from globals.css (pill radius, `text-sm`, gap 0.4rem, the sizes above). In dialog/drawer/alert-dialog content, replace the generated `bg-background border rounded-*` with `overlay-surface`; overlays use `bg-ink/30`, matching today's backdrops. Add `.overlay-surface` to globals.css `@layer components` (`background: var(--surface); border: var(--panel-border); border-radius: var(--panel-radius); box-shadow: var(--panel-shadow);`) and under `:root[data-style="glass"]` use `background: var(--panel-bg); backdrop-filter: blur(18px) saturate(1.2);`. Check the generated close buttons use `end-*`, not `right-*`.
- [ ] **Step 4:** `/dev/ui` server page: `notFound()` unless `!supabaseEnabled` (demo/local) or `(await getShare())?.is_admin`. `Gallery.tsx` (client) shows Button in every variant and size, disabled state, a Dialog, a Drawer and an AlertDialog, each opened by a button, with Hebrew text and one inline math run (`<MathText>`). Not linked from Nav.
- [ ] **Step 5: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 6: Visual check.** `npm run dev` without Supabase env (demo mode), open `/dev/ui` at 390×844 and 1440×900 with Playwright (`npx playwright screenshot` or a short script in `/tmp`), for `data-style` classic/bold/glass × `data-theme` light/dark and `data-palette="forest"` (set via `page.evaluate` on `<html>`). Expected: navy primary buttons, pill shapes, overlays on solid surface (frosted in glass), close button at the left edge, no yellow anywhere.
- [ ] **Step 7: Commit** `git commit -m "ui: shadcn core components themed to unihub + /dev/ui gallery"`, push, open PR 1 ("shadcn foundation, no visible change").

---

## Phase 1: dialogs and drawers (PR 2)

### Task 4: `ResponsiveDialog` + ratchet test

**Files:**
- Create: `src/components/ui/responsive-dialog.tsx`
- Create: `tests/responsiveDialog.test.tsx`, `tests/noHandDialogs.test.ts`

**Interfaces:**
- Consumes: `Dialog*`, `Drawer*` (Task 3); `useMinWidth(px: number): boolean` from `src/components/focusShared.ts`.
- Produces:
  ```ts
  export function ResponsiveDialog(props: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: React.ReactNode;           // rendered as Dialog/DrawerTitle (accessible name)
    description?: React.ReactNode;    // DialogDescription; visually hidden when omitted-but-needed
    full?: boolean;                   // full-screen Dialog at every width (no drawer)
    className?: string;               // on the content element
    children: React.ReactNode;
  }): React.JSX.Element
  ```
  Breakpoint: `useMinWidth(640)` → Dialog, else Drawer (`direction="bottom"`). Content max height `92dvh`, scrolls inside; drawer has bottom safe-area padding.

- [ ] **Step 1: Write failing tests** `tests/responsiveDialog.test.tsx` (happy-dom; stub `window.matchMedia` to return `matches` per test):
  - `renders a modal dialog named by its title`: with `open`, `getByRole("dialog", { name: "עריכת מפגש" })` exists and has `aria-modal="true"` (desktop and phone width).
  - `Escape asks to close`: `fireEvent.keyDown(document.activeElement!, { key: "Escape" })` → `onOpenChange` called with `false`.
  - `phone width renders the drawer`: matchMedia false → content has `data-vaul-drawer` attribute; desktop → it doesn't.
  - `full renders a dialog even on phone`: `full` + matchMedia false → no `data-vaul-drawer`.
  - `inherits rtl`: wrapped in `<DirectionProvider direction="rtl">`, the dialog element's closest `[dir]` is `rtl`.
- [ ] **Step 2:** `tests/noHandDialogs.test.ts`: `it("no hand-built dialogs outside the allowed list")`: scan `src/**/*.tsx` except `src/components/ui/` for `role="dialog"` or `role='dialog'`; collect file basenames; `expect(found.sort()).toEqual(ALLOWED.sort())` with `ALLOWED = ["FocusDesktop.tsx","MeetingEditor.tsx","QuickLog.tsx","RoutinesBoard.tsx","SemesterCalendar.tsx","SessionEditor.tsx","SessionToggle.tsx","SpotifyPlayer.tsx","VideoStrip.tsx"]`. Second case `it("no window.confirm")`: no `confirm(` matches `/\bconfirm\(/` outside `ui/`; `ALLOWED_CONFIRM = ["CourseManager.tsx","GoalParts.tsx","MockExam.tsx","PastExamBank.tsx"]`. Each later task shrinks these lists.
- [ ] **Step 3: Run** `npx vitest run tests/responsiveDialog.test.tsx tests/noHandDialogs.test.ts`. Expected: responsiveDialog FAILS (module missing); noHandDialogs PASSES (baseline).
- [ ] **Step 4: Implement** `ResponsiveDialog` per the interface.
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `git commit -m "ui: ResponsiveDialog (dialog on desktop, drawer on phone) + dialog ratchet test"`.

### Task 5: Form editors (SessionEditor, MeetingEditor, QuickLog)

**Files:** Modify `src/components/SessionEditor.tsx`, `src/components/MeetingEditor.tsx`, `src/components/QuickLog.tsx`, `tests/noHandDialogs.test.ts`

**Interfaces:** Consumes `ResponsiveDialog` (Task 4), `Button` (Task 3). Each component's exported props stay unchanged, so callers don't change.

- [ ] **Step 1:** Remove the three names from `ALLOWED` in `tests/noHandDialogs.test.ts`; run it. Expected: FAIL listing them.
- [ ] **Step 2:** In each, replace the hand-built backdrop + `role="dialog"` wrapper, the manual Escape listener and the `createPortal` (QuickLog) with `<ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title=…>`; the `<form>` becomes the child (no role). Header close button and title markup go (ResponsiveDialog provides them). Submit and cancel use `Button` (default / ghost). Keep pending opacity, error text and all logic.
- [ ] **Step 3: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 4: Commit** `git commit -m "ui: session, meeting and quick-log editors on ResponsiveDialog"`.

### Task 6: Calendar, routine and player overlays

**Files:** Modify `src/components/SemesterCalendar.tsx` (EventEditor ~l.1628 and RoutineEditor ~l.2006), `src/components/RoutinesBoard.tsx` (~l.345), `src/components/SpotifyPlayer.tsx` (~l.306), `tests/noHandDialogs.test.ts`

**Interfaces:** As Task 5. Calendar drag/undo behaviour untouched; the undo toast stays hand-made until Phase 4.

- [ ] **Step 1:** Remove `SemesterCalendar.tsx`, `RoutinesBoard.tsx`, `SpotifyPlayer.tsx` from `ALLOWED`; run the test. Expected: FAIL.
- [ ] **Step 2:** Migrate the four overlays as in Task 5, Step 2. The Spotify player keeps its error line outside the dialog.
- [ ] **Step 3: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 4: Commit** `git commit -m "ui: calendar, routine and spotify overlays on ResponsiveDialog"`.

### Task 7: Full-screen overlays and confirms

**Files:** Modify `src/components/FocusDesktop.tsx`, `src/components/SessionToggle.tsx` (timer ~l.327, wrap-up ~l.567), `src/components/VideoStrip.tsx`, `src/components/CourseManager.tsx`, `src/components/GoalParts.tsx`, `src/components/MockExam.tsx`, `src/components/PastExamBank.tsx`; Create `src/components/ui/confirm.tsx`; Modify `tests/noHandDialogs.test.ts`; Create `tests/confirm.test.tsx`

**Interfaces:**
- Consumes: `ResponsiveDialog` with `full` (Task 4), `AlertDialog*` (Task 3).
- Produces: `useConfirm(): (opts: { title: string; body?: string; confirm?: string /* default "מחיקה" */; cancel?: string /* default "ביטול" */; destructive?: boolean }) => Promise<boolean>`, plus `<ConfirmHost />` rendered once in `src/app/(app)/layout.tsx`.

- [ ] **Step 1: Write failing test** `tests/confirm.test.tsx` (happy-dom): a button calling `await confirm({ title: "למחוק את הבחינה?" })`; clicking it shows `getByRole("alertdialog", { name: "למחוק את הבחינה?" })`; clicking "מחיקה" resolves `true`; a second run clicking "ביטול" resolves `false`; Escape resolves `false`.
- [ ] **Step 2:** Empty both `ALLOWED` lists in `tests/noHandDialogs.test.ts`. Run both tests. Expected: FAIL.
- [ ] **Step 3:** Implement `useConfirm`/`ConfirmHost` (a small module-level store + AlertDialog). Replace the 4 `confirm(...)` calls with `await confirm({...})` using the same Hebrew text they show today, `destructive: true` where they delete.
- [ ] **Step 4:** FocusDesktop, the SessionToggle timer and wrap-up, and the VideoStrip player become `ResponsiveDialog full`; keep their internal layout, keyboard shortcuts and Spotify auto-start/stop exactly as they are. FocusDesktop's `matchMedia("(min-width: 1280px)")` panel logic stays.
- [ ] **Step 5:** BookReader: confirm its key handler (~l.784) still sees `[role=dialog][aria-modal]` from Radix content (covered by Task 4's test). No code change unless it doesn't.
- [ ] **Step 6: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 7: Commit** `git commit -m "ui: focus, video and confirm dialogs on shadcn; no hand-built dialogs left"`.

### Task 8: Phase 1 verification and PR

- [ ] **Step 1:** Demo-mode screenshots as in Task 3 Step 6, for `/dev/ui`, Today (QuickLog FAB open, session editor open), `/semester` (event editor open), `/routines` (editor open), at 390 and 1440, classic/bold/glass × light/dark. Expected: phone editors are bottom drawers with a grab handle and safe-area padding; desktop editors are centred; full-screen focus covers the screen; Hebrew title right-aligned, close at left; no layout shift behind the overlay.
- [ ] **Step 2:** Keyboard pass on desktop width: Tab stays inside the open dialog, Esc closes, focus returns to the button that opened it.
- [ ] **Step 3:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 4:** Push `shadcn-dialogs`, open PR 2 ("Pop-ups on shadcn: drawers on phone, proper dialogs on desktop") with the screenshots.
