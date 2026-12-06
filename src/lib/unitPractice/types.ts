/** Authored unit-practice content: what content/practice/<course>/unit-<n>.json holds. */

export type KnowledgeItem = {
  kind: "mcq" | "truefalse" | "recall";
  prompt: string;
  /** mcq only */
  options?: string[];
  /** mcq: index into options; truefalse: the boolean; recall: the model answer (Markdown+TeX) */
  answer: number | boolean | string;
  explanation: string;
  /** the statement in the book, e.g. "משפט 3.18" */
  ref?: string;
};

export type Checkpoint = {
  prompt: string;
  options: string[];
  answer: number;
  /** why the right option is right (shown after any pick) */
  explanation: string;
  /** shown on a wrong pick: a direction, never the answer */
  nudge: string;
};

export type Part = {
  label: string;
  prompt: string;
  /** full worked solution */
  solution: string;
  /** what a full-marks answer must contain */
  checklist: string[];
  points: number;
  checkpoints: Checkpoint[];
};

export type Question = {
  n: number;
  style: "maman" | "exam";
  title: string;
  intro: string;
  difficulty: 1 | 2 | 3;
  parts: Part[];
};

export type UnitSource = {
  course: string;
  unit: number;
  title: string;
  /** regex on book chapter titles, for "read again" links */
  chapter_match: string;
  pass_pct?: number;
  items: KnowledgeItem[];
  questions: Question[];
};
