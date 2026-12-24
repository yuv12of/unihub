/**
 * The daily review dose: a short, fixed number of due cards a day, so a backlog never turns into
 * "282 cards waiting". Courses with the nearest exam go first, and no course takes more than
 * PER_COURSE, so every course keeps moving. Pure, so the morning email, Today and tests agree.
 */
export const DAILY_CARDS = 15;
export const PER_COURSE = 6;
/** minutes per card, the same estimate the session agenda uses */
export const CARD_MINUTES = 0.75;

export interface DoseExam {
  course_code: string;
  date: string;
}

/**
 * Cards to review today per course.
 * due: cards due now per course. reviewedToday: cards already reviewed today per course
 * (they count toward the dose, so the dose doesn't refill after a review).
 * exams: the next exam of each course (lib/planner nextExams), nearest first.
 */
export function dailyDose(
  due: Record<string, number>,
  exams: DoseExam[],
  reviewedToday: Record<string, number> = {},
  total = DAILY_CARDS,
  perCourse = PER_COURSE,
): Record<string, number> {
  const examOf = new Map(exams.map((e) => [e.course_code, e.date]));
  const codes = [...new Set([...Object.keys(due), ...Object.keys(reviewedToday)])].sort(
    (a, b) => (examOf.get(a) ?? "9999").localeCompare(examOf.get(b) ?? "9999") || a.localeCompare(b),
  );
  const dose: Record<string, number> = {};
  let left = total;
  // first pass: up to perCourse each, nearest exam first; second pass: fill what is left
  for (const cap of [perCourse, total]) {
    for (const code of codes) {
      if (left <= 0) break;
      const have = dose[code] ?? 0;
      const available = (due[code] ?? 0) + (reviewedToday[code] ?? 0) - have;
      const take = Math.max(0, Math.min(cap - have, available, left));
      if (take > 0) {
        dose[code] = have + take;
        left -= take;
      }
    }
  }
  return dose;
}

export function doseMinutes(n: number): number {
  return n > 0 ? Math.max(3, Math.ceil(n * CARD_MINUTES)) : 0;
}
