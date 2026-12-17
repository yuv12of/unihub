/**
 * A strict fake of the Scriptable API, exactly the surface in
 * .superpowers/sdd/2026-12-17-scriptable-widgets/scriptable-api.md and nothing more.
 * Calling a method Scriptable does not have throws (it reads as undefined); setting a property it does not have,
 * or a property to a value of the wrong kind, throws. Everything drawn is recorded as a FakeNode tree.
 */
import { vi } from "vitest";

export interface FakeNode { type: "widget" | "stack" | "text" | "date" | "image" | "spacer"; text?: string; url?: string; props: Record<string, unknown>; children: FakeNode[] }

export const LIBRARY = "/Library";
export const DOCUMENTS = "/Documents";
export const PAYLOAD_CACHE = `${LIBRARY}/unihub-widget.json`;
export const CODE_CACHE = `${LIBRARY}/unihub-widget-code.js`;

type Kind = "color" | "font" | "number" | "string" | "boolean" | "date" | "size" | "point" | "rect" | "points" | "path" | "image" | "gradient" | "headers" | "any" | "number?";
type Methods = Record<string, (...a: unknown[]) => unknown>;

const NativeFunction = Function;
const NativeURL = URL;
/**
 * Node and browser globals JavaScriptCore in Scriptable does not have: hidden while the fake is installed, so code
 * that reaches for them fails here as it would on the phone. (Timers, process and queueMicrotask stay: vitest itself
 * needs them while the script runs; tests/widgetScript.test.ts scans the source for those names instead.)
 */
export const HIDDEN_GLOBALS = ["fetch", "Response", "Headers", "URL", "URLSearchParams", "Buffer", "require", "TextEncoder", "TextDecoder", "structuredClone", "window", "document"];
/** Every identifier the script must not use (hidden above, or unsafe to hide). */
export const DENIED_GLOBALS = [...HIDDEN_GLOBALS, "setTimeout", "setInterval", "clearTimeout", "clearInterval", "process", "queueMicrotask", "global", "globalThis"];
const tags = new WeakMap<object, string>();
const colours = new WeakMap<object, { light: string; dark: string }>();
const nodeOf = new WeakMap<object, FakeNode>();

const isKind = (v: unknown, kind: Kind): boolean => {
  switch (kind) {
    case "any": return true;
    case "number": return typeof v === "number" && Number.isFinite(v);
    case "number?": return v === null || v === undefined || (typeof v === "number" && Number.isFinite(v));
    case "string": return typeof v === "string";
    case "boolean": return typeof v === "boolean";
    case "date": return v instanceof Date && !Number.isNaN(v.getTime());
    case "headers": return !!v && typeof v === "object" && Object.values(v).every((x) => typeof x === "string");
    case "color": return !!v && typeof v === "object" && tags.get(v) === "Color";
    case "font": return !!v && typeof v === "object" && tags.get(v) === "Font";
    case "size": return !!v && typeof v === "object" && tags.get(v) === "Size";
    case "point": return !!v && typeof v === "object" && tags.get(v) === "Point";
    case "image": return !!v && typeof v === "object" && tags.get(v) === "Image";
    case "rect": return !!v && typeof v === "object" && tags.get(v) === "Rect";
    case "path": return !!v && typeof v === "object" && tags.get(v) === "Path";
    case "points": return Array.isArray(v) && v.every((p) => isKind(p, "point"));
    // No gradient class is in the cheat sheet, so nothing may be assigned as one.
    case "gradient": return false;
  }
};

const check = (name: string, args: unknown[], kinds: Kind[]) => {
  if (args.length > kinds.length) throw new TypeError(`${name}: ${args.length} arguments, Scriptable takes ${kinds.length}`);
  kinds.forEach((k, i) => {
    if (!isKind(args[i], k)) throw new TypeError(`${name}: argument ${i + 1} is not a ${k}`);
  });
};

/**
 * One Scriptable object: `props` may be read and set (values checked), `methods` may be called, `readonly` may only be
 * read. Anything else reads as undefined (so calling it throws a TypeError), and setting anything else throws.
 */
function strict(name: string, opts: { props?: Record<string, Kind>; readonly?: Record<string, unknown>; methods?: Methods; values?: Record<string, unknown>; onSet?: (k: string, v: unknown) => void }): object {
  const props = opts.props ?? {};
  const readonly = opts.readonly ?? {};
  const methods = opts.methods ?? {};
  const values: Record<string, unknown> = opts.values ?? {};
  const target = {};
  const proxy = new Proxy(target, {
    get(_t, k) {
      if (typeof k !== "string") return undefined;
      if (Object.hasOwn(methods, k)) return methods[k];
      if (Object.hasOwn(readonly, k)) return readonly[k];
      if (Object.hasOwn(props, k)) return values[k];
      return undefined;
    },
    set(_t, k, v) {
      if (typeof k !== "string" || !Object.hasOwn(props, k)) throw new TypeError(`${name} has no property ${String(k)}`);
      if (!isKind(v, props[k])) throw new TypeError(`${name}.${k} must be a ${props[k]}`);
      values[k] = v;
      opts.onSet?.(k, v);
      return true;
    },
    has(_t, k) {
      return typeof k === "string" && (Object.hasOwn(methods, k) || Object.hasOwn(readonly, k) || Object.hasOwn(props, k));
    },
    defineProperty() {
      throw new TypeError(`${name}: cannot define properties`);
    },
    deleteProperty() {
      throw new TypeError(`${name}: cannot delete properties`);
    },
  });
  tags.set(proxy, name);
  return proxy;
}

/**
 * A Scriptable class or namespace: only `statics` can be read, nothing can be set or defined, and it can be called
 * with `new` only when `ctor` is given.
 */
function strictGlobal(name: string, statics: Methods, ctor?: (...a: unknown[]) => object): object {
  const target = ctor ? function () {} : {};
  return new Proxy(target, {
    get: (_t, k) => (typeof k === "string" && Object.hasOwn(statics, k) ? statics[k] : undefined),
    set: (_t, k) => {
      throw new TypeError(`${name} has no property ${String(k)}`);
    },
    has: (_t, k) => typeof k === "string" && Object.hasOwn(statics, k),
    defineProperty: () => {
      throw new TypeError(`${name}: cannot define properties`);
    },
    deleteProperty: () => {
      throw new TypeError(`${name}: cannot delete properties`);
    },
    construct: (_t, a) => {
      if (!ctor) throw new TypeError(`${name} is not a constructor`);
      return ctor(...a);
    },
    apply: () => {
      throw new TypeError(`${name} must be called with new`);
    },
  });
}

// ---- values -------------------------------------------------------------------------------------------------------

const hexOf = (hex: string) => hex.replace(/^#/, "").toLowerCase();
function makeColor(hex: string, alpha = 1, dark?: string): object {
  const h = hexOf(hex);
  const c = strict("Color", {
    readonly: { hex: h.toUpperCase(), red: parseInt(h.slice(0, 2), 16) / 255, green: parseInt(h.slice(2, 4), 16) / 255, blue: parseInt(h.slice(4, 6), 16) / 255, alpha },
  });
  colours.set(c, { light: `#${h}`, dark: `#${dark ?? h}` });
  return c;
}
/** The light and dark hex (with #, lower case) of a fake Color. */
export const colourOf = (c: unknown): { light: string; dark: string } | undefined => (c && typeof c === "object" ? colours.get(c) : undefined);

const Color = strictGlobal("Color", {
  dynamic(light: unknown, dark: unknown) {
    check("Color.dynamic", [light, dark], ["color", "color"]);
    const l = colours.get(light as object)!;
    const d = colours.get(dark as object)!;
    return makeColor(l.light, (light as { alpha: number }).alpha, hexOf(d.dark));
  },
  white: (...a) => (check("Color.white", a, []), makeColor("#ffffff")),
  black: (...a) => (check("Color.black", a, []), makeColor("#000000")),
  clear: (...a) => (check("Color.clear", a, []), makeColor("#000000", 0)),
}, (hex: unknown, alpha?: unknown) => {
  check("new Color", alpha === undefined ? [hex] : [hex, alpha], alpha === undefined ? ["string"] : ["string", "number"]);
  if (!/^#?[0-9a-f]{6}$/i.test(hex as string)) throw new TypeError(`new Color: bad hex ${String(hex)}`);
  return makeColor(hex as string, (alpha as number | undefined) ?? 1);
});

const fonts = new WeakMap<object, { name: string; size: number }>();
const makeFont = (name: string, size: number) => {
  const f = strict("Font", {});
  fonts.set(f, { name, size });
  return f;
};
/** The constructor name (or font name) and size of a fake Font; not reachable from the script. */
export const fontOf = (f: unknown) => (f && typeof f === "object" ? fonts.get(f) : undefined);
const FONT_NAMES = [
  "systemFont", "regularSystemFont", "mediumSystemFont", "semiboldSystemFont", "boldSystemFont", "heavySystemFont", "lightSystemFont",
  "regularRoundedSystemFont", "mediumRoundedSystemFont", "semiboldRoundedSystemFont", "boldRoundedSystemFont",
  "regularMonospacedSystemFont", "boldMonospacedSystemFont",
];
const Font = strictGlobal("Font", Object.fromEntries(FONT_NAMES.map((f) => [f, (...a: unknown[]) => {
  check(`Font.${f}`, a, ["number"]);
  if (a.length !== 1) throw new TypeError(`Font.${f} takes a size`);
  return makeFont(f, a[0] as number);
}])), (name: unknown, size: unknown) => {
  check("new Font", [name, size], ["string", "number"]);
  return makeFont(name as string, size as number);
});

const valueClass = (name: string, fields: string[]) =>
  strictGlobal(name, {}, (...a: unknown[]) => {
    check(`new ${name}`, a, fields.map(() => "number"));
    if (a.length !== fields.length) throw new TypeError(`new ${name} takes ${fields.length} numbers`);
    return strict(name, { readonly: Object.fromEntries(fields.map((f, i) => [f, a[i]])) });
  });
const Size = valueClass("Size", ["width", "height"]);
const Point = valueClass("Point", ["x", "y"]);
const Rect = valueClass("Rect", ["x", "y", "width", "height"]);
const makeImage = () => strict("Image", {});

// ---- widget elements ----------------------------------------------------------------------------------------------

function element(type: FakeNode["type"], name: string, props: Record<string, Kind>, methods: (node: FakeNode) => Methods, init: Record<string, unknown> = {}): { proxy: object; node: FakeNode } {
  const node: FakeNode = { type, props: {}, children: [] };
  const values: Record<string, unknown> = { ...init };
  Object.assign(node.props, init);
  const record = (k: string, v: unknown) => {
    node.props[k] = v;
    if (k === "text") node.text = v as string;
    if (k === "url") node.url = v as string;
  };
  if (typeof init.text === "string") node.text = init.text;
  const ms = methods(node);
  for (const [k, f] of Object.entries(ms)) {
    ms[k] = (...a: unknown[]) => {
      const out = f(...a);
      if (!k.startsWith("add") && !k.startsWith("present")) node.props[k] = a.length ? a : true;
      return out;
    };
  }
  const proxy = strict(name, { props, methods: ms, values, onSet: record });
  nodeOf.set(proxy, node);
  return { proxy, node };
}

const TEXT_PROPS: Record<string, Kind> = { textColor: "color", font: "font", textOpacity: "number", lineLimit: "number", minimumScaleFactor: "number", shadowColor: "color", shadowRadius: "number", shadowOffset: "point", url: "string" };
const noArgs = (name: string) => (...a: unknown[]) => check(name, a, []);
const textMethods = (name: string): Methods => ({ leftAlignText: noArgs(`${name}.leftAlignText`), centerAlignText: noArgs(`${name}.centerAlignText`), rightAlignText: noArgs(`${name}.rightAlignText`) });

function containerMethods(name: string, node: FakeNode): Methods {
  const add = (child: { proxy: object; node: FakeNode }) => {
    node.children.push(child.node);
    return child.proxy;
  };
  return {
    addText: (...a) => {
      check(`${name}.addText`, a, ["string"]);
      return add(element("text", "WidgetText", { text: "string", ...TEXT_PROPS }, () => textMethods("WidgetText"), { text: a[0] }));
    },
    addDate: (...a) => {
      check(`${name}.addDate`, a, ["date"]);
      return add(element("date", "WidgetDate", { date: "date", ...TEXT_PROPS }, () => ({
        ...textMethods("WidgetDate"),
        ...Object.fromEntries(["applyTimeStyle", "applyDateStyle", "applyRelativeStyle", "applyOffsetStyle", "applyTimerStyle"].map((m) => [m, noArgs(`WidgetDate.${m}`)])),
      }), { date: a[0] }));
    },
    addImage: (...a) => {
      check(`${name}.addImage`, a, ["image"]);
      return add(element("image", "WidgetImage", {
        image: "image", resizable: "boolean", imageSize: "size", imageOpacity: "number", cornerRadius: "number", borderWidth: "number",
        borderColor: "color", containerRelativeShape: "boolean", tintColor: "color", url: "string",
      }, () => Object.fromEntries(["leftAlignImage", "centerAlignImage", "rightAlignImage", "applyFittingContentMode", "applyFillingContentMode"].map((m) => [m, noArgs(`WidgetImage.${m}`)])), { image: a[0] }));
    },
    addSpacer: (...a) => {
      check(`${name}.addSpacer`, a, ["number?"]);
      return add(element("spacer", "WidgetSpacer", { length: "number?" }, () => ({}), { length: a[0] ?? null }));
    },
    addStack: (...a) => {
      check(`${name}.addStack`, a, []);
      return add(makeStack());
    },
    setPadding: (...a) => {
      check(`${name}.setPadding`, a, ["number", "number", "number", "number"]);
      if (a.length !== 4) throw new TypeError(`${name}.setPadding takes 4 numbers`);
    },
  };
}

function makeStack() {
  return element("stack", "WidgetStack", {
    backgroundColor: "color", backgroundGradient: "gradient", backgroundImage: "image", spacing: "number", size: "size", cornerRadius: "number",
    borderWidth: "number", borderColor: "color", url: "string",
  }, (node) => ({
    ...containerMethods("WidgetStack", node),
    ...Object.fromEntries(["topAlignContent", "centerAlignContent", "bottomAlignContent", "layoutHorizontally", "layoutVertically"].map((m) => [m, noArgs(`WidgetStack.${m}`)])),
  }));
}

// ---- the session --------------------------------------------------------------------------------------------------

export type FakeResponse = { status: number; body: unknown } | "offline";
export interface ScriptableOpts {
  /** config.widgetFamily while running in a widget. */
  family: string;
  /** args.widgetParameter. */
  param?: string;
  /** Device.language(); default "en". */
  language?: string;
  /** Device.isPad(); default false. */
  pad?: boolean;
  /** Run inside the Scriptable app (config.runsInWidget false, widgetFamily null). */
  inApp?: boolean;
  /** Date.now() during the run. */
  now: number;
  /** Answer to …/api/widget; default "offline". */
  response?: FakeResponse;
  /** Answer to …/widget.js; default "offline". */
  script?: FakeResponse;
  /** Files on the device, by full path (see LIBRARY, DOCUMENTS). */
  files?: Record<string, string>;
}
export interface FakeRequest { url: string; method: string; headers: Record<string, string>; timeoutInterval: number }
export interface ScriptableSession {
  widget(): FakeNode;
  presented(): string | null;
  completed(): number;
  files: Record<string, string>;
  requests: FakeRequest[];
}

export function installScriptable(opts: ScriptableOpts): ScriptableSession {
  const files: Record<string, string> = { ...(opts.files ?? {}) };
  const requests: FakeRequest[] = [];
  let shown: FakeNode | null = null;
  let presented: string | null = null;
  let completed = 0;

  const ListWidget = strictGlobal("ListWidget", {}, (...a: unknown[]) => {
    check("new ListWidget", a, []);
    const presents = ["presentSmall", "presentMedium", "presentLarge", "presentExtraLarge", "presentAccessoryInline", "presentAccessoryCircular", "presentAccessoryRectangular"];
    const { proxy } = element("widget", "ListWidget", {
      backgroundColor: "color", backgroundGradient: "gradient", backgroundImage: "image", addAccessoryWidgetBackground: "boolean", spacing: "number",
      url: "string", refreshAfterDate: "date",
    }, (node) => ({
      ...containerMethods("ListWidget", node),
      useDefaultPadding: noArgs("ListWidget.useDefaultPadding"),
      ...Object.fromEntries(presents.map((m) => [m, (...x: unknown[]) => {
        check(`ListWidget.${m}`, x, []);
        shown = node;
        presented = m;
        return Promise.resolve();
      }])),
    }));
    return proxy;
  });

  const Request = strictGlobal("Request", {}, (...a: unknown[]) => {
    check("new Request", a, ["string"]);
    if (a.length !== 1) throw new TypeError("new Request takes a url");
    const values: Record<string, unknown> = { url: a[0], method: "GET", headers: {}, timeoutInterval: 60 };
    const readonly: Record<string, unknown> = { response: undefined };
    const answer = async (): Promise<string> => {
      const headers = values.headers as Record<string, string>;
      requests.push({ url: values.url as string, method: values.method as string, headers: { ...headers }, timeoutInterval: values.timeoutInterval as number });
      const path = new NativeURL(values.url as string).pathname;
      const r = path === "/api/widget" ? (opts.response ?? "offline") : path === "/widget.js" ? (opts.script ?? "offline") : "offline";
      if (r === "offline") throw new Error("The Internet connection appears to be offline.");
      readonly.response = { statusCode: r.status, headers: {} };
      return typeof r.body === "string" ? r.body : JSON.stringify(r.body);
    };
    return strict("Request", {
      props: { url: "string", method: "string", headers: "headers", body: "any", timeoutInterval: "number" },
      readonly,
      values,
      methods: {
        loadString: (...x) => (check("Request.loadString", x, []), answer()),
        loadJSON: (...x) => (check("Request.loadJSON", x, []), answer().then((t) => JSON.parse(t))),
        load: (...x) => (check("Request.load", x, []), answer()),
        loadImage: (...x) => (check("Request.loadImage", x, []), answer().then(() => makeImage())),
      },
    });
  });

  const fileManager = strict("FileManager", {
    methods: {
      documentsDirectory: (...a) => (check("documentsDirectory", a, []), DOCUMENTS),
      libraryDirectory: (...a) => (check("libraryDirectory", a, []), LIBRARY),
      cacheDirectory: (...a) => (check("cacheDirectory", a, []), "/Caches"),
      temporaryDirectory: (...a) => (check("temporaryDirectory", a, []), "/tmp"),
      joinPath: (...a) => (check("joinPath", a, ["string", "string"]), `${(a[0] as string).replace(/\/$/, "")}/${a[1] as string}`),
      fileExists: (...a) => (check("fileExists", a, ["string"]), Object.hasOwn(files, a[0] as string)),
      readString: (...a) => {
        check("readString", a, ["string"]);
        if (!Object.hasOwn(files, a[0] as string)) throw new Error(`no file ${String(a[0])}`);
        return files[a[0] as string];
      },
      writeString: (...a) => {
        check("writeString", a, ["string", "string"]);
        files[a[0] as string] = a[1] as string;
      },
      remove: (...a) => {
        check("remove", a, ["string"]);
        delete files[a[0] as string];
      },
      modificationDate: (...a) => (check("modificationDate", a, ["string"]), Object.hasOwn(files, a[0] as string) ? new Date() : null),
    },
  });
  const FileManager = strictGlobal("FileManager", { local: (...a: unknown[]) => (check("FileManager.local", a, []), fileManager) });

  /** Methods that only check their arguments: name → argument kinds (all required). */
  const checked = (cls: string, sig: Record<string, Kind[]>): Methods =>
    Object.fromEntries(Object.entries(sig).map(([m, kinds]) => [m, (...x: unknown[]) => {
      check(`${cls}.${m}`, x, kinds);
      if (x.length !== kinds.length) throw new TypeError(`${cls}.${m} takes ${kinds.length} arguments`);
    }]));
  const DrawContext = strictGlobal("DrawContext", {}, (...a: unknown[]) => {
    check("new DrawContext", a, []);
    return strict("DrawContext", {
      props: { size: "size", respectScreenScale: "boolean", opaque: "boolean" },
      values: { respectScreenScale: false, opaque: true },
      methods: {
        ...checked("DrawContext", {
          setFillColor: ["color"], setStrokeColor: ["color"], setLineWidth: ["number"], fill: ["rect"], fillRect: ["rect"], fillEllipse: ["rect"],
          stroke: ["rect"], strokeRect: ["rect"], strokeEllipse: ["rect"], addPath: ["path"], strokePath: [], fillPath: [],
          drawText: ["string", "point"], drawTextInRect: ["string", "rect"], setFont: ["font"], setTextColor: ["color"],
          setTextAlignedLeft: [], setTextAlignedCenter: [], setTextAlignedRight: [],
        }),
        getImage: (...x) => (check("DrawContext.getImage", x, []), makeImage()),
      },
    });
  });
  const Path = strictGlobal("Path", {}, (...a: unknown[]) => {
    check("new Path", a, []);
    return strict("Path", {
      methods: checked("Path", {
        move: ["point"], addLine: ["point"], addLines: ["points"], addRect: ["rect"], addEllipse: ["rect"], addRoundedRect: ["rect", "number", "number"],
        addCurve: ["point", "point", "point"], addQuadCurve: ["point", "point"], closeSubpath: [],
      }),
    });
  });

  const inApp = !!opts.inApp;
  const accessory = !inApp && opts.family.startsWith("accessory");
  const config = strict("config", { readonly: { widgetFamily: inApp ? null : opts.family, runsInWidget: !inApp, runsInAccessoryWidget: accessory, runsInApp: inApp } });
  const args = strict("args", { readonly: { widgetParameter: opts.param ?? null } });
  const Script = strict("Script", {
    methods: {
      setWidget: (...a) => {
        check("Script.setWidget", a, ["any"]);
        const n = nodeOf.get(a[0] as object);
        if (!n || n.type !== "widget") throw new TypeError("Script.setWidget takes a ListWidget");
        shown = n;
      },
      complete: (...a) => {
        check("Script.complete", a, []);
        completed++;
      },
    },
  });
  const Device = strict("Device", {
    methods: {
      language: (...a) => (check("Device.language", a, []), opts.language ?? "en"),
      isPad: (...a) => (check("Device.isPad", a, []), !!opts.pad),
    },
  });
  const importModule = (...a: unknown[]) => {
    check("importModule", a, ["string"]);
    const path = `${DOCUMENTS}/${(a[0] as string).replace(/\.js$/, "")}.js`;
    if (!Object.hasOwn(files, path)) throw new Error(`importModule: no module ${String(a[0])}`);
    const m = { exports: {} };
    new NativeFunction("module", files[path])(m);
    return m.exports;
  };

  const globals: Record<string, unknown> = { ListWidget, Color, Font, Size, Point, Rect, Request, FileManager, DrawContext, Path, config, args, Script, Device, importModule };
  for (const [k, v] of Object.entries(globals)) vi.stubGlobal(k, v);
  for (const k of HIDDEN_GLOBALS) vi.stubGlobal(k, undefined);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(opts.now);

  return {
    widget() {
      if (!shown) throw new Error("no widget was set or presented");
      return shown;
    },
    presented: () => presented,
    completed: () => completed,
    files,
    requests,
  };
}

/** Restores the real globals and clock. */
export function uninstallScriptable() {
  vi.unstubAllGlobals();
  vi.useRealTimers();
}

/** Every node of a tree, depth first. */
export const nodes = (n: FakeNode): FakeNode[] => [n, ...n.children.flatMap(nodes)];
export const texts = (n: FakeNode): string[] => nodes(n).filter((x) => x.type === "text").map((x) => x.text ?? "");
export const urls = (n: FakeNode): string[] => nodes(n).flatMap((x) => (x.url ? [x.url] : []));
