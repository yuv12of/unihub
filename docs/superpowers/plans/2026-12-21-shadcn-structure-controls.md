# shadcn Structure Controls Implementation Plan (Phase 3a)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Unihub's tabs, collapsible sections, segmented controls and toggle chips on shadcn (Radix), add tooltips to icon-only buttons, and use Skeleton for the loading page, without changing what any page shows.

**Architecture:** Components are copied from the shadcn-ui/ui GitHub source, imports rewritten, and `shadcn migrate rtl` run once per file, then themed with the token bridge. The page-facing APIs stay: `Tabs` and `Fold` in `src/components/Fold.tsx` keep their props, so the pages using them don't change. One new wrapper, `ChoiceChips`, covers every "pick one" chip or segment row. It is a ToggleGroup that can't be emptied and can post a hidden input. Ratchet tests stop hand-built pressed buttons, `<details>` and hidden chip inputs from coming back.

**Tech Stack:** Next.js 16.4, React 19.3, Tailwind v4, Radix (`radix-ui`), vitest + happy-dom + @testing-library/react.

**Spec:** `docs/superpowers/specs/2026-12-21-shadcn-ui-upgrade-design.md` (Phase 3)

**Branch:** `shadcn-structure` from `main` (3fa01c4), one PR.

**Split:** Phase 3 is cut in two.
- **3a (this plan):** Tabs, Fold/Collapsible, `<details>`, `.seg`, pressed `.chip`s, Tooltip, Skeleton, Badge on tab counts.
- **3b (next):** layout. Sidebar, Sheet (phone "more", reader chapters, mail), Item rows, Empty states, Scroll Area, Carousel, Breadcrumb, calendar Context Menu, row DropdownMenus, Alert for warnings, Avatar.

Action chips (buttons styled `.chip` with no pressed state, e.g. MeetupRoom's "insert stamp") are plain buttons and stay `.chip`. Plan 2b (text fields) is still pending; the owner chose Phase 3 first.

## Global Constraints
- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (AGENTS.md).
- Component sources: `/tmp/shadcn-src/repo/apps/v4/registry/new-york-v4/ui/`. Re-clone sparse from `https://github.com/shadcn-ui/ui` if it's missing. Rewrite `from "cn"` → `@/lib/utils` and `@/registry/new-york-v4/ui/` → `@/components/ui/`. Run `npx shadcn@latest migrate rtl src/components/ui/<file>.tsx --yes` exactly once per new file.
- Keep the look. Selected chip and segment = the accent surface, exactly as `.chip[aria-pressed=true]` / `.seg-item[aria-pressed=true]` in globals.css today. The highlighter is never used. Marks drawn on a dark surface use `ink` or a page colour, never `--accent-bg` alone (dark-mode lesson from PR #23).
- Touch targets ≥ 40px. Motion follows calm mode (already global).
- Unchanged:
  - The `#hash` + localStorage behaviour of Tabs (`tab:<id>`), including `anchors`.
  - Fold's remembered state (`fold:<id>`).
  - "Only the open tab is mounted".
  - Every FormData value (hobby `mood`).
- No change to server actions, data, planner logic or routes.
- `npm test` and `npm run build` pass at the end of every task.

## Review Focus
1. **A "pick one" row can't end up with nothing picked.** Radix single ToggleGroup sends `""` when the selected item is tapped again. Theme, text size, calendar view and filters must keep their value. Pinned by `choiceChips.test.tsx` (Task 1).
2. **Old links still open the right tab.** `/settings#opal` (an anchor inside a tab) and `/courses/20109#assignments` open that tab and scroll to the anchor. The last tab is remembered when there's no hash. Pinned by `tabs.test.tsx` (Task 2).
3. **Arrow keys in Hebrew.** In a tab row or segment row, ArrowLeft moves to the next item, i.e. leftward in RTL. Pinned by `tabs.test.tsx` and `choiceChips.test.tsx`.
4. **Server pages keep rendering.** `<details>` inside server components (Today, settings, course page) becomes a client `Collapsible` with server children. The pages must still build as server components and keep their content in the HTML (closed sections included, for find-in-page). Pinned by `collapsible.test.tsx` (closed content rendered `hidden`, not missing) (Task 3) and `npm run build`.
5. **The hobby mood still saves.** The mood picker becomes `ChoiceChips name="mood"` and must post `"1"`–`"5"`, or nothing when no mood is picked. Pinned in `choiceChips.test.tsx` (Task 1).

---

### Task 1: Primitives + `ChoiceChips`

**Files:**
- Create (copy + migrate): `src/components/ui/{tabs,collapsible,toggle,toggle-group,tooltip,skeleton,badge}.tsx`
- Create: `src/components/ui/choice-chips.tsx`
- Modify: `src/app/(app)/dev/ui/Gallery.tsx` (row "מבנה")
- Test: `tests/choiceChips.test.tsx`

**Interfaces:**
- `toggleVariants` gets `variant: "chip" | "seg"`, reproducing `.chip` / `.seg-item` (pill, `min-h-10`, `border-rule-strong`). On = `data-[state=on]:` the accent surface (`bg-primary text-primary-foreground`, matching `.chip.is-on`). `ToggleGroup` passes the variant down.
- Produces:
  ```ts
  export function ChoiceChips<T extends string>(props: {
    value: T | null;                 // null = nothing picked yet (mood)
    onChange: (v: T) => void;        // never called with "" (tapping the picked chip keeps it)
    options: { value: T; label: ReactNode; ariaLabel?: string }[];
    variant?: "chip" | "seg";        // default "chip"; "seg" renders in a .seg-style track
    name?: string;                   // posts a hidden input with the value (omitted when null)
    "aria-label": string;
    className?: string;
  }): JSX.Element
  ```

- [ ] **Step 1: Write failing tests** `tests/choiceChips.test.tsx` (happy-dom, `<html dir="rtl">`, DirectionProvider):
  - `marks the picked option`: `value="dark"` → `getByRole("radio", { name: "כהה" })` has `aria-checked="true"` (Radix single ToggleGroup renders role radio).
  - `tapping the picked option keeps it`: click "כהה" while it's picked → `onChange` not called, still checked.
  - `picking another reports it`: click "בהיר" → `onChange("light")` once.
  - `posts the value when named`: inside a form with `name="mood"`, `value="3"` → `new FormData(form).get("mood") === "3"`; `value={null}` → `has("mood") === false`.
  - `ArrowLeft moves to the next option in Hebrew`: focus the first option, press ArrowLeft → focus on the second.
- [ ] **Step 2: Run** `npx vitest run tests/choiceChips.test.tsx`. Expected: FAIL (module missing).
- [ ] **Step 3: Copy, migrate, theme.**
  - Tabs: the trigger is the underlined tab (`min-h-11 px-3 text-sm text-ink-soft`, active `font-semibold text-ink` + bottom bar `after:bg-ink`). The list has no pill background.
  - Collapsible: as is.
  - Tooltip: content `bg-ink text-bg text-xs rounded-md px-2 py-1`, arrow `fill-ink`.
  - Skeleton: `bg-rule/60 rounded-xl`, `motion-reduce:animate-none`.
  - Badge: default = `bg-primary text-primary-foreground` pill `text-[11px] px-1.5`; `outline` = `border-rule-strong`.
  - Implement ChoiceChips on ToggleGroup `type="single"`.
  - Gallery row with Tabs (3 tabs), a Fold, ChoiceChips chip and seg, a Toggle, a Tooltip, and a Skeleton.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `ui: shadcn structure primitives and ChoiceChips`.

### Task 2: `Tabs` and `Fold` on Radix

**Files:** Modify `src/components/Fold.tsx`. Test: `tests/tabs.test.tsx`, `tests/fold.test.tsx`

**Interfaces:**
- Consumes Task 1 `Tabs*`, `Collapsible*`, `Badge`.
- `Tabs` and `Fold` keep their exact current props. The 5 pages using Tabs and the 4 using Fold don't change.

- [ ] **Step 1: Write failing tests.**
  - `tabs.test.tsx`, a `Tabs id="t"` with tabs `a`, `b`, `c`; panel `c` contains `<p id="deep">`:
    - `opens the first tab and mounts only it`: `a`'s panel text present, `b`'s absent from the DOM.
    - `clicking a tab switches, remembers it and writes the hash`: click "B" → panel b shown, `localStorage.getItem("tab:t") === "b"`, `location.hash === "#b"`.
    - `opens the remembered tab with no hash`: preset `tab:t=c`, empty hash → panel c.
    - `an old anchor opens its tab`: `anchors={{ deep: "c" }}`, hash `#deep` → panel c shown.
    - `badge shows the count`: tab with `badge: 3` → the trigger's text contains `3`.
    - `ArrowLeft moves to the next tab in Hebrew`: focus trigger A, ArrowLeft → focus on B.
    - Each test fails on the current implementation (it uses buttons with `aria-selected`, no Radix `data-state`, and no arrow handling). Assert `getByRole("tab", { name: "B" })` has `data-state="active"` after selection.
  - `fold.test.tsx`:
    - `remembers being closed`: preset `fold:x=0` → content not visible, trigger `aria-expanded="false"`.
    - `toggling saves`: click → `fold:x` = `"1"` and content visible.
    - `summary shows only when closed`.
    - The trigger has `data-state` (Radix Collapsible), which fails today.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Tabs on `Tabs`/`TabsList`/`TabsTrigger`/`TabsContent`, controlled `value`. Keep the sticky header, `scroll-fade` and scroll-into-view of the active trigger. TabsContent is unmounted when inactive, which is Radix's default.
  - The badge uses `Badge`.
  - Fold on `Collapsible` (`open`/`onOpenChange`), with the same markup classes.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `ui: Tabs and Fold on Radix (same API, arrow keys, remembered state)`.

### Task 3: `<details>` → Collapsible

**Files:**
- Modify the 9 files with `<details>`: `(app)/page.tsx` ×3, `settings/page.tsx`, `courses/[code]/page.tsx`, CourseManager, ReviewPanel, Drills, GradeCalculator, BookReader, AssignmentBoard ×2. `Icon.tsx` is checked in step 1: if its match is only a name, it isn't a `<details>` element.
- Create `src/components/Disclosure.tsx`, `tests/noRawStructure.test.ts`, `tests/collapsible.test.tsx`.

**Interfaces:** Produces `Disclosure({ summary, children, defaultOpen = false, className, summaryClassName }: { summary: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string; summaryClassName?: string })`. It's a client component on `Collapsible`, keeps closed content in the DOM (`forceMount` + `hidden` when closed), and shows a chevron that rotates when open. It replaces `<details><summary>…</summary>…</details>`, keeping the details' `className` and the summary's classes, and `open` → `defaultOpen`.

- [ ] **Step 1: Write failing tests.**
  - `noRawStructure.test.ts`: `it("no <details>")`, which scans `src/**/*.tsx` except `components/ui` for `/<details\b/` and expects `[]`.
  - `collapsible.test.tsx` (`Disclosure`):
    - `closed content stays in the page, hidden`: text is in `container`, inside an element with `hidden`.
    - `opens on click`: `aria-expanded="true"`, not hidden.
    - `defaultOpen` starts open.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `Disclosure` and swap all occurrences.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS. Check the build output still lists `/`, `/settings` and `/courses/[code]` as they were (dynamic/static unchanged).
- [ ] **Step 5: Commit** `ui: disclosures on Collapsible`.

### Task 4: Segments, pressed chips and hidden chip inputs

**Files:**
- Modify every file with `seg-item` or a `.chip` carrying `aria-pressed` (ProfileParts, SemesterCalendar, and the 20 pressed-chip sites the ratchet lists).
- Modify the 3 hidden chip inputs: HobbyParts mood, SemesterCalendar routine scope (~l.1975), UnitUpload question picker.
- Modify `tests/noRawStructure.test.ts`, `tests/noRawChoices.test.ts`.

**Interfaces:** Consumes `ChoiceChips`, `Toggle`, `ToggleGroup`.
- "Pick one" rows → `ChoiceChips`: theme, text size, calendar view, filters, mood (`name="mood"`), routine scope.
- Independent on/off chips (several can be on) → `Toggle variant="chip"` (`pressed`, `onPressedChange`).
- The UnitUpload multi-pick → `ToggleGroup type="multiple" variant="chip"`, its value being the chosen ids.

- [ ] **Step 1: Extend the ratchets.**
  - `noRawStructure.test.ts`:
    - `it("no hand-built pressed chips or segments")`: scan for `/aria-pressed/` in `.tsx` outside `components/ui` and expect `[]`.
    - `it("no .seg rows")`: `/className=[^>]*\bseg\b/` → `[]`.
  - `noRawChoices.test.ts`: remove the `sr-only` exemption, so all three hidden inputs fail.
  - Run. Expected: FAIL listing the files.
- [ ] **Step 2:** Swap each site, keeping each handler's effect and label, and the `aria-label` → `ariaLabel` of icon-only options.
- [ ] **Step 3: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 4: Commit** `ui: segments and toggle chips on ToggleGroup/Toggle`.

### Task 5: Tooltips, Skeleton loading

**Files:** Modify `src/app/(app)/layout.tsx` (`TooltipProvider delayDuration={300}`), `src/app/(app)/loading.tsx`, every icon-only button that has both `title` and `aria-label` (7 today, listed by the test). Test: extend `tests/noRawStructure.test.ts`, create `tests/tooltip.test.tsx`.

**Interfaces:** Produces `IconTip({ label, children }: { label: string; children: ReactElement })`: a Tooltip around a trigger `asChild`, setting `aria-label={label}` on the child when it has none. Replaces `title=` on icon-only buttons.

- [ ] **Step 1: Write failing tests.**
  - `noRawStructure.test.ts` `it("icon buttons use IconTip, not title")`: no `<button` tag (brace-aware scan, as in `noRawChoices`) has a `title=` attribute → `[]`.
  - `tooltip.test.tsx`:
    - `shows the label on focus`: after focusing the button, `findByRole("tooltip")` has the text.
    - `keeps an accessible name`: `getByRole("button", { name: "מחיקה" })`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** IconTip and the provider, and swap the 7 sites. `loading.tsx` uses `Skeleton`, keeping its shapes and `aria-busy`.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `ui: tooltips on icon buttons, Skeleton loading page`.

### Task 6: Verification, review, PR
- [ ] **Step 1:** Demo-mode screenshots, using the scripts in `/home/claude/tools/` or the same approach.
  - Pages: `/dev/ui`, `/profile` (theme and text-size segments, tabs), `/friends`, `/semester` (view segment), `/` (disclosures).
  - Sizes and looks: 390 and 1440, classic/bold/glass × light/dark.
  - Expected: tabs underlined with an ink bar, the selected chip or segment on the accent surface as before, readable in dark mode, chevrons pointing the right way in RTL.
- [ ] **Step 2:** Keyboard pass: arrows in tab rows and segments (ArrowLeft = next in RTL), Space/Enter toggles disclosures, and the tooltip shows on focus.
- [ ] **Step 3:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 4:** Final whole-branch review by a fresh reviewer on the most capable model, then one fix pass. Push and open the PR with a "Deferred items" section.
