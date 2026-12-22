/** The split view of an assignment: its sheet and the course's book on one screen. Remembered per device. */
export interface SplitView {
  on: boolean;
  /** the sheet's share of the width, side by side (percent) */
  side: number;
  /** the sheet's share of the height, one above the other */
  stack: number;
}
export const SPLIT_DEFAULT: SplitView = { on: false, side: 50, stack: 45 };
export const SPLIT_KEY = "reader:split";
/** Neither side gets smaller than this (percent). */
export const SPLIT_MIN = 25;

export function readSplit(raw: string | null): SplitView {
  let v: Partial<Record<keyof SplitView, unknown>> = {};
  try {
    v = (JSON.parse(raw || "null") as typeof v) ?? {};
  } catch {}
  const share = (x: unknown, d: number) => (typeof x === "number" && x >= SPLIT_MIN && x <= 100 - SPLIT_MIN ? x : d);
  return { on: v.on === true, side: share(v.side, SPLIT_DEFAULT.side), stack: share(v.stack, SPLIT_DEFAULT.stack) };
}
