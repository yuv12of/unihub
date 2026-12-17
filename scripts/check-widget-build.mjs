// After `next build`: checks the prerendered /widget.js (the code every Scriptable widget downloads) is what the
// phone can run: it parses, exports a run function, and carries no compiler helper JavaScriptCore would not have.
// Usage: npm run check:widget. Warns and passes when the file is not found (its place may move between Next versions).
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const app = join(root, ".next/server/app");
const HELPERS = ["_async_to_generator", "__name(", "require(", "__turbopack", "_interop_require", "_define_property", "_object_spread"];

/** The prerendered body of /widget.js: .next/server/app/widget.js.body (Next 16), else any widget.js*.body below app/. */
function find() {
  const direct = join(app, "widget.js.body");
  if (existsSync(direct)) return direct;
  if (!existsSync(app)) return null;
  const hit = readdirSync(app, { recursive: true }).map(String).find((f) => /(^|[\\/])widget\.js[^\\/]*\.body$/.test(f));
  return hit ? join(app, hit) : null;
}

const file = find();
if (!file) {
  console.warn(`check:widget: no prerendered /widget.js under ${app}; skipped (run after next build; the path may have moved).`);
  process.exit(0);
}
const code = readFileSync(file, "utf8");
const fail = (why) => {
  console.error(`check:widget: ${file}: ${why}`);
  process.exit(1);
};

const found = HELPERS.filter((h) => code.includes(h));
if (found.length) fail(`contains compiler helpers Scriptable does not have: ${found.join(", ")}`);
const m = { exports: {} };
try {
  new Function("module", code)(m);
} catch (e) {
  fail(`does not parse: ${e instanceof Error ? e.message : String(e)}`);
}
if (!m.exports || typeof m.exports.run !== "function") fail("does not export a run function");
console.log(`check:widget: ok (${file}, ${code.length} characters, exports run)`);
