/** The tabs beside an assignment's sheet (components/AssignmentTools), and which one opens. */
export type Tool = "track" | "cite" | "hints" | "review" | "checked";

export const TOOLS: [Tool, string][] = [
  ["track", "מעקב"],
  ["cite", "משפטים"],
  ["hints", "רמזים"],
  ["review", "בדיקה"],
  ["checked", "הערות"],
];

const isTool = (t: string | null): t is Tool => !!t && TOOLS.some(([x]) => x === t);

/** A link's ?tool= (the push "go see the tutor's notes") wins; then the tab I used last; then tracking. */
export function pickTool(search: string, saved: string | null): Tool {
  const asked = new URLSearchParams(search).get("tool");
  if (isTool(asked)) return asked;
  return isTool(saved) ? saved : "track";
}
