# shadcn Form Controls Implementation Plan (Phase 2a: choices)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move every dropdown, checkbox, on/off setting, radio and slider onto shadcn controls themed to Unihub, add a spinner to save buttons, a searchable "jump to chapter" in the reader, the quick-add input group and grouped timer/Spotify controls.

**Architecture:** Components come from the shadcn-ui/ui GitHub source (`apps/v4/registry/new-york-v4/ui`), imports rewritten to `@/lib/utils` / `@/components/ui`, then `npx shadcn migrate rtl <file>` per file, then themed by the Phase 0 token bridge. Each control family is swapped across the app in one task, guarded by a ratchet test that fails on any raw element left outside `src/components/ui/`. Forms keep working through FormData: Radix Checkbox/Switch/RadioGroup render hidden native inputs carrying `name`/`value`.

**Tech Stack:** Next.js 16.4, React 19.3, Tailwind v4, Radix (`radix-ui`), cmdk (new dependency, for the chapter jump), vitest + happy-dom + @testing-library/react.

**Spec:** `docs/superpowers/specs/2026-12-21-shadcn-ui-upgrade-design.md` (Phase 2)

**Branch:** `shadcn-forms` from `main` (9257d9f) → one PR.

**Split:** Phase 2 is cut in two. This plan (2a) covers choices and the listed extras. The text-field sweep (171 `<input>` and 16 `<textarea>` in 54 files → `Input`/`Textarea`/`Field`) is plan 2b: a large, purely visual change best reviewed alone.

**One departure from the spec (for the owner to confirm):** the spec's "searchable course picker in quick add and SessionEditor" is not built. With 3 courses, the existing one-tap course chips are faster than a search box. The searchable picker goes where the list is long: the reader's jump to chapter (111 chapters in 20407). It uses Command in a Popover, which Phase 5's command menu needs anyway, instead of shadcn Combobox, which would add a second headless library (`@base-ui/react`).

## Global Constraints
- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (AGENTS.md).
- Component sources: copy from `/tmp/shadcn-src/repo/apps/v4/registry/new-york-v4/ui/` (re-clone `https://github.com/shadcn-ui/ui` sparse if missing). The registry host ui.shadcn.com is blocked. Rewrite `from "cn"` → `@/lib/utils` and `@/registry/new-york-v4/ui/` → `@/components/ui/`. Run `npx shadcn@latest migrate rtl src/components/ui/<file>.tsx --yes` once per new file. Never twice on the same file.
- Never edit globals.css through the CLI. No neutral greys, no Geist/Inter, no highlighter as a default.
- Touch targets ≥ 40px on touch screens (the control or its label row). Checked/on state uses `primary` (navy `--accent-bg`); off/unchecked edges use `--rule-strong`.
- Forms submit exactly the same FormData as before (same names, `"on"` for checked, absent when unchecked, same select values).
- No change to server actions, data, planner logic or routes.
- `npm test` and `npm run build` pass at the end of every task.

## Review Focus
1. **Settings forms submit the same values.** A server page form with `defaultChecked` switches and named selects must post identical FormData. Pinned by `formCompat.test.tsx` (Task 1).
2. **iPhone dropdowns keep the native wheel picker.** Selects become shadcn `NativeSelect`, not Radix Select, so iOS still shows its own picker and screen readers announce a select. Pinned by `formCompat.test.tsx` asserting the rendered element is a `<select>` (Task 1).
3. **Calm mode and RTL for Switch/Slider.** The switch thumb travels toward the inline-end when on (left in Hebrew). A volume slider's minimum sits at the inline-start (right). Pinned by `rtlControls.test.tsx` (Task 1); seen in the gallery screenshots (Task 6).
4. **A controlled checkbox (`checked` + `onChange`) still works** after the change to Radix's `onCheckedChange(boolean | "indeterminate")`. Profile "calm mode" and the goal step ticks must toggle once per tap. Pinned in `formCompat.test.tsx` (Task 1); the swap in Task 3 maps `onChange={(e) => f(e.target.checked)}` to `onCheckedChange={(v) => f(v === true)}`.
5. **Jump-to-chapter on a 111-chapter book.** Typing Hebrew or a chapter number finds the chapter. Enter jumps, Esc closes, and focus returns to the trigger. Pinned by `chapterJump.test.tsx` (Task 5).

---

### Task 1: Choice primitives + compatibility tests + gallery

**Files:**
- Create (copy + migrate): `src/components/ui/{label,native-select,checkbox,switch,radio-group,slider,spinner}.tsx`
- Modify: themed classes in those files; `src/app/(app)/dev/ui/Gallery.tsx` (new "בחירות" row)
- Test: `tests/formCompat.test.tsx`, `tests/rtlControls.test.tsx`

**Interfaces:**
- Produces: `NativeSelect` (all `<select>` props, `className`) + `NativeSelectOption`; `Checkbox` (Radix: `checked`, `defaultChecked`, `onCheckedChange(v: boolean | "indeterminate")`, `name`, `value`); `Switch` (same, `onCheckedChange(v: boolean)`); `RadioGroup` (`value`/`defaultValue`, `onValueChange(v: string)`, `name`) + `RadioGroupItem` (`value`); `Slider` (`value`/`defaultValue: number[]`, `onValueChange(v: number[])`, `min`, `max`, `step`, `name`); `Spinner` (svg props); `Label`.

- [ ] **Step 1: Write failing tests** (`// @vitest-environment happy-dom`):
  - `formCompat.test.tsx`:
    - `checkbox posts "on" when checked and nothing when not`: a `<form>` with `<Checkbox name="show" defaultChecked />` and `<Checkbox name="rest" />` → `new FormData(form)`: `get("show") === "on"`, `has("rest") === false`.
    - `switch posts like a checkbox`: same with `Switch`. Also a click on an unchecked switch → `get(name) === "on"`.
    - `native select posts its value and is a real select`: `<NativeSelect name="city" defaultValue="haifa">` with options `jerusalem`/`haifa` → `get("city") === "haifa"`; `form.querySelector("select")` not null.
    - `radio group posts the chosen value`: `<RadioGroup name="kind" defaultValue="b">` → `get("kind") === "b"`.
    - `slider posts its number`: `<Slider name="vol" defaultValue={[40]} />` → `get("vol") === "40"`.
    - `controlled checkbox toggles once per click`: state `false`; click → `onCheckedChange` called once with `true`; rerender checked → `aria-checked="true"`.
  - `rtlControls.test.tsx` (wrapped in `<DirectionProvider dir="rtl">`, `<html dir="rtl">`):
    - `switch thumb carries the rtl translate`: checked switch's thumb `className` contains `rtl:data-[state=checked]:-translate-x-` (the migrated logical class).
    - `slider runs right-to-left`: root has `dir="rtl"` (Radix sets it from the provider).
- [ ] **Step 2: Run** `npx vitest run tests/formCompat.test.tsx tests/rtlControls.test.tsx`. Expected: FAIL (modules missing).
- [ ] **Step 3: Copy, rewrite imports, migrate rtl, theme:**
  - Checkbox: `size-5` box, `border-rule-strong`, checked `bg-primary text-primary-foreground border-primary`, radius `rounded-[0.3rem]`.
  - Switch: track `h-6 w-11` (off `bg-rule-strong`, on `bg-primary`), thumb `bg-surface`.
  - Radio: `size-5`, ring `border-rule-strong`, dot `bg-primary`.
  - Slider: track `bg-rule`, range `bg-primary`, thumb `size-5 bg-surface border-2 border-primary`.
  - NativeSelect: same look as today's selects: `rounded-lg border border-rule-strong bg-surface px-2 py-1.5 pe-8 min-h-10`.
  - Spinner: inherits `currentColor`.
  - Gallery: add a row with each control in on/off/disabled states.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `ui: shadcn choice controls (select, checkbox, switch, radio, slider, spinner) themed to unihub`.

### Task 2: Settings page, profile and save buttons

**Files:** Modify `src/app/(app)/settings/page.tsx`, `src/components/ProfileParts.tsx`, `src/components/FocusMusic.tsx`, `src/components/FriendsParts.tsx`, `src/components/FormBits.tsx`; Test: `tests/saveButton.test.tsx`

**Interfaces:**
- Consumes: Task 1 controls; `Button` (Phase 0).
- Produces: `SaveButton` keeps its signature `({ children = "שמירה", done = "נשמר" })`. It now renders `Button` and shows `<Spinner />` + "שומר…" while pending.

Rule for this task: a row that turns a setting on or off (show holidays, rest mode, Shabbat times, fill routine, calm mode, sharing toggles, music auto-start) → `Switch`. A day's "study on this day" toggle in the weekly table (`on-${d}`, settings l.129) → `Checkbox` (it's a tick in a grid). Keep each existing `name`, `defaultChecked` and label text.

- [ ] **Step 1: Write the failing test** `tests/saveButton.test.tsx`: render `SaveButton` inside a form whose action is a never-resolving promise; submit; expect button `disabled`, text `שומר…`, and an element with `role="status"` inside the button (Spinner has `role="status"` and `aria-label="טוען"`). Then resolve; expect text `שמירה`, then `נשמר` in the status span.
- [ ] **Step 2: Run** `npx vitest run tests/saveButton.test.tsx`. Expected: FAIL (no spinner).
- [ ] **Step 3: Implement.** SaveButton on `Button` + `Spinner` (Spinner `aria-label` changed to `"טוען"`). Swap the toggles listed above per the rule.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `ui: settings and profile toggles on Switch, save buttons with spinner`.

### Task 3: Every remaining checkbox and radio

**Files:** Modify the files listed by the ratchet (today: GoalParts, SemesterCalendar, DegreePlanner, unitPractice/{UnitUpload,ReviewPanel,PartView}, SubmitCheck, StudyHelp, StuckList, RoutinesBoard, MeetupRoom, MeetingEditor, HobbyParts, GradeCalculator, ExamKit, ExamDates, CheckedNotes, AssignmentChecklist; radios in ExamDates, GoalParts, GradeCalculator, HobbyParts, SemesterCalendar). Create `tests/noRawChoices.test.ts`.

**Interfaces:** Consumes Task 1. Controlled native → Radix mapping: `checked={x} onChange={(e) => f(e.target.checked)}` → `checked={x} onCheckedChange={(v) => f(v === true)}`. Radios: a group of `<input type="radio" name=N value=V checked onChange>` → `<RadioGroup name=N value onValueChange>` with `RadioGroupItem` per option; keep the visible labels (`<Label htmlFor>` with matching `id`).

- [ ] **Step 1: Write the failing ratchet** `tests/noRawChoices.test.ts`: scan `src/**/*.tsx` except `src/components/ui/`.
  - `it("no raw checkboxes")`: `/type=["']checkbox["']/` → `expect(files).toEqual([])`.
  - `it("no raw radios")`: `/type=["']radio["']/` → `[]`.
  - Leave `it.todo("no raw selects")` and `it.todo("no raw ranges")` for Task 4.
- [ ] **Step 2: Run it.** Expected: FAIL listing the files above.
- [ ] **Step 3:** Swap each file. Checkboxes that are list ticks get a ≥40px label row (`flex min-h-10 items-center gap-3`) when they don't have one already.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `ui: all checkboxes and radios on shadcn`.

### Task 4: Every select and slider

**Files:** Modify the 16 select files (RoutinesBoard, DegreePlanner, HobbyParts, AssignmentReader, practice/RrefDrill, assignments/AssignmentBoard, SpotifyPlayer, SocialBits, SemesterCalendar, ProfileParts, IfThenPlans, GoalParts, FocusReader, BookUpload, AssignmentFiles; BookReader's chapter select is replaced in Task 5) and the range in SpotifyPlayer. Modify `tests/noRawChoices.test.ts`.

**Interfaces:** `<select …>` → `<NativeSelect …>`, `<option>` → `<NativeSelectOption>`, with props unchanged. Range → `Slider` with `value={[v]} onValueChange={([n]) => …}`, and the slider element gets `data-vaul-no-drag` (it sits in the phone drawer; deferred review item from PR #22).

- [ ] **Step 1:** Turn the two `it.todo` into real tests: `/<select\b/` → `[]` except `BookReader.tsx` (allowed until Task 5, list `["BookReader.tsx"]`); `/type=["']range["']/` → `[]`. Run. Expected: FAIL.
- [ ] **Step 2:** Swap each file.
- [ ] **Step 3: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 4: Commit** `ui: selects on NativeSelect, volume on Slider`.

### Task 5: Jump to chapter, quick-add input group, grouped controls

**Files:**
- Create via copy: `src/components/ui/{popover,command,input-group,button-group}.tsx` (`npm i cmdk`)
- Create: `src/components/ChapterJump.tsx`
- Modify: `src/components/BookReader.tsx` (replace the chapter `<select>` at ~l.133), `src/components/QuickAdd.tsx`, `src/components/FocusDesktop.tsx` + `src/components/SessionToggle.tsx` (timer controls), `src/components/SpotifyPlayer.tsx` (prev/play/next), `tests/noRawChoices.test.ts` (empty the BookReader allowance)
- Test: `tests/chapterJump.test.tsx`

**Interfaces:**
- Produces: `ChapterJump({ chapters, current, onPick }: { chapters: { idx: number; title: string; done: boolean }[]; current: number; onPick: (idx: number) => void })`. A trigger button shows the current chapter title (a ✓ prefix when done). It opens a Popover with `Command`: an input with placeholder `"חיפוש פרק או מספר"`, items labelled `"<idx+1>. <title>"`, and empty text `"אין פרק כזה"`.

- [ ] **Step 1: Write failing tests** `tests/chapterJump.test.tsx` (happy-dom, rtl), with 111 generated chapters, including `{ idx: 42, title: "ערימות" }`:
  - `finds a chapter by Hebrew title`: open, type `ערימ` → exactly one option, named `43. ערימות`.
  - `finds a chapter by number`: type `43` → the first option is `43. ערימות`.
  - `Enter picks it`: `onPick` called with `42`, popover closed, and focus back on the trigger.
  - `Escape closes without picking`: `onPick` not called, focus on the trigger.
- [ ] **Step 2: Run.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement** ChapterJump and use it in BookReader in place of the select, keeping `go(idx)`.
  - QuickAdd: wrap its line in `InputGroup` (calendar icon addon at the start, send `InputGroupButton` at the end), keeping its submit behaviour and the `aria-label`s.
  - Timer controls (pause / finish / cancel) and Spotify prev/play/next: wrap each set in `ButtonGroup` with `Button`s, keeping handlers, `aria-label`s and the existing keyboard shortcuts.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `ui: searchable jump-to-chapter, quick-add input group, grouped timer and player controls`.

### Task 6: Verification and PR
- [ ] **Step 1:** Demo-mode screenshots (the script from Phase 1, `/home/claude/tools/`) of `/dev/ui`, `/settings`, `/books/<demo id if any>` and `/goals` at 390 and 1440, in classic/bold/glass × light/dark plus palette `forest`. Expected: navy checked/on states, no yellow, switch thumbs at the left when on, the iOS-style native select arrow on the inline-end side.
- [ ] **Step 2:** Keyboard pass on `/dev/ui`: Space toggles checkbox/switch, arrow keys move radio and slider (Left increases in RTL for the slider), Tab order follows reading order.
- [ ] **Step 3:** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 4:** Push `shadcn-forms`, open the PR with screenshots and a "Deferred items" section for anything left.
