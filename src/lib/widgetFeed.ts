import { anonClient, buildFromFeed, israelNow, restForFeed, type PrivateFeed } from "@/lib/privateFeed";
import { widgetPayload, type WidgetExtras, type WidgetPayload } from "@/lib/widget";

type WidgetFeed = Omit<PrivateFeed, "mails" | "subscriptions"> & { readings: WidgetExtras["readings"] };

/** Loads the user's widget feed through the widget key and returns the ready-to-draw payload (null for an unknown key; throws when the backend fails). */
export async function loadWidget(token: string, origin: string): Promise<WidgetPayload | null> {
  const { data, error } = await anonClient().rpc("widget_feed", { p_token: token });
  if (error) throw new Error(`widget_feed failed: ${error.message}`);
  if (!data) return null;
  const feed = data as WidgetFeed;
  const rest = await restForFeed(feed);
  const built = buildFromFeed(feed, rest);
  const d = new Date();
  return widgetPayload(built, { ...israelNow(d), ms: d.getTime() }, {
    origin,
    restDays: rest.offDays,
    roughDays: feed.off_days ?? [],
    cardsDue: feed.cards_due,
    readings: feed.readings ?? [],
  });
}
