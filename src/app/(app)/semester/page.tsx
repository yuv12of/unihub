import { colorVar, getGoals } from "@/lib/goals";
import { getModules } from "@/lib/userdata";
import { Suspense } from "react";
import { jewishDays, jewishPrefs } from "@/lib/hebcal";
import { duration } from "@/lib/time";
import Link from "next/link";
import { connection } from "next/server";
import { SemesterCalendar, type CalItem } from "@/components/SemesterCalendar";
import { progressKey } from "@/lib/progress";
import { getMyProfile, getMyStudyDays, getNames, getPeople, getUserPlan, getVacationDays } from "@/lib/userdata";
import { vacationsOf } from "@/lib/vacation";
import { occurrencesFor } from "@/lib/planfor";
import { awakeWindow, CATEGORY } from "@/lib/routines";
import { addDays } from "@/lib/semester";
import { cutOf, sessionKey } from "@/lib/planner";
import { academicByDay } from "@/lib/academic";
import { canEditMeeting, changeNote } from "@/lib/eventEdit";
import { supabaseEnabled } from "@/lib/supabase/config";
import { semester, todayInIsrael, typeLabel, themeOf } from "@/lib/semester";

export default function SemesterPage() {
  return (
    <>
      <h1 className="font-display text-4xl">לוח שנה</h1>
      <p className="mt-2 text-ink-soft">
        הגשות, בחינות, הלוח האקדמי ומפגשי הלימוד שלך. לחצו על שעה פנויה (או על שורת ״כל היום״) כדי להוסיף אירוע, גם חוזר. גררו אירוע כדי להזיז אותו, או את הקצה התחתון שלו כדי לשנות משך.
      </p>
      <Suspense fallback={<div className="mt-8 h-[36rem] animate-pulse rounded-xl bg-rule/60" aria-hidden />}>
        <Semester />
      </Suspense>
    </>
  );
}

async function Semester() {
  await connection();
  const today = todayInIsrael();
  const [{ progress, exams, plan, events, status, studied: sessionMinutes, pastSessions, courses, routines, logs, offDays, manualOff, prefs }, people] = await Promise.all([getUserPlan(today), getPeople()]);
  const [studied, me] = await Promise.all([getMyStudyDays(), getMyProfile()]);
  // Past days too, so study that wasn't marked in time can still be marked (not from before I joined).
  const sessions = [...pastSessions(me?.created_at ? todayInIsrael(new Date(me.created_at)) : undefined), ...plan.sessions];
  const { wake, bed } = awakeWindow(routines);
  const [nh, nm] = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()).split(":").map(Number);
  const connected = people.filter((p) => p.i_follow === "accepted" || p.follows_me === "accepted");
  const names = await getNames([...events.flatMap((e) => (e.guests ?? []).map((g) => g.invitee)), ...events.map((e) => e.invited_by ?? "").filter(Boolean)]);

  const items: CalItem[] = [];
  for (const c of courses) {
    const theme = themeOf(courses, c.code);
    for (const a of c.assignments) {
      const status = progress[progressKey(c.code, a.n)]?.status;
      items.push({
        date: a.due,
        kind: "due",
        color: theme.color,
        label: `${typeLabel[a.type]} ${a.n} ב${theme.short}${a.originalDue ? " (הוארך)" : ""}`,
        done: status === "submitted" || status === "skipped",
      });
    }
  }
  for (const e of exams) {
    const theme = themeOf(courses, e.course_code);
    items.push({
      date: e.date,
      kind: "exam",
      color: theme.color,
      label: `בחינה ב${theme.short}, מועד ${e.moed}`,
      start: e.start_time ?? undefined,
      end: e.start_time ? `${String(Math.min(23, Number(e.start_time.slice(0, 2)) + 3)).padStart(2, "0")}${e.start_time.slice(2)}` : undefined,
    });
  }
  for (const s of sessions) {
    const key = sessionKey(s);
    items.push({
      date: s.date,
      kind: "study",
      color: themeOf(courses, s.courseCode).color,
      short: themeOf(courses, s.courseCode).short,
      label: s.title,
      start: s.start,
      end: s.end,
      minutes: s.minutes,
      studied: status[key] === "done" ? sessionMinutes[key] : undefined,
      sessionKey: key,
      status: status[key],
      note: [status[key] === "done" && sessionMinutes[key] != null && sessionMinutes[key] !== s.minutes ? `למדת ${duration(sessionMinutes[key])}` : "", !status[key] && s.date < today ? "עבר. בוצע או דולג?" : "", s.fromCode ? `במקום ${themeOf(courses, s.fromCode).short}` : s.moved ? "הוזז ידנית" : "", s.why ? `יותר זמן כאן: ${s.why}` : ""].filter(Boolean).join(" · ") || undefined,
      study: !status[key] && s.date >= today ? { moved: !!s.moved, moveKey: s.moveKey ?? key, code: s.courseCode } : undefined,
      cut: status[key] === "done" ? undefined : cutOf(s),
    });
  }
  for (const ev of events) {
    items.push({
      date: ev.date,
      kind: ev.kind === "tutorial" ? "tutorial" : "event",
      color: ev.course_code ? themeOf(courses, ev.course_code).color : "var(--ink-soft)",
      label: (ev.cancelled ? "בוטל: " : "") + (ev.location ? `${ev.title} (${ev.location})` : ev.title) + (ev.kind === "other" && ev.source !== "manual" && ev.start_time && ev.end_time ? " · לא חובה" : ""),
      optional: ev.kind === "other" && ev.source !== "manual",
      done: ev.cancelled,
      note: ev.invited_by
        ? `הזמנה מ${names[ev.invited_by]?.name ?? "חבר/ה"}`
        : ev.guests?.length
          ? `עם ${ev.guests.map((g) => `${names[g.invitee]?.name.split(" ")[0] ?? "?"}${g.status === "accepted" ? " ✓" : g.status === "declined" ? " ✕" : " ?"}`).join(", ")}`
          : undefined,
      start: ev.start_time ?? undefined,
      end: ev.end_time ?? undefined,
      eventId: ev.id,
      deletable: ev.source === "manual" && !ev.invited_by,
      editable: ev.source === "manual" && !ev.invited_by,
      title: ev.title,
      location: ev.location ?? undefined,
      blocks: ev.kind === "custom",
      seriesId: ev.series_id ?? undefined,
      repeat: ev.repeat ?? undefined,
      ...(ev.source === "google" && { note: "מיומן Google" }),
      // a university meeting: this one meeting can be moved or cancelled by hand
      ...(canEditMeeting(ev) && { meeting: { original: ev.edit ?? null, cancelled: ev.cancelled } }),
      ...(ev.edit && { note: changeNote(ev.edit, ev) }),
    });
  }
  const mineIds = new Set(routines.filter((r) => r.user_id === me?.id).map((r) => r.id));
  // Routines: four weeks back to ten weeks ahead (sleep stays out of the calendar).
  for (const o of occurrencesFor({ routines, logs, events, plan: { ...plan, sessions }, today, from: addDays(today, -28), to: addDays(today, 70), offDays })) {
    if (o.category === "sleep") continue;
    items.push({
      date: o.date,
      kind: "routine",
      color: CATEGORY[o.category].color,
      label: `${o.emoji} ${o.title}`,
      start: o.start ?? undefined,
      // A routine running to midnight (23:15–00:00) ends at "24:00" so it stays a timed block in time order.
      end: o.start && o.end ? (o.end > o.start ? o.end : "24:00") : undefined,
      done: o.done,
      routine: {
        id: o.routineId,
        key: o.key,
        flexible: o.flexible,
        mine: !!me && mineIds.has(o.routineId),
        moved: !!o.moved,
        title: o.title,
      },
    });
  }
  const jp = jewishPrefs(prefs.jewish);
  if (jp.show || jp.times)
    for (const d of Object.values(await jewishDays(jp, addDays(today, -28), addDays(today, 200)))) {
      if (jp.show) for (const h of d.holidays) items.push({ date: d.date, kind: "academic", color: "var(--ink-soft)", label: `✡ ${h.title}`, holiday: h.major && d.rest });
      if (jp.times && d.candles) items.push({ date: d.date, kind: "academic", color: "var(--ink-soft)", label: `🕯️ הדלקת נרות ${d.candles}` });
      if (jp.times && d.havdalah) items.push({ date: d.date, kind: "academic", color: "var(--ink-soft)", label: `✨ הבדלה ${d.havdalah}${d.parasha ? ` · ${d.parasha}` : ""}` });
    }
  // Goals: deadlines, and open milestones and tasks that have a date, as all-day items.
  if ((await getModules()).goals) {
    const gd = await getGoals();
    for (const g of gd.goals) {
      if (g.status !== "active") continue;
      const color = colorVar(g.color);
      if (g.due) items.push({ date: g.due, kind: "academic", color, label: `יעד: ${g.title}` });
      for (const m of gd.milestones) if (m.goal_id === g.id && m.due && !m.done_at) items.push({ date: m.due, kind: "academic", color, label: `${m.title} (${g.title})` });
      for (const t of gd.tasks) if (t.goal_id === g.id && t.due && !t.done_at) items.push({ date: t.due, kind: "academic", color, label: `${t.title} (${g.title})` });
    }
    for (const t of gd.tasks) if (!t.goal_id && t.due && !t.done_at) items.push({ date: t.due, kind: "academic", color: "var(--ink-soft)", label: t.title });
  }
  const vacationDays = await getVacationDays();
  for (const d of vacationDays) items.push({ date: d, kind: "academic", color: "var(--ink-soft)", label: "🏖️ חופשה", holiday: true });
  for (const a of academicByDay()) {
    items.push({ date: a.date, kind: "academic", color: "var(--ink-soft)", label: a.title, holiday: a.holiday });
  }

  return (
    <div className="mt-8">
      <SemesterCalendar
        items={items}
        today={today}
        editable={supabaseEnabled}
        people={connected.map((p) => ({ id: p.id, name: p.name }))}
        offDays={manualOff}
        vacations={vacationsOf(vacationDays)}
        balance={{ studied, goal: me?.weekly_goal_minutes ?? null, wake, bed, nowMin: nh * 60 + nm }}
        repeatUntil={courses.flatMap((c) => c.assignments.map((a) => a.due)).sort().at(-1) ?? addDays(today, 90)}
        legend={courses.map((c) => ({ color: themeOf(courses, c.code).color, label: c.name }))}
        courses={courses.map((c) => ({ code: c.code, short: themeOf(courses, c.code).short, color: themeOf(courses, c.code).color }))}
      />
      {exams.length === 0 && (
        <p className="mt-4 text-sm text-ink-soft">
          מועדי הבחינות עוד לא הוזנו.{" "}
          <Link href="/settings" className="underline underline-offset-4 decoration-rule hover:text-ink">
            להוספה בהגדרות
          </Link>
        </p>
      )}
    </div>
  );
}
