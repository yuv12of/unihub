# Scriptable Widgets (Home Screen and Lock Screen) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unihub's "what's next, what's due, am I on track" on the iPhone and iPad Home Screen and Lock Screen: five widgets and an iPad board, drawn by one Scriptable script from a private read-only JSON feed.

**Architecture:** A per-user widget key (`widget_feeds` → RPC `widget_feed`) opens `GET /api/widget`, which rebuilds the plan with the same code as the app (`lib/privateFeed.buildFromFeed`) and returns a ready-to-draw payload from the pure `lib/widget.ts`. `GET /widget.js` serves the drawing code (serialized from `lib/widgetScript.ts`, like `/opal-sync.js`). Settings hands the user a short loader script holding origin + key; the loader downloads, caches and runs `/widget.js`.

**Tech Stack:** Next 16.4.6 (App Router; read `node_modules/next/dist/docs/` before writing route/page code), React 19, Supabase (RLS, SECURITY DEFINER token RPC), Tailwind 4, vitest, Scriptable (JavaScriptCore on iOS).

**Spec:** `docs/superpowers/specs/2026-12-17-scriptable-widgets-design.md`

## Global Constraints

- The widget key is read-only and separate from the ingest key: table `widget_feeds`, 48 hex chars, sent only as `Authorization: Bearer <key>`, never in a URL.
- `widget_feed` returns `_feed_for(uid)` + `cards_due` + `readings` only. No mail, no push subscriptions.
- The server does all planning and all Hebrew wording; the script only draws and picks now/next by epoch ms.
- Colours, exactly: light bg `#f4f6f9`, surface `#ffffff`, ink `#16213a`, ink-soft `#535e75`, rule `#e2e7ef`, highlight `#ffe14d`; dark bg `#0c1322`, surface `#131c2f`, ink `#e6ebf5`, ink-soft `#a3aec5`, rule `#232e46`, highlight `#ffd92e`; highlight ink `#16213a` in both. Course colours come from `themeOf(courses, code).hex`.
- Highlight yellow marks only: the "now" item, and deadlines with `daysLeft <= 2`.
- Hebrew, right-to-left: rows are built trailing-first; clock ranges go through `range()` from `lib/time`.
- Old data = payload `at` more than 3 hours before the phone's clock. Deadline window = 21 days, at most 6. Exams: next 2.
- Rail items leave out: skipped sessions, cancelled events, all-day events, routines of category `sleep` and `meal`, untimed routines.
- `/widget.js` and the loader hold no user data. `/api/widget` answers `Cache-Control: no-store`.
- One RLS policy per table, one statement per policy, each in its own if-not-exists block. Migration idempotent. Never run `0000_baseline.sql` on live.
- Widget code must be self-contained (serialized with `Function.prototype.toString()`): no imports, no outer-scope references, only its arguments and Scriptable globals.
- Copy (exact): now `עכשיו`, next `הבא`, nothing left `סיימת להיום`, nothing planned `אין תוכנית להיום`, rest day `יום מנוחה`, rough day `יום קל, בלי תוכנית`, old data `הנתונים לא עדכניים`, refused key `המפתח הוחלף. העתיקו סקריפט חדש מההגדרות`, no data yet `אין חיבור`, titles `היום` / `הגשות` / `השבוע`, streak `רצף N ימים`, actions `רישום לימוד` / `הוספה מהירה` / `טיימר ריכוז` / `כרטיסים`.

## Review Focus

1. Key replaced in Settings → `/api/widget` answers 401 → the widget draws the refused-key line over the last cached payload and never throws. Test in Task 4.
2. Phone offline or server error → cached payload drawn; the old-data line appears only past 3 hours; with no cache at all, `אין חיבור`. Test in Task 4.
3. An empty day (Saturday, rest day, rough day, a user with no courses) → every widget × size draws its calm state, no blank box. Tests in Task 2 (payload) and Task 5 (script, empty payload).
4. A long day and long titles (15 items, 60-character Hebrew titles) → rows stay within each size's cap and each title is one line. Test in Task 5.
5. Phone clock outside Israel or across a summer-time change → now/next still right, because it compares `startMs`/`endMs`. Tests in Task 2 (ms values across 26.3.2027) and Task 4.
6. A mistyped or missing widget Parameter → the `next` widget. Test in Task 4.

---

### Task 1: Widget key table and feed RPC

**Files:**
- Create: `supabase/migrations/0051_widget_feed.sql`
- Test: `tests/widgetMigration.test.ts`

**Interfaces:**
- Produces: table `public.widget_feeds (user_id uuid pk → auth.users on delete cascade, token text unique default encode(extensions.gen_random_bytes(24),'hex'), created_at timestamptz default now())`; RPC `public.widget_feed(p_token text) returns jsonb` (null on a bad token).

- [ ] **Step 1: Write the failing test** (same style as `tests/checkedMigration.test.ts`, reading the SQL file)

```ts
it("creates the table idempotently with exactly one policy in an if-not-exists block", …)
// expect: "create table if not exists public.widget_feeds", one /create policy/, policy uses auth.uid() = user_id for all to authenticated
it("widget_feed is a locked-down read-only token RPC", …)
// expect fn text: /stable security definer/i, /set search_path to ''/i, "widget_feeds", "_feed_for(uid)", "'cards_due'", "'readings'"
// expect fn text NOT to contain "mails", "push_subscriptions", "ingest_tokens", "insert", "update", "delete"
// expect sql: /revoke all on function public\.widget_feed\(p_token text\) from public, anon, authenticated/
//             /grant execute on function public\.widget_feed\(p_token text\) to anon, service_role/
```

- [ ] **Step 2: Run** `npx vitest run tests/widgetMigration.test.ts` — Expected: FAIL (file missing)
- [ ] **Step 3: Write the migration.** `widget_feed` copies `calendar_feed`'s token check (`length(p_token) < 32` → null). `readings` = `jsonb_agg(course_code, ref, starts, label)` of `course_readings` where `kind = 'week'`, `semester = public.current_semester()` and `course_code` in the user's `user_courses`; `'[]'` when none.
- [ ] **Step 4: Run the test** — Expected: PASS
- [ ] **Step 5: Commit** `feat(widgets): widget key table and read-only feed RPC`

### Task 2: The payload (pure)

**Files:**
- Create: `src/lib/widget.ts`
- Test: `tests/widget.test.ts`

**Interfaces:**
- Consumes: `buildFromFeed` result type from `lib/privateFeed`; `occurrencesFor`; `sessionKey`, `nextExams`; `allDeadlines`, `themeOf`, `typeLabel`, `relativeDays`, `formatHebrewDate`, `addDays`; `weekStart`, `DAY_LETTERS`; `range`, `fromIsraelLocal` from `lib/time`; `progressKey`.
- Produces:

```ts
export interface WidgetItem { kind: "study" | "meetup" | "event" | "routine"; title: string; sub: string | null; time: string; startMs: number; endMs: number; color: string; done: boolean; url: string }
export interface WidgetDeadline { label: string; course: string; color: string; daysLeft: number; when: string; weight: number; urgent: boolean; url: string }
export interface WidgetExam { course: string; color: string; moed: string; daysLeft: number; when: string; url: string }
export interface WidgetPayload {
  v: 1; at: string; date: string; dateLabel: string;
  state: "normal" | "rest" | "off"; stateLabel: string | null;
  items: WidgetItem[]; deadlines: WidgetDeadline[]; exams: WidgetExam[];
  week: { goal: number | null; done: number; planned: number; days: { letter: string; minutes: number; today: boolean }[]; streak: number };
  counts: { cards: number; updates: number };
  reading: { course: string; color: string; label: string; url: string }[];
  links: { app: string; focus: string; log: string; add: string; study: string; calendar: string };
}
export interface WidgetExtras { origin: string; restDays: string[]; roughDays: string[]; cardsDue: number; readings: { course_code: string; ref: string; starts: string | null; label: string }[] }
export function currentStreak(studyDays: Set<string>, today: string, offDays: string[]): number
export function widgetPayload(built: ReturnType<typeof buildFromFeed>, now: { date: string; minutes: number; ms: number }, extras: WidgetExtras): WidgetPayload
```

- [ ] **Step 1: Write the failing tests.** Build `built` with `buildFromFeed` from the `tests/fixtures/owner` pieces (helper `feedOf({ today, session_status, session_minutes, off_days, progress, exams })`; freeze the date with `vi.setSystemTime`). Cases:
  - `"Sunday 25.10.2026 09:10: the rail is in time order and the 09:00 session is first"`: items sorted by `startMs`; first item `kind: "study"`, `time` = `range("09:00","10:30")`, `startMs === fromIsraelLocal("2026-10-25T09:00")`, `url === origin + "/?focus=1"`.
  - `"no sleep, meal, skipped, cancelled or all-day rows"`.
  - `"a tutorial is a meetup that opens its room"`: `kind: "meetup"`, `url` ends `/meetup/<code>/<date>`.
  - `"done sessions are marked done"` (status map with the first session's `sessionKey`).
  - `"deadlines: open ones in the next 21 days, soonest first, at most 6, urgent at two days"`; a submitted one is absent; `when === relativeDays(daysLeft)`; `label === "ממ״ן 11"`-style from `typeLabel`.
  - `"exams: the next two with days left"`.
  - `"week: seven days Sunday-first, today flagged, done and planned in minutes, goal 1200"`.
  - `"currentStreak"`: `{24.10 off, 22–23.10 + 25.10 studied}` → 3; today not yet studied but yesterday yes → counts from yesterday; a gap day → stops; none → 0.
  - `"rest day"`: date in `restDays` → `state: "rest"`, `stateLabel: "יום מנוחה"`, `items: []`. `"rough day"` → `"off"`, `"יום קל, בלי תוכנית"`.
  - `"a user with no courses gets an empty, valid payload"`.
  - `"summer time"`: an event on 2027-03-28 09:00 has `startMs === fromIsraelLocal("2027-03-28T09:00")` and differs by one hour of UTC offset from 2027-03-21.
  - `"reading: each course's latest week row that has started"`.
- [ ] **Step 2: Run** `npx vitest run tests/widget.test.ts` — Expected: FAIL
- [ ] **Step 3: Implement `currentStreak` and `widgetPayload`** as signed above. Events of today follow Today's filter (`kind !== "other" || source` opal/google). Study `sub` = `Session.why ?? null`; event `sub` = location; routine title prefixed with its emoji. Week `done` counts like `triggerContext` in `lib/reminders.ts` (`Math.max(1, minutes ?? 0)` per done key, keyed by the key's first 10 chars). Links: `/`, `/?focus=1`, `/?log=1`, `/?add=1`, `/study`, `/semester`, all prefixed with `extras.origin`. Item urls: study `/?focus=1`; meetup `/meetup/<code>/<date>`; other event `/semester`; routine `/routines`. Deadline url `/courses/<code>/assignment/<n>`; exam and reading url `/courses/<code>`.
- [ ] **Step 4: Run the tests** — Expected: PASS
- [ ] **Step 5: Commit** `feat(widgets): ready-to-draw widget payload`

### Task 3: Feed loader and `/api/widget`

**Files:**
- Create: `src/lib/widgetFeed.ts`, `src/app/api/widget/route.ts`
- Modify: `src/proxy.ts` (add `"/api/widget"` and `"/widget.js"` to `PUBLIC_PATHS`)
- Test: `tests/widgetRoute.test.ts`

**Interfaces:**
- Consumes: Task 1 RPC; Task 2 `widgetPayload`; `anonClient`, `bearer`, `buildFromFeed`, `restForFeed`, `israelNow` from `lib/privateFeed`.
- Produces: `export async function loadWidget(token: string, origin: string): Promise<WidgetPayload | null>`; `GET /api/widget` → 200 payload JSON | 401 `{ error: "unauthorized" }`.

- [ ] **Step 1: Write the failing test** (mock `@/lib/widgetFeed` with `vi.mock`):
  - no `Authorization` → 401; malformed key (not 48 hex) → 401 and `loadWidget` not called; unknown key (`loadWidget` → null) → 401.
  - good key → 200, body equals the mocked payload, header `cache-control: no-store`, `loadWidget` called with the key and the request's origin.
  - `src/proxy.ts` source contains `"/api/widget"` and `"/widget.js"` in `PUBLIC_PATHS`.
- [ ] **Step 2: Run** `npx vitest run tests/widgetRoute.test.ts` — Expected: FAIL
- [ ] **Step 3: Implement.** `loadWidget`: `rpc("widget_feed", { p_token })` → null on error/empty; `rest = await restForFeed(feed)`; `built = buildFromFeed(feed, rest)`; extras from `rest.offDays`, `feed.off_days`, `feed.cards_due`, `feed.readings`. The feed type is `Omit<PrivateFeed, "mails" | "subscriptions"> & { readings: WidgetExtras["readings"] }`; widen `buildFromFeed`'s parameter in `lib/privateFeed.ts` to that `Omit` (it reads neither field; no behaviour change, existing tests stay green). Route: `await connection()`, `bearer(req)`, as in `api/digest/route.ts`.
- [ ] **Step 4: Run the test** — Expected: PASS
- [ ] **Step 5: Commit** `feat(widgets): /api/widget behind the widget key`

### Task 4: Scriptable fake, script core and the `next` widget

**Files:**
- Create: `src/lib/widgetScript.ts`, `src/app/widget.js/route.ts`, `tests/helpers/scriptableFake.ts`
- Test: `tests/widgetScript.test.ts`

**Interfaces:**
- Consumes: `WidgetPayload` (type only).
- Produces:

```ts
/** Self-contained: serialized into /widget.js. */
export async function widgetRun(cfg: { origin: string; key: string }): Promise<void>
export function widgetScriptSource(): string            // "module.exports.run = " + widgetRun.toString() + ";"
export function widgetLoaderSource(origin: string, key: string): string   // what the user pastes into Scriptable
// tests/helpers/scriptableFake.ts
export interface FakeNode { type: "widget" | "stack" | "text" | "date" | "image" | "spacer"; text?: string; url?: string; props: Record<string, unknown>; children: FakeNode[] }
export function installScriptable(opts: { family: string; param?: string; dark?: boolean; now: number; response?: { status: number; body: unknown } | "offline"; files?: Record<string, string> }): { widget(): FakeNode; files: Record<string, string>; requests: { url: string; headers: Record<string, string> }[] }
export const texts: (n: FakeNode) => string[]
export const urls: (n: FakeNode) => string[]
```

  The fake implements what the script uses of Scriptable and nothing more: `ListWidget`, `WidgetStack` (`addStack/addText/addDate/addImage/addSpacer`, `layoutHorizontally/Vertically`, `setPadding`, `backgroundColor`, `cornerRadius`, `size`, `url`, alignment calls), text nodes (`font`, `textColor`, `lineLimit`, `minimumScaleFactor`, `rightAlignText`), `WidgetDate.applyTimerStyle/applyRelativeStyle`, `Font`, `Color` (+ `Color.dynamic`), `Size`, `Request` (`headers`, `loadJSON`, `loadString`, `response.statusCode`), `FileManager.local()` (`documentsDirectory`, `joinPath`, `fileExists`, `readString`, `writeString`), `DrawContext` + `Path` (ring and bars as an image), `config.widgetFamily`, `args.widgetParameter`, `Script.setWidget/complete`, `Device.isUsingDarkAppearance`, `Date.now` pinned to `now`.

- [ ] **Step 1: Write the failing tests** (payload fixture `tests/fixtures/widgetPayload.ts` built by hand: 5 items around `now`, 3 deadlines one urgent, 1 exam, week 620/1200, streak 4, cards 12):
  - `"asks /api/widget with the key in the Authorization header only"`: one request, URL has no query, header `Authorization: Bearer <key>`.
  - `"next, small: the item on now, marked עכשיו, with its link"`; with `now` before the first item → `הבא`; after the last → `סיימת להיום`.
  - `"next, medium: the main item and the two after it"`.
  - `"Lock Screen rectangle and inline draw the same item"` (`accessoryRectangular`, `accessoryInline`).
  - `"picks now/next by epoch ms, whatever the phone's time zone"` (run with `process.env.TZ = "America/New_York"`).
  - `"401: the refused-key line over the cached payload"` (files hold a cached payload); `"offline with a 4-hour-old cache: the old-data line"`; `"offline with a 1-hour-old cache: no such line"`; `"offline, no cache: אין חיבור"`. None throws.
  - `"a good answer is cached for next time"` (files gain the payload JSON).
  - `"rest and rough days draw the state line"`.
  - `"an unknown Parameter draws next"`.
  - `"the served source is self-contained"`: `new Function("module", widgetScriptSource())(m)` then `m.exports.run` is a function, and running it under the fake draws the same tree as calling `widgetRun` directly.
  - `"/widget.js answers JavaScript, no-store, with no key in it"`.
  - `"the loader holds origin and key, fetches /widget.js, caches it and falls back to the cache"` (run `widgetLoaderSource` under the fake with `importModule` stubbed).
- [ ] **Step 2: Run** `npx vitest run tests/widgetScript.test.ts` — Expected: FAIL
- [ ] **Step 3: Implement.** Inside `widgetRun`: palette object (Global Constraints) with `Color.dynamic`; `load()` (fetch → cache file `unihub-widget.json` → fallback, returns `{ data, note }`); helpers `row()` (trailing-first), `label()`, `pick(data, nowMs)` → `{ current, upcoming[] }`; a `WIDGETS` table keyed by Parameter with a renderer per family; `next` renderers. Small/Lock Screen set `widget.url`. `widget.refreshAfterDate` = the earlier of 15 minutes from now and the next item boundary.
- [ ] **Step 4: Run the tests** — Expected: PASS
- [ ] **Step 5: Commit** `feat(widgets): Scriptable script core, next widget, /widget.js`

### Task 5: The other widgets and the iPad board

**Files:**
- Modify: `src/lib/widgetScript.ts`
- Test: `tests/widgetScript.test.ts` (add), `tests/fixtures/widgetPayload.ts` (add `emptyPayload`, `longPayload`)

**Interfaces:**
- Consumes: Task 4 helpers and fake.
- Produces: renderers for `today` (medium 3 rows, large 7), `deadlines` (small: the soonest + count of the rest; medium 3; large 6 + exams), `week` (small: ring, `done / goal` in hours, streak; medium: + seven bars; `accessoryCircular`: ring only), `actions` (medium: four links; small: timer), `board` (`extraLarge`: today 8 rows | deadlines 4 + exams | week ring + bars | reading).

- [ ] **Step 1: Write the failing tests:**
  - a table test: every Parameter × every family (`small, medium, large, extraLarge, accessoryRectangular, accessoryCircular, accessoryInline`) × {normal, `emptyPayload`, `longPayload`} runs without throwing and produces a widget with at least one text or image.
  - `"today, large: at most 7 rows, each title one line, done rows dimmed"` with `longPayload` (15 items, 60-char titles).
  - `"deadlines: only the urgent one carries the highlight"` (exactly one node with the highlight colour).
  - `"week: hours and streak words"`: texts include `השבוע`, `רצף 4 ימים`; with `goal: null` no ring total, just hours done.
  - `"actions: four links to log, add, focus and study, the last with the count"`: `urls` equals the four payload links; texts include `כרטיסים` and `12`.
  - `"board on iPad holds all four parts"`; `"board on a large widget falls back to today"`; `"today on small falls back to next"`.
  - `"per-row links from medium up"`: `urls` of `today` large contain each drawn item's url.
- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement the renderers** and the fallback map (`today: small→next`, `board: other sizes→today`, `actions: large→medium layout`, `week: large→medium layout`, Lock Screen sizes → `next` unless `week` + circular).
- [ ] **Step 4: Run** `npx vitest run tests/widgetScript.test.ts` — Expected: PASS
- [ ] **Step 5: Commit** `feat(widgets): today, deadlines, week, actions and the iPad board`

### Task 6: Settings section

**Files:**
- Create: `src/components/WidgetSetup.tsx`
- Modify: `src/app/actions.ts` (`resetWidgetKey`), `src/lib/userdata.ts` (`getWidgetKey`), `src/app/(app)/settings/page.tsx` (calendars tab, after the Opal section), `README.md` (short "Widgets" section), `docs/PLAN.md` is not touched (the project doc is updated separately).
- Test: `tests/widgetSetup.test.ts`

**Interfaces:**
- Consumes: `widgetLoaderSource`; `ActionForm`, `SaveButton`, `CopyField` as used by the calendar section.
- Produces: `export async function resetWidgetKey()` (delete + insert own `widget_feeds` row, like `resetFeed`); `export async function getWidgetKey(): Promise<string | null>`; `export function WidgetSetup({ origin, widgetKey }: { origin: string; widgetKey: string | null })`.

- [ ] **Step 1: Write the failing test** (render `WidgetSetup` to static markup with `react-dom/server`): without a key → the create button `יצירת מפתח לווידג'טים` and no script; with a key → the loader text containing origin and key, the six Parameter names (`next, today, deadlines, week, actions, board`), the Safari sign-in note, and the replace button `מפתח חדש (הישן יפסיק לעבוד)`.
- [ ] **Step 2: Run** — Expected: FAIL
- [ ] **Step 3: Implement.** Section id `widgets`, title `וידג'טים לאייפון ולאייפד`. Steps (Hebrew): install Scriptable from the App Store → new script named Unihub, paste → Home Screen: add widget → Scriptable → pick size → edit widget: Script = Unihub, Parameter = one of the six → Lock Screen: customise → add Scriptable. A two-column table: Parameter / what it shows / sizes. Note lines: a tap opens Unihub in Safari, sign in there once; whoever holds the script can see the plan; iOS decides when widgets refresh (usually every 15–30 minutes).
- [ ] **Step 4: Run the test, then** `npm run lint` — Expected: PASS, no new warnings
- [ ] **Step 5: Commit** `feat(widgets): Settings section with the Scriptable loader`

### Task 7: Pictures, whole-suite check, pull request

**Files:**
- Create: `tests/helpers/widgetHtml.ts` (`export function widgetHtml(node: FakeNode, family: string, dark: boolean): string`, flexbox rendering at iOS point sizes: small 170×170, medium 364×170, large 364×382, extraLarge 715×345, rectangular 160×72, circular 72×72), `tests/widgetPreview.test.ts` (with `WIDGET_PREVIEW=<out dir>` set, writes one HTML page with every Parameter × size, light and dark; skipped without the variable)

- [ ] **Step 1:** Write `widgetHtml` and the preview test; run `WIDGET_PREVIEW=/tmp/widget-preview npx vitest run tests/widgetPreview.test.ts`.
- [ ] **Step 2:** Photograph the page with headless Chrome in light and dark; look at every picture; fix what reads badly (cut titles, crowding, wrong highlight) in `widgetScript.ts`; rerun Task 4–5 tests.
- [ ] **Step 3:** `npm test` — Expected: all green. `npm run lint` — Expected: clean. `npm run build` — Expected: success.
- [ ] **Step 4: Production smoke.** `UNIHUB_DEMO=1 npx next start`, `curl /widget.js`, evaluate the served text under the fake with the fixture payload: it draws the same texts as the source build (catches a bundler transform that breaks self-containment). `curl /api/widget` without a key → 401.
- [ ] **Step 5:** Push the branch, open a pull request. Body: what it adds, the migration to apply (`0051`, by hand through `execute_sql`, one statement group at a time), and the on-device checklist for the owner (each Parameter × size, light/dark, a rest day, airplane mode).
- [ ] **Step 6 (needs the owner's yes):** apply `0051` to the live database, merge, then the owner pastes the loader and reports how it looks on the devices.
