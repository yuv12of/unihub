"use server";
import { revalidatePath } from "next/cache";
import { action } from "@/app/guard";
import { meetingChangeError, UNIVERSITY_SOURCES, type MeetingChange } from "@/lib/eventEdit";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_MINE = "אפשר לשנות כך רק מפגשים שהגיעו מלוח האוניברסיטה";

/**
 * Change one meeting that came from the university's calendar (it was moved, its hours changed, it was
 * cancelled, or it moved to another room). Only this meeting changes. Fields left out stay as they are.
 * The database keeps what the calendar said, so a later sync doesn't undo the change (migration 0046).
 */
export async function editMeeting(id: string, change: Partial<MeetingChange>) {
  return action("editMeeting", async ({ supabase, userId }) => {
    if (!UUID.test(id)) throw new Error(NOT_MINE);
    const { data: ev } = await supabase
      .from("user_events")
      .select("date, start_time, end_time, location, cancelled, source, external_id")
      .match({ id, user_id: userId })
      .maybeSingle();
    if (!ev || !(UNIVERSITY_SOURCES as readonly string[]).includes(ev.source)) throw new Error(NOT_MINE);
    const { data: ed } = ev.external_id
      ? await supabase.from("event_edits").select("orig_date").match({ user_id: userId, source: ev.source, external_id: ev.external_id }).maybeSingle()
      : { data: null };
    const next: MeetingChange = {
      date: change.date ?? ev.date,
      start: change.start ?? ev.start_time ?? "",
      end: change.end ?? ev.end_time ?? "",
      location: change.location === undefined ? ev.location : change.location?.trim().slice(0, 200) || null,
      cancelled: change.cancelled ?? ev.cancelled,
    };
    const bad = meetingChangeError(next, ed?.orig_date ?? ev.date);
    if (bad) throw new Error(bad);
    const { error } = await supabase.rpc("event_edit_set", {
      p_event: id,
      p_date: next.date,
      p_start: next.start,
      p_end: next.end,
      p_location: next.location,
      p_cancelled: next.cancelled,
    });
    if (error) throw new Error(/not found/.test(error.message) ? NOT_MINE : error.message);
    revalidatePath("/", "layout");
  });
}

/** Put a meeting back to what the university's calendar says. */
export async function restoreMeeting(id: string) {
  return action("restoreMeeting", async ({ supabase }) => {
    if (!UUID.test(id)) throw new Error(NOT_MINE);
    const { error } = await supabase.rpc("event_edit_clear", { p_event: id });
    if (error) throw new Error(/not found/.test(error.message) ? NOT_MINE : error.message);
    revalidatePath("/", "layout");
  });
}
