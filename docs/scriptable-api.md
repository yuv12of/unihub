# Scriptable API cheat sheet (checked against docs.scriptable.app on 17.12.2026)

Nothing here can be run in this workspace. The fake in `tests/helpers/scriptableFake.ts` must expose EXACTLY this surface (names and arity), and must THROW on anything else (unknown method → natural TypeError; setting an unknown property → throw, e.g. sealed instances or a Proxy), so that a typo or an invented API fails a test instead of failing on the phone.

## Globals
- `config.widgetFamily`: "small" | "medium" | "large" | "extraLarge" (iPad only) | "accessoryRectangular" | "accessoryInline" | "accessoryCircular" | null (not in a widget). Also `config.runsInWidget`, `config.runsInAccessoryWidget`, `config.runsInApp` (booleans).
- `args.widgetParameter`: string | null (the "Parameter" field of the widget's settings).
- `Script.setWidget(widget)`, `Script.complete()`.
- `Device.language()` → e.g. "he", "en"; `Device.isPad()` → boolean. Do NOT use `Device.isUsingDarkAppearance()` (unreliable in widgets).
- `importModule(name)`: returns the file's `module.exports`; bare names are searched relative to the importer, then iCloud Drive/Scriptable, then the app-group folder, then the local documents folder. Absolute paths: undocumented.

## ListWidget (root; lays its children out VERTICALLY)
Properties: `backgroundColor: Color`, `backgroundGradient`, `backgroundImage`, `addAccessoryWidgetBackground: boolean` (Lock Screen), `spacing: number` (default 0), `url: string` (tap target of the whole widget), `refreshAfterDate: Date` (earliest refresh; iOS may refresh later).
Methods: `addText(text) → WidgetText`, `addDate(date) → WidgetDate`, `addImage(image) → WidgetImage`, `addSpacer(length | null) → WidgetSpacer` (null = flexible), `addStack() → WidgetStack`, `setPadding(top, leading, bottom, trailing)`, `useDefaultPadding()`, `presentSmall()`, `presentMedium()`, `presentLarge()`, `presentExtraLarge()`, `presentAccessoryInline()`, `presentAccessoryCircular()`, `presentAccessoryRectangular()` (all return Promise).

## WidgetStack (lays out HORIZONTALLY by default, top-aligned)
Properties: `backgroundColor`, `backgroundGradient`, `backgroundImage`, `spacing`, `size: Size` (0 = automatic), `cornerRadius`, `borderWidth`, `borderColor`, `url: string` (per-element links work only in medium and larger Home Screen widgets, not in small or Lock Screen).
Methods: `addText`, `addDate`, `addImage`, `addSpacer(length | null)`, `addStack`, `setPadding(top, leading, bottom, trailing)`, `topAlignContent()`, `centerAlignContent()`, `bottomAlignContent()`, `layoutHorizontally()`, `layoutVertically()`.

## WidgetText
Properties: `text`, `textColor: Color`, `font: Font`, `textOpacity` (0–1), `lineLimit` (0 = no limit), `minimumScaleFactor` (0–1), `shadowColor`, `shadowRadius`, `shadowOffset`, `url`.
Methods: `leftAlignText()`, `centerAlignText()`, `rightAlignText()`.

## WidgetDate (live text that iOS updates by itself)
Same properties as WidgetText but `date: Date` instead of `text`.
Methods: `leftAlignText()`, `centerAlignText()`, `rightAlignText()`, `applyTimeStyle()`, `applyDateStyle()`, `applyRelativeStyle()` ("2 hours, 23 minutes"), `applyOffsetStyle()`, `applyTimerStyle()` (a running timer from/to the date). A timer/relative text takes the full width of its row.

## WidgetImage
Properties: `image`, `resizable` (default true), `imageSize: Size`, `imageOpacity`, `cornerRadius`, `borderWidth`, `borderColor`, `containerRelativeShape`, `tintColor`, `url`.
Methods: `leftAlignImage()`, `centerAlignImage()`, `rightAlignImage()`, `applyFittingContentMode()`, `applyFillingContentMode()`.

## WidgetSpacer
Property: `length`.

## Values
- `new Color(hex: string, alpha?: number)`; `Color.dynamic(lightColor, darkColor)`; `Color.white()`, `Color.black()`, `Color.clear()`. Properties `hex`, `red`, `green`, `blue`, `alpha`.
- `Font.systemFont(size)`, `Font.regularSystemFont(size)`, `Font.mediumSystemFont(size)`, `Font.semiboldSystemFont(size)`, `Font.boldSystemFont(size)`, `Font.heavySystemFont(size)`, `Font.lightSystemFont(size)`, rounded: `Font.regularRoundedSystemFont(size)`, `Font.mediumRoundedSystemFont(size)`, `Font.semiboldRoundedSystemFont(size)`, `Font.boldRoundedSystemFont(size)`; monospaced: `Font.regularMonospacedSystemFont(size)`, `Font.boldMonospacedSystemFont(size)`; `new Font(name, size)`.
- `new Size(width, height)`, `new Point(x, y)`, `new Rect(x, y, width, height)`.

## Request
`new Request(url)`; properties `url`, `method` (default GET), `headers` (string map), `body`, `timeoutInterval` (seconds, default 60), `response` (after a load: `statusCode`, `headers`, …). Methods `load()`, `loadString()`, `loadJSON()`, `loadImage()` (Promises).
A non-2xx status does NOT reject: always read `req.response.statusCode` after `loadString()` and parse JSON yourself in a try. A network failure or timeout rejects. Set `timeoutInterval` to 15.

## FileManager
`FileManager.local()` (never `iCloud()`: it throws when iCloud is off). Methods: `documentsDirectory()`, `libraryDirectory()` (not shown to the user: use it for caches), `cacheDirectory()`, `temporaryDirectory()`, `joinPath(a, b)`, `fileExists(path)`, `readString(path)`, `writeString(path, content)`, `remove(path)`, `modificationDate(path)`.

## DrawContext (images; colours are fixed at draw time and do NOT follow light/dark)
Properties `size: Size`, `respectScreenScale: boolean`, `opaque: boolean` (set false for a transparent image). Methods `getImage()`, `setFillColor(color)`, `setStrokeColor(color)`, `setLineWidth(width)`, `fill(rect)`, `fillRect(rect)`, `fillEllipse(rect)`, `stroke(rect)`, `strokeRect(rect)`, `strokeEllipse(rect)`, `addPath(path)`, `strokePath()`, `fillPath()`, `drawText(text, point)`, `drawTextInRect(text, rect)`, `setFont(font)`, `setTextColor(color)`, `setTextAlignedLeft()`, `setTextAlignedCenter()`, `setTextAlignedRight()`.
`new Path()`: `move(point)`, `addLine(point)`, `addLines(points)`, `addRect(rect)`, `addEllipse(rect)`, `addRoundedRect(rect, cornerWidth, cornerHeight)`, `addCurve(point, control1, control2)`, `addQuadCurve(point, control)`, `closeSubpath()`. There is NO arc method: draw an arc as a polyline of short segments.

## Behaviour to design for
- Home Screen point sizes differ per device; never assume exact pixels: use flexible spacers and `lineLimit = 1` + `minimumScaleFactor`.
- Lock Screen (accessory) widgets are drawn by iOS in one tint: only text, opacity and simple shapes survive. `accessoryInline` shows one short line of text. Set `addAccessoryWidgetBackground = true` for the circle.
- Light/dark: use `Color.dynamic` everywhere on the Home Screen.
- Layout direction follows the device language: see the row helper in `src/lib/widgetScript.ts`.
- JavaScriptCore: modern JS (async/await, optional chaining, Intl) works; there is no DOM, no `fetch`, no `setTimeout` guarantee, no Node.
