import { test } from "node:test";
import assert from "node:assert/strict";
import { CITE_KEY, citeList, citedNumbers, compareNum, cropFor, heading, isStatementList, leadCrop, parseStatements, searchStatements, type TextPiece } from "@/lib/statements";

// Heading lines as pdf.js gives them for the Infi 1 list of definitions and theorems
test("headings: number and kind in either order, the name in (often reversed) parentheses", () => {
  const h = (line: string) => {
    const x = heading(line);
    return x ? `${x.kind} ${x.num}${x.name ? ` | ${x.name}` : ""}` : null;
  };
  assert.equal(h("1.21 משפט"), "משפט 1.21");
  assert.equal(h("משפט 2.34 )משפט הסנדוויץ'("), "משפט 2.34 | משפט הסנדוויץ'");
  assert.equal(h("( כלל הצמצום בחיבור ) 1.25 טענה"), "טענה 1.25 | כלל הצמצום בחיבור");
  assert.equal(h("( ε , N )הגדרת הגבול בלשון 2.10 הגדרה"), "הגדרה 2.10 | הגדרת הגבול בלשון ε , N");
  assert.equal(h("הגדרה 6.7 : חזקות ממשיות"), "הגדרה 6.7 | חזקות ממשיות");
});

test("headings: a kind word that came out split or shuffled, and a digit that drifted off the number", () => {
  assert.equal(heading("טע נה 1.42")?.kind, "טענה");
  assert.equal(heading("( אי־שוויון ברנולי ) 1.43 נה טע")?.kind, "טענה");
  assert.equal(heading("מ סקנה 8.8")?.kind, "מסקנה");
  assert.deepEqual(heading("( x → ∞ )גבול פונקציה כאשר 4.5 7 הגדרה"), { num: "4.57", kind: "הגדרה", name: "גבול פונקציה כאשר x → ∞" });
});

test("headings: a reference inside a sentence is not a heading", () => {
  assert.equal(heading(". 6.8 משפט"), null);
  assert.equal(heading("על־פי משפט 2.53 ומשפט הסנדוויץ',"), null);
  assert.equal(heading("lim b = L , מתקיים 2.5 3 על־פי משפט"), null);
  assert.equal(heading("משפט 2.30 ו־2.31"), null);
  assert.equal(heading("קבוצה היא אוסף של עצמים."), null);
});

test("numbers compare by parts, not as text", () => {
  assert.ok(compareNum("2.9", "2.10") < 0);
  assert.ok(compareNum("2.54", "3.1") < 0);
  assert.equal(compareNum("3.18", "3.18"), 0);
});

// A made-up list in the real layout: running heads, the owner's stamp on every page, a stray reference
const LIST = [
  ["7 1 יחידה", "ההגדרות והמשפטים בכרך א", "1 יחידה", "1.1 הגדרה", "קבוצה היא אוסף של עצמים.", "1.2 משפט", "2", ". q = 2 המקיים q לא קיים מספר רציונלי", "Dana", "Levi", "___-__-____--__-_-______-___-___-"].join("\n"),
  ["File #0001234 belongs to Dana Levi- do not distribute", "הגדרות ומשפטים 8", "משפט 1.3 )אי־שוויון המשולש(", ". a + b ≤ a + b מתקיים a b , ∈  לכל", ". 1.9 ראו גם משפט", "טע נה 1.4", "Dana . 0 < 1 a < 1 b אז a > b > 0 אם", "123456789 dana.leviatmail.com", "D C E A C B G D D"].join("\n"),
  ["9 2 יחידה", "2 יחידה", "( סדרה מונוטונית וחסומה ) 2.1 משפט", "כל סדרה מונוטונית וחסומה היא מתכנסת.", "2.2 מסקנה", "כל סדרה מונוטונית מתכנסת במובן הרחב."].join("\n"),
].join("\f");

test("a list of statements: in order, each with its page, without stamps and running heads", () => {
  const list = parseStatements(LIST);
  assert.deepEqual(
    list.map((s) => `${s.num} ${s.kind} p${s.page}`),
    ["1.1 הגדרה p1", "1.2 משפט p1", "1.3 משפט p2", "1.4 טענה p2", "2.1 משפט p3", "2.2 מסקנה p3"],
  );
  assert.equal(list[2].name, "אי־שוויון המשולש");
  assert.equal(list[4].name, "סדרה מונוטונית וחסומה");
  const all = list.map((s) => s.text).join("\n");
  assert.ok(!/Dana|Levi|File #|___|dana\.levi|D C E A|יחידה|הגדרות ומשפטים/.test(all), all);
  // the stamp on a formula's own line goes; the formula stays
  assert.match(list[3].text, /^\. 0 < 1 a < 1 b/);
});

test("a stray forward reference can't cut the list short", () => {
  const text = ["1.1 הגדרה", "א", "1.2 הגדרה", "ב", "משפט 1.9", "1.3 הגדרה", "ג", "1.4 הגדרה", "ד", "1.5 הגדרה", "ה"].join("\n");
  assert.deepEqual(
    parseStatements(text).map((s) => s.num),
    ["1.1", "1.2", "1.3", "1.4", "1.5"],
  );
});

test("the chapters that are the book's own list", () => {
  assert.ok(isStatementList("ההגדרות והמשפטים בכרך א"));
  assert.ok(isStatementList("חוברת הגדרות ומשפטים"));
  assert.ok(!isStatementList("2.2 גבולות של סדרות"));
});

test("search: by number, by words of the name and the text, and by kind", () => {
  const list = parseStatements(LIST);
  const find = (q: string) => searchStatements(list, q).map((s) => s.num);
  assert.deepEqual(find("1.3"), ["1.3"]);
  assert.deepEqual(find("משפט 2.1"), ["2.1"]);
  assert.deepEqual(find("1"), ["1.1", "1.2", "1.3", "1.4"]);
  assert.deepEqual(find("המשולש"), ["1.3"]);
  // "לסדרה" finds "סדרה"; the name outranks the text
  assert.deepEqual(find("לסדרה מונוטונית"), ["2.1", "2.2"]);
  assert.deepEqual(find("מסקנה מונוטונית"), ["2.2"]);
  assert.deepEqual(find("מתכנס"), ["2.1", "2.2"]);
  assert.deepEqual(find("אינטגרל"), []);
  assert.deepEqual(find("ס"), []);
});

test("citations in a handwritten solution: only real statement numbers, misreads repaired", () => {
  const known = new Set(["1.21", "1.37", "2.30", "2.33", "3.18", "3.26"]);
  const ocr = "GOWN of a1 =√2 n=1\n1.1.21\n,\n4an + 8\n13.18\nlim han\nCoun 2.30\n=\n2.33 coen\n3.26\n72700\n3.26\n1.800\n4L +8≥8\n√51.37\n2, 30";
  assert.deepEqual(citedNumbers(ocr, known), ["1.21", "3.18", "2.30", "2.33", "3.26", "1.37"]);
  assert.deepEqual(citedNumbers(null, known), []);
  assert.deepEqual(citedNumbers("0.5 + 7.25 = 7.75", known), []);
});

test("the list to show: what was read, minus what I rejected, plus what I added, in number order", () => {
  assert.deepEqual(citeList(["2.30", "1.37", "3.18"], ["parts", "citeno:1.37", "cite:2.12", "cite:3.18", "part:2א"]), [
    { num: "2.12", by: "me" },
    { num: "2.30", by: "auto" },
    { num: "3.18", by: "auto" },
  ]);
  assert.ok(CITE_KEY.test("cite:2.30") && CITE_KEY.test("citeno:10.2.3"));
  assert.ok(!CITE_KEY.test("cite:230") && !CITE_KEY.test("part:2א") && !CITE_KEY.test("cite:2.30; drop"));
});

// A page as text pieces (x, baseline y from the bottom): two statements and the owner's stamp
const piece = (s: string, x: number, y: number, w = 40): TextPiece => ({ s, x, y, w, h: 10 });
const PAGE: TextPiece[] = [
  piece("הגדרות ומשפטים 8", 60, 700, 90),
  piece("משפט", 380, 650),
  piece("2.33", 350, 650, 24),
  piece("תהיינה שתי סדרות מתכנסות", 200, 630, 220),
  piece("lim a ≤ lim b", 80, 610, 80),
  piece("2.34", 350, 570, 24),
  piece("משפט", 380, 570),
  piece(")משפט הסנדוויץ'(", 250, 570, 90),
  piece("תהיינה שלוש סדרות", 240, 550, 180),
  piece("Dana", 60, 60, 30),
  piece("___-__-____--__-_-______-___-___-", 60, 40, 200),
];

test("where a statement is on its printed page", () => {
  const a = cropFor(PAGE, "2.33")!;
  assert.ok(a.top > 660 && a.top < 680, String(a.top));
  // ends just above the next heading, with the formula line inside
  assert.ok(a.bottom < 610 && a.bottom > 580, String(a.bottom));
  assert.equal(a.last, false);
  const b = cropFor(PAGE, "2.34")!;
  assert.equal(b.last, true);
  // down to its last line, not to the stamp at the foot of the page
  assert.ok(b.bottom < 550 && b.bottom > 500, String(b.bottom));
  assert.ok(b.left <= 80 && b.right >= 420);
  assert.equal(cropFor(PAGE, "2.35"), null);
});

test("the end of a statement at the top of the next page", () => {
  const next: TextPiece[] = [piece("9 2 יחידה", 60, 700, 60), piece("אז גם הסדרה האמצעית מתכנסת.", 200, 660, 220), piece("2.35 טענה", 350, 620, 70), piece("טקסט", 300, 600)];
  const lead = leadCrop(next)!;
  assert.ok(lead.top > 670 && lead.bottom < 650 && lead.bottom > 620, JSON.stringify(lead));
  assert.equal(leadCrop([piece("2.35 טענה", 350, 620, 70), piece("טקסט", 300, 600)]), null);
});
