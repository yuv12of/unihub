# Home Screen and Lock Screen widgets through Scriptable (design, 17.12.2026)

Status: APPROVED by the owner 17.12.2026 ("lets go with your suggestion"). Size: a project. Next: build plan.

## Why
Unihub is opened many times a day only to answer three questions: what is next, what is due, am I on track this
week. The owner wants those answers on the Home Screen and Lock Screen of the iPhone and the iPad, with a
one-tap jump into the timer and logging. (The "why" is my reading; the owner did not correct it.)

## Goals
- Five widgets plus one iPad board, in Unihub's look (navy ink, one yellow highlight, Hebrew right-to-left,
  light and dark), on iPhone and iPad.
- Live data from the same plan the app shows, refreshed as often as iOS allows (about every 15–30 minutes).
- Works for every approved user, not only the owner.
- Set-up is: install Scriptable, paste one script from Settings, add the widget.

## Non-goals
- Acting inside a widget (ticking a session, starting a timer without opening Unihub). Scriptable widgets open
  links; real buttons need a native app.
- A native iOS app, Live Activities, Control Center controls, Apple Watch.
- Android widgets.
- Widgets built in the Claude app (they may not hold a private key, so they cannot read live Unihub data).

## Anti-goals
- Leaking the plan: the widget key must be read-only, separate from the ingest key (which can write), kept out
  of URLs, and replaceable in one tap.
- A widget that lies: when data is old or the key is wrong, the widget says so in a calm line.
- A second design language: no colours or shapes the app does not have.

## What we know (recon 17.12)
- Unihub is an installed web app. iOS gives web apps no widgets; a widget needs a native host app.
- Scriptable (App Store, free, iPhone and iPad) runs JavaScript widgets: small, medium, large, extra large
  (iPad) and the Lock Screen accessory sizes. One tap target on small and Lock Screen; per-row links from medium.
- A tap opens the link in Safari. An installed web app keeps its own storage, so Safari needs one sign-in.
- The plan is computed in app code (`planFor`, `occurrencesFor`), not stored. Token routes already rebuild it
  from one RPC: `/api/calendar/[token]` (calendar_feeds → `calendar_feed`) and `/api/digest`
  (ingest_tokens → `private_feed` → `lib/privateFeed.buildFromFeed`).
- Deep links exist: `/?focus=1[&min=N]`, `/?log=1`, `/?add=1`, `/study`, `/semester`, `/meetup/<code>/<date>`,
  `/courses/<code>`, `/courses/<code>/assignment/<n>`.
- Proxy: token routes are listed in `PUBLIC_PATHS` (src/proxy.ts).

## Approaches considered
1. **Scriptable (chosen by the owner).** Live data, both devices, friends too, no Apple developer account. Taps
   open Unihub; the look can only be simulated before it reaches a device.
2. Claude app widgets. Real buttons and built in chat, but no private key allowed: only standalone widgets or an
   hourly feed written by a scheduled Claude task, for the owner only.
3. A native Unihub app with WidgetKit. Best result, but needs a Mac with Xcode, Apple's paid developer account,
   and cannot be built or tested from the agent's workspace.

## The design

### Data
- Table `widget_feeds` (user_id PK, token 48 hex, created_at), one row per user, own-row RLS. Same shape as
  `calendar_feeds`.
- RPC `widget_feed(p_token)`: SECURITY DEFINER, anon may execute; returns `_feed_for(uid)` plus `cards_due` and
  `readings` (this semester's `course_readings` week rows of the user's courses). Nothing else: no mail, no
  push subscriptions.
- `GET /api/widget` with `Authorization: Bearer <key>` → JSON, `Cache-Control: no-store`. 401 JSON on a bad
  key. The server does all planning and all Hebrew wording; the script only draws.
- `src/lib/widget.ts`: pure `widgetPayload(built, now, extras)` (tested). Payload v1:
  - `date`, `dateLabel`, `at`; `state` normal | rest (Shabbat/Yom Tov rest mode) | off (rough day), `stateLabel`
  - `items[]`: today's rail in time order: study sessions (not skipped), meetups and events (cancelled ones
    left out), timed routines. Each: kind, title, sub, start, end, startMs, endMs, color, done, url.
  - `deadlines[]` (open, next 21 days, at most 6): label, course, color, daysLeft, when, weight, urgent
    (≤ 2 days), url.
  - `exams[]` (next 2): course, color, moed, daysLeft, when, url.
  - `week`: goal, done, planned, `days[7]` (letter, minutes, isToday), `streak` (study days in a row; rest and
    rough days do not break it).
  - `counts`: cards due, mail updates waiting. `reading[]`: this week's label per course.
  - `links`: app, focus, log, add, study, calendar.
- The script picks now/next from `startMs`/`endMs` against the phone's clock, so the widget stays right between
  refreshes; countdowns use iOS live timer text.

### Tap rules
- Study session → `/?focus=1`. Meetup from 30 minutes before until its end → `/meetup/<code>/<date>`; other
  events → `/semester`. Routine → `/routines`. Deadline → the assignment page. Exam → the course page.
- Small and Lock Screen widgets have one link: that of their main item.

### Widgets (one script; the widget's Parameter picks which)
| Parameter | Sizes | Shows |
|---|---|---|
| `next` (default) | small, medium, Lock Screen rectangle and inline | Now or next item, course colour, live countdown; medium adds the two items after it |
| `today` | medium, large | The day in time order, done items ticked and quiet |
| `deadlines` | small, medium, large | Next assignments with days left and weight, next exam; yellow only at ≤ 2 days |
| `week` | small, medium, Lock Screen circle | Hours done against the weekly goal, streak; medium adds seven day bars |
| `actions` | medium (small = timer only) | Log study, quick add, focus timer, flashcards due with count |
| `board` | extra large (iPad) | Today, deadlines, week ring and this week's reading together |

A size a widget does not have falls back to the nearest one it has. Rest days and rough days show a calm state
line instead of a plan. Old data (older than 3 hours) and a refused key show one quiet line; the last good
payload is kept on the device and drawn meanwhile.

### Delivery
- `GET /widget.js` (public, no secrets): the widget code, as a Scriptable module. Source in
  `src/lib/widgetScript.ts`, like `opalScript.ts`.
- Settings → "יומנים וחגים" gets a "וידג'טים לאייפון ולאייפד" section: create key, a small loader script to
  copy (origin + key inside), the steps, the Parameter table, "new key" (old one stops working).
- The loader downloads `/widget.js`, caches it in Scriptable's files, and runs it. So later fixes reach the
  phone without pasting again; with no network the cached copy runs. (My call: the look cannot be tested on a
  real device from here, so the first on-device fixes must not cost the owner a re-paste each time.)

### Checks
- vitest: payload from the scrubbed owner fixture (now/next, rest day, rough day, deadlines, week, streak),
  migration text, the route's auth, and the script run against a fake of Scriptable's API for every
  widget × size (must not throw, must contain the expected words).
- Pictures: the same fake renders each widget × size to HTML, photographed in light and dark, to review the
  layout before it reaches a device. On-device look is confirmed by the owner afterwards.

## Decided by the owner
Scriptable as the host; the five widgets and the iPad board as listed.

## My calls (not asked)
- A separate read-only widget key rather than the ingest key.
- Key in the `Authorization` header, not in the URL.
- The loader + cached module delivery.
- Fonts: the system face (Scriptable cannot load Heebo or Secular One); weight and size carry the look.
- 3 hours as "old data"; 21 days as the deadline window; study streak counts days with any logged study.

## Left to the builder
Exact point sizes per family, the fake's fidelity, wording of the calm states.

## Ideas for later (not in this build)
Friends "studying now" widget; Lock Screen flashcard of the day; night-before view of tomorrow's first session;
widget previews on the Settings page; a native app for real buttons and a Lock Screen timer.
