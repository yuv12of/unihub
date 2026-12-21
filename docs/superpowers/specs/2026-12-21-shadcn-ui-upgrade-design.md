# shadcn UI upgrade: design (21.12.2026)

## Intent
Make Unihub feel consistent and polished, especially on the phone, by rebuilding its hand-made controls on shadcn/ui components, and add a few utilities those components make cheap. Features don't change. The page layout restructure proposed in `claude/UI-V2.md` (time rail, 4 tabs, "שלי" hub) is a separate job; this work gives it better building blocks.

## Goals
- One set of controls, built on shadcn (Radix underneath), for every dialog, dropdown, checkbox/switch, tab row, collapsible section and toast.
- Proper keyboard, focus-trap and screen-reader behaviour, which the hand-built dialogs only partly have.
- Phone editors open as swipe-up drawers. Desktop keeps centred dialogs.
- New utilities: a command menu (⌘K on desktop, search button on phone), a date picker in editors, charts for hours and goals.

## Non-goals
- No layout or navigation restructure (that is UI-V2).
- No change to server actions, data, planner logic or routes.
- No new visual identity.

## Anti-goals (a failure even if it works)
- The site looks like a default shadcn site: neutral greys, Geist/Inter, shadcn's default radius.
- Any of the 8 palettes, 5 styles (classic/soft/bold/glass/notebook) or light/dark/auto stops applying to the new controls.
- Something points or opens the wrong way in Hebrew (menus on the wrong side, chevrons, slider direction, drawer slide direction).
- Math inside Hebrew text (MathText, `bdi dir=ltr`) breaks inside the new components.
- Touch targets shrink below the current ≥40px (44px for large) rule, or contrast drops below the rules at the top of globals.css.
- A big-bang change: every phase must ship and work on its own.

## Constraints
- Next.js 16.4 (read `node_modules/next/dist/docs/` before code, per AGENTS.md), React 19.3, Tailwind v4 (CSS-first `@theme inline` in `src/app/globals.css`, no tailwind.config).
- `<html lang="he" dir="rtl">`. shadcn has first-class RTL since Jan 2026: `components.json` with `"rtl": true`, components added through the CLI get logical classes, plus `DirectionProvider direction="rtl"` (shadcn `direction` component) in the root layout. Directional icons get `rtl:rotate-180`. Don't re-run `shadcn migrate rtl` on already-migrated files (not idempotent).
- Theme tokens live in globals.css: `--bg --surface --ink --ink-soft --rule --rule-strong --highlight --accent-bg --on-accent --ok --bad`, course colours `--c-*`, panel tokens `--panel-bg/-border/-radius/-shadow`, `--display-face`. `data-style` overrides Tailwind's `--radius-sm…3xl` directly. Palettes/styles are applied before paint by LOOK_BOOT and synced by LookSync.
- Highlighter yellow is only for "needs attention soon" (globals.css rule). shadcn components must never use it as a default accent.
- Calm mode turns off animation: drawer/dialog/toast motion must respect it (and `prefers-reduced-motion`).
- Tests: `npm test` (vitest + node runners) must stay green. Live site auto-deploys from `main` (Vercel), so each phase lands as its own PR.

## Approaches considered
1. **Phased rollout: foundation, then groups of controls, then utilities (chosen).** Each group ships live on its own; an RTL or theming mistake is caught in one group. Slower to see the whole result.
2. Everything in one go: fastest to a finished look, but one huge diff that is hard to check page by page on a phone, and an RTL bug would land everywhere at once.
3. Utilities only, existing controls untouched: least work, but leaves two kinds of controls side by side, against the consistency goal.

The owner picked 1, and chose to keep the current identity over shadcn's default look.

## Decided
- **Keep the identity**: navy ink, one highlighter, Secular One display face, Heebo text, course colours, all palettes and styles.
- **Phased rollout**, order below.
- Builder's calls stated to the owner and not objected to: Radix as the shadcn base (built-in direction support), Sonner for toasts, Vaul (shadcn Drawer) for phone drawers.

## Design

### Phase 0: foundation (no visible change)
- `components.json` (style new-york or current default, `rtl: true`, `tsx: true`, aliases `@/components/ui`, `@/lib/utils`, css `src/app/globals.css`, baseColor irrelevant because tokens are mapped by hand). Add `cn()` in `src/lib/utils.ts` (clsx + tailwind-merge).
- **Free the `accent` name first** (builder's call): globals.css maps `--color-accent` to `--accent-bg` (the navy selected/hero fill), and 15 files use `bg-/text-/border-accent` with that meaning, but shadcn components use `accent` for a pale hover surface. Phase 0 renames those uses to `primary` (same token, `--accent-bg`) in one mechanical commit, so nothing changes on screen, and `accent` is then free for shadcn.
- **Token bridge, written by hand** (don't let `shadcn init` rewrite globals.css): in `@theme inline`, map shadcn names onto existing tokens:
  `--color-background: var(--bg)` (not `--page-bg`, which is a gradient in soft/glass/notebook and is invalid as a colour), `--color-foreground: var(--ink)`, `--color-card/popover: var(--surface)` with `-foreground: var(--ink)`, `--color-primary: var(--accent-bg)` / `-foreground: var(--on-accent)`, `--color-secondary`/`--color-muted`/`--color-accent` = a `color-mix` of `--rule` on `--surface` with `-foreground` `--ink` (muted-foreground `--ink-soft`), `--color-destructive: var(--bad)`, `--color-border: var(--rule)`, `--color-input: var(--rule-strong)`, `--color-ring: var(--ink)`. Charts: `--chart-1…5` from course colours `--c-blue/green/purple/orange/teal`.
  Overlays (Dialog, Drawer, Popover, Sheet, Sonner) use `--surface`, with the panel border and shadow tokens. In the glass style they're frosted (`--panel-bg` + backdrop blur) to match its panels; solid in the other styles (builder's call).
  Radius: shadcn components use Tailwind's `rounded-md/lg/xl`, which `data-style` already overrides, so styles carry through. Don't add shadcn's `--radius` calc chain on top of it.
- `DirectionProvider` in `src/app/layout.tsx`. Also add a `TooltipProvider` if tooltips are used.
- One `/dev/ui` page, gated on the existing admin check (`is_admin` / `admin_users`, same as /admin) (builder's call), showing every new component in every state, for checking palettes × styles × light/dark × phone width. The quickest way to catch theming and RTL problems.
- `.btn/.chip/.seg` stay. The shadcn `Button` gets variants that reproduce them (default = `.btn-primary`, outline = `.btn`, ghost = `.btn-ghost`, pill radius, ≥40px). Old classes remain until pages move over.

### Phase 1: dialogs and drawers
A `ResponsiveDialog` wrapper: Dialog at ≥ sm, Drawer below. Move the hand-built `role="dialog"` overlays onto it: SessionEditor, MeetingEditor, QuickLog, RoutinesBoard editor, SemesterCalendar EventEditor, SessionToggle/FocusTimer, FocusDesktop, SpotifyPlayer, VideoStrip modal. FocusDesktop and the VideoStrip player are full-screen Dialog/Sheet, not a drawer. BookReader and AssignmentReader are full pages (`/books/[id]`, `/courses/[code]/assignment/[n]`) and stay pages; only overlays inside them move. BookReader's key handler skips when `[role=dialog][aria-modal]` exists: check Radix sets those attributes (it does for modal Dialog) and that drawers do too. Confirm-before-delete flows use AlertDialog.

### Phase 2: form controls
Select (the 26 `<select>`s), Checkbox and Switch (the 35 checkboxes; settings on/off rows become Switch, list ticks stay Checkbox), Input, Textarea, Label, RadioGroup where radios exist, Slider for text size / volume. Keep `SaveButton`/`ActionForm` behaviour; restyle them with Button. Textareas keep `dir=rtl` + `unicode-bidi: plaintext`. Also: Field (label + help + error, consistent in Settings forms), Combobox (searchable course picker in quick add and SessionEditor; "jump to chapter" in the reader), Input Group (quick-add line with icon and send button), Spinner (pending state in SaveButton and other submit buttons), Button Group (timer and Spotify controls).

### Phase 3: structure
- `Tabs` in Fold.tsx re-implemented on shadcn Tabs (underlined variant, the single tab style UI-V2 asks for), keeping the `#hash` + localStorage behaviour and old anchors, with a fade at the scrolling edge.
- `Fold` on Collapsible, keeping remembered open state. The 13 `<details>` become Collapsible/Accordion.
- `.seg` segmented controls become ToggleGroup. `.chip` filters become Toggle/ToggleGroup.
- Sidebar replaces the desktop/iPad nav (Nav.tsx), collapsing to the icon rail on iPad portrait; same destinations as today (UI-V2's restructure is separate, but this is its base).
- Sheet for the phone "more" menu, the reader's chapter list and mail reading.
- Item for list rows (colour mark, name, one fact, arrow): course, routine, hobby, goal lists.
- Empty for empty states: one line and one clear action.
- Scroll Area for tab rows and long lists (scroll-edge fade); Carousel replaces Fold.tsx `Gallery` swipe rows; Breadcrumb on course → chapter → reader.
- Context Menu on calendar items (done / skip / move / edit), also on long-press.
- Alert for deadline and extension warnings, so they stop using the highlighter.
- Avatar (+ stacked group) for Avatar.tsx and the "studying now" strip.
- Tooltip for icon-only buttons; Popover for small pickers; DropdownMenu for row "more" menus; Skeleton in loading.tsx; Badge for tags (no highlighter by default).

### Phase 4: toasts
Sonner `<Toaster>` in the app layout (RTL position, themed by the token bridge, calm mode = no motion). Replace the hand-made toasts (calendar undo, study log undo, focus tasks, DegreePlanner, MeetingEditor…) with `toast()` plus an Undo action; BadgeToast moves onto it too. Server-action failures that the client already receives (the `act.ts` wrappers throw an Error for `{failed}`) show as an error toast where they currently fail silently. Action return shapes don't change.

### Phase 5: utilities
- **Command menu** (shadcn Command/cmdk in a Dialog): ⌘K / Ctrl+K on desktop, search icon in the phone header and sidebar. Groups: go to page, my courses (→ /courses/[code]), books and chapters (→ reader), routines/goals/hobbies, actions (quick add event, log study, start focus, rough day). Quick-add text typed in the menu goes through the existing `lib/quickAdd.ts` parser. Data: one new read-only server action (through `guard.ts` `action()`) returning a light index (titles + hrefs), fetched when the menu first opens. This is the only new server action, and existing actions are untouched (builder's call, within the non-goal's intent).
- **Date picker**: shadcn Calendar + Popover (react-day-picker) with Hebrew locale and week starting Sunday, replacing native date inputs in EventEditor, SessionEditor, study log add-past-hours, goals.
- **Charts**: shadcn Chart (Recharts) replacing hand-drawn PaceChart/GoalChart/hours charts where it reads better; course colours per series; the Heatmap stays custom.

- **Progress** for weekly goal, chapter reading progress, assignment hours done vs needed.
- **Data Table** (sort/filter) for the study log, degree grades and past-exam bank.
- **Hover Card**: course chip → next deadline; friend name → their week.
- **Kbd + keyboard layer**: N new event, L log study, F focus, ⌘K menu; hints shown in the command menu and next to actions; off while typing in a field.
- **Calendar range mode** for marking several rough days or a vacation at once.
- **Week-in-review sheet** (new feature, owner approved 21.12): Saturday evening, a drawer/sheet with hours per course this week (chart, course colours), sessions that slipped, and next week's deadlines; opened from a Today card from Sat 18:00 and from the weekly-planning routine. Read-only; uses existing data (session_status, plan, deadlines).
- **iPad split study view** (new feature, owner approved 21.12): Resizable layout putting the book reader beside notes / the practice-marks list, and the meetup room beside its slides; handle position remembered per device; phone keeps the single column.

## Left to the builder
- Exact component list per phase and the order inside a phase.
- shadcn "style" choice, as long as the anti-goals hold.
- Whether a full-screen modal is Dialog or Sheet.
- How many PRs per phase (each must be shippable).
- The exact Item/Empty copy per page, and which lists get Data Table vs plain rows.
- Which charts are worth moving to Recharts and which stay custom (bundle size counts on the phone).
- Removing old `.btn/.chip/.seg` CSS once nothing uses it.

## Checks for every phase
- `npm test` and `npm run build` pass.
- `/dev/ui` and the touched pages screenshotted at 390 px and 1440 px, in at least classic + bold + glass styles, light and dark, plus one non-default palette.
- RTL: menus/popovers open toward the inline-start correctly, drawers slide up, chevrons point the right way, Tab key order follows reading order.
- Keyboard: Esc closes, focus returns to the trigger, focus is trapped in dialogs.
