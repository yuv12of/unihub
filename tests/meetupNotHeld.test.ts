import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

// the server actions can't load outside Next; the page only needs their names here
vi.mock("@/app/act", () => ({
  editMeeting: vi.fn(),
  meetupQuestionsToStuck: vi.fn(),
  saveMeetupLinks: vi.fn(),
  saveMeetupNote: vi.fn(),
  setMeetupAsked: vi.fn(),
  setMeetupAttended: vi.fn(),
}));
vi.mock("@/components/MeetupFiles", () => ({ MeetupFiles: () => null }));

const { MeetupRoom } = await import("@/components/MeetupRoom");
type Data = Parameters<typeof MeetupRoom>[0]["data"];

const base: Data = {
  code: "20474",
  date: "2026-12-08",
  name: "חשבון אינפיניטסימלי 1",
  short: "אינפי 1",
  color: "#c00",
  start: "18:00",
  end: "21:00",
  number: 4,
  total: 8,
  nextDate: "2026-12-22",
  eventId: "126b07d2-ea82-42a6-826f-c7a22dae72e3",
  cancelled: false,
  source: "sheilta",
  liveUrl: null,
  recordingsUrl: null,
  group: null,
  note: "",
  attended: null,
  files: [],
  filesDone: false,
  asked: [],
  prevDate: null,
  prevStars: [],
  questions: [],
  reading: null,
  today: "2026-12-08",
  nowMin: 0,
  editable: true,
};
const page = (d: Partial<Data>) => renderToStaticMarkup(h(MeetupRoom, { data: { ...base, ...d } }));
const at = (hh: number, mm = 0) => hh * 60 + mm;

describe("meeting page: 'didn't take place'", () => {
  test("not offered before the meeting starts", () => {
    const html = page({ nowMin: at(17, 50) });
    expect(html).toContain("מצב מפגש 4");
    expect(html).not.toContain("לא התקיים");
  });

  test("during the meeting: a quiet link in the status bar", () => {
    expect(page({ nowMin: at(18, 30) })).toContain("המנחה לא הגיע? לסמן שהמפגש לא התקיים");
  });

  test("after the meeting: next to 'was I there?'", () => {
    const html = page({ nowMin: at(21, 30) });
    expect(html).toContain("הייתי במפגש?");
    expect(html).toContain(">המפגש לא התקיים<");
  });

  test("not offered for meetings that aren't the university's, or when read-only", () => {
    expect(page({ nowMin: at(21, 30), source: "google" })).not.toContain(">המפגש לא התקיים<");
    expect(page({ nowMin: at(21, 30), editable: false })).not.toContain(">המפגש לא התקיים<");
  });

  test("a meeting that didn't take place: no number, no wrap-up, can be undone", () => {
    const html = page({ date: "2026-11-10", number: null, cancelled: true, nextDate: "2026-11-24", nowMin: at(10) });
    expect(html).toContain("· לא התקיים");
    expect(html).toContain("בעצם התקיים");
    expect(html).not.toContain("הייתי במפגש?");
    expect(html).not.toContain("מתוך");
  });
});
