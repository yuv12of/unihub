"use client";

import { useCallback, useEffect, useState } from "react";
import { getAiUsage, liftToday, retryAi, saveAiSettings } from "@/app/act";
import type { AiUsage as Data } from "@/app/aiActions";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { KIND_LABEL, type AiKind } from "@/lib/ai/models";
import type { Closed } from "@/lib/ai/policy";
import { dailyBars, forecast, money, monthRange, taskRows, type DayBar } from "@/lib/ai/usage";
import { addDays } from "@/lib/semester";

const message = (e: unknown) => (e instanceof Error ? e.message : "משהו השתבש, נסו שוב");
const short = (d: string) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}`;
const FIRST_MONTH = "2026-12";
/** Colour follows the task, so it stays the same whatever else is on the chart. */
const COLOR: Record<AiKind, string> = { hints: "var(--c-blue)" };

const Money = ({ v }: { v: number }) => (
  <bdi dir="ltr" className="tabular-nums">
    {money(v)}
  </bdi>
);

/** The AI tab in Settings (owner only): the instant switch, cost over time, and the limits. */
export function AiUsage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);

  const load = useCallback(async (m: string | null) => {
    try {
      const now = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jerusalem" }).format(new Date()).slice(0, 7);
      const d = await getAiUsage(m ?? now);
      setData(d);
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => {
    let live = true;
    // after the paint, so the tab opens at once
    const t = setTimeout(() => live && void load(month), 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [load, month]);

  const run = async (f: () => Promise<unknown>) => {
    try {
      await f();
      await load(month);
    } catch (e) {
      setError(message(e));
    }
  };

  return (
    <>
      {error && (
        <p className="mb-4 text-sm text-bad" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p className="text-sm text-ink-soft">טוען…</p>}
      {data && (
        <AiPanel
          // the limits' fields start from what is saved
          key={`${data.state.dailyLimit}|${data.state.monthlyLimit}`}
          data={data}
          onMonth={setMonth}
          onSave={(s) => run(() => saveAiSettings(s))}
          onLift={() => run(liftToday)}
          onRetry={() => run(retryAi)}
        />
      )}
    </>
  );
}

const CLOSED: Record<Exclude<Closed, "off">, string> = {
  credits: "הקרדיטים של Claude נגמרו.",
  key: "המפתח של Claude לא עובד. צריך להחליף אותו ב־Vercel.",
  daily: "הגעת למגבלה היומית.",
  monthly: "הגעת למגבלה החודשית.",
};

export function AiPanel({
  data,
  onMonth,
  onSave,
  onLift,
  onRetry,
}: {
  data: Data;
  onMonth: (m: string) => void;
  onSave: (s: { instantOn: boolean; dailyLimit: number; monthlyLimit: number }) => Promise<void>;
  onLift: () => Promise<void>;
  onRetry: () => Promise<void>;
}) {
  const { state, gate, today, month, rows } = data;
  const [daily, setDaily] = useState(String(state.dailyLimit));
  const [monthly, setMonthly] = useState(String(state.monthlyLimit));
  const [span, setSpan] = useState<"week" | "month">("month");
  const [busy, setBusy] = useState(false);
  const act = async (f: () => Promise<void>) => {
    setBusy(true);
    await f();
    setBusy(false);
  };

  const current = month === today.slice(0, 7);
  const range = monthRange(month, today)!;
  const week = current && span === "week";
  const from = week ? addDays(today, -6) : range.from;
  const to = week ? today : range.to;
  const monthRows = rows.filter((r) => r.day >= range.from && r.day <= range.to);
  const total = monthRows.reduce((s, r) => s + r.cost, 0);
  const ahead = current ? forecast(total, Number(today.slice(8)), range.days) : null;
  const tasks = taskRows(monthRows);

  const months: string[] = [];
  for (let m = today.slice(0, 7); m >= FIRST_MONTH; m = addDays(`${m}-01`, -1).slice(0, 7)) months.push(m);
  const monthName = (m: string) => new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T12:00:00Z`));

  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <section className="panel p-5 sm:p-6" aria-labelledby="ai-cost">
        <h2 id="ai-cost" className="section-title">
          שימוש ועלות
        </h2>
        <dl className="mt-4 grid grid-cols-3 gap-3">
          {[
            [current ? "החודש" : monthName(month), <Money key="t" v={total} />],
            ["תקציב לחודש", <Money key="b" v={state.monthlyLimit} />],
            ["צפי לסוף החודש", ahead == null ? "–" : <Money key="f" v={ahead} />],
          ].map(([k, v]) => (
            <div key={String(k)}>
              <dt className="text-xs text-ink-soft">{k}</dt>
              <dd className="mt-0.5 text-xl font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          {current ? (
            <ChoiceChips
              variant="seg"
              aria-label="טווח התרשים"
              value={span}
              onChange={setSpan}
              options={[
                { value: "week", label: "שבוע" },
                { value: "month", label: "חודש" },
              ]}
            />
          ) : (
            <span />
          )}
          <NativeSelect aria-label="חודש" value={month} onChange={(e) => onMonth(e.target.value)}>
            {months.map((m) => (
              <NativeSelectOption key={m} value={m}>
                {monthName(m)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <CostChart bars={dailyBars(rows, from, to)} limit={state.dailyLimit} today={today} />

        {tasks.length > 0 && (
          <table className="mt-5 w-full text-sm">
            <thead>
              <tr className="text-xs text-ink-soft">
                <th className="py-1.5 text-start font-normal">משימה</th>
                <th className="py-1.5 text-start font-normal">מיידי</th>
                <th className="py-1.5 text-start font-normal">מתוזמן</th>
                <th className="py-1.5 text-start font-normal">ממוצע לבקשה</th>
                <th className="py-1.5 text-start font-normal">סך הכול</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.kind} className="border-t border-rule">
                  <th scope="row" className="py-2 text-start font-medium">
                    <span className="me-1.5 inline-block size-2.5 rounded-sm" style={{ background: COLOR[t.kind] }} aria-hidden="true" />
                    {KIND_LABEL[t.kind]}
                  </th>
                  <td className="tabular-nums">{t.instant}</td>
                  <td className="tabular-nums">{t.scheduled}</td>
                  <td>{t.average == null ? "–" : <Money v={t.average} />}</td>
                  <td>
                    <Money v={t.cost} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-4 text-xs text-ink-soft">
          החישוב של Unihub לפי מחירון, לא היתרה אצל Anthropic. בקשות מתוזמנות לא עולות קרדיטים.{" "}
          <a href="https://platform.claude.com/settings/billing" target="_blank" rel="noreferrer" className="underline underline-offset-2">
            היתרה ב־Claude Console
          </a>
        </p>
      </section>

      <section className="panel p-5 sm:p-6" aria-labelledby="ai-set">
        <h2 id="ai-set" className="section-title">
          תשובות מיידיות
        </h2>
        <label className="mt-4 flex items-center gap-4">
          <span className="min-w-0 flex-1">
            <span className="block font-medium">לענות מיד כשאפשר</span>
            <span className="block text-sm text-ink-soft">כבוי: כל הבקשות מחכות להרצות המתוזמנות, בלי עלות.</span>
          </span>
          <Switch
            checked={state.instantOn}
            disabled={busy}
            onCheckedChange={(instantOn) => void act(() => onSave({ instantOn, dailyLimit: state.dailyLimit, monthlyLimit: state.monthlyLimit }))}
          />
        </label>

        {!gate.instant && gate.why !== "off" && (
          <div className="mt-4 rounded-lg bg-bg p-3 text-sm" role="status">
            <p>
              {CLOSED[gate.why]} בינתיים הבקשות מחכות להרצה המתוזמנת הבאה.
              {(gate.why === "credits" || gate.why === "key") && state.retryAt && (
                <> ניסיון נוסף ב־{new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(state.retryAt))}.</>
              )}
            </p>
            {gate.why === "daily" && (
              <button type="button" className="btn mt-2 text-sm" disabled={busy} onClick={() => void act(onLift)}>
                להמשיך בכל זאת היום
              </button>
            )}
            {(gate.why === "credits" || gate.why === "key") && (
              <button type="button" className="btn mt-2 text-sm" disabled={busy} onClick={() => void act(onRetry)}>
                לנסות עכשיו
              </button>
            )}
          </div>
        )}

        <form
          className="mt-5 border-t border-rule pt-5"
          onSubmit={(e) => {
            e.preventDefault();
            void act(() => onSave({ instantOn: state.instantOn, dailyLimit: daily === "" ? NaN : Number(daily), monthlyLimit: monthly === "" ? NaN : Number(monthly) }));
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              מגבלה ליום, בדולרים
              <Input dir="ltr" type="number" inputMode="decimal" min={0} max={20} step={0.5} className="mt-1" value={daily} onChange={(e) => setDaily(e.target.value)} />
            </label>
            <label className="text-sm">
              מגבלה לחודש, בדולרים
              <Input dir="ltr" type="number" inputMode="decimal" min={0} max={200} step={1} className="mt-1" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
            </label>
          </div>
          <p className="mt-2 text-xs text-ink-soft">כשמגיעים למגבלה, הבקשות מחכות להרצה המתוזמנת הבאה. שום בקשה לא הולכת לאיבוד.</p>
          <button type="submit" className="btn-primary mt-4" disabled={busy || (Number(daily) === state.dailyLimit && Number(monthly) === state.monthlyLimit && daily !== "" && monthly !== "")}>
            שמירת המגבלות
          </button>
        </form>
      </section>
    </div>
  );
}

/** Cost per day, stacked by task. The limit is drawn when the bars get near it; until then it's written. */
export function CostChart({ bars, limit, today }: { bars: DayBar[]; limit: number; today: string }) {
  const [at, setAt] = useState<string | null>(null);
  const kinds = (Object.keys(COLOR) as AiKind[]).filter((k) => bars.some((b) => b.byKind[k]));
  const top = Math.max(...bars.map((b) => b.total));
  if (!(top > 0)) return <p className="mt-4 rounded-lg bg-bg p-4 text-center text-sm text-ink-soft">אין עלויות בתקופה הזו.</p>;

  const near = limit > 0 && top >= limit / 2;
  const max = (near ? Math.max(top, limit) : top) * 1.08;
  const W = 360;
  const H = 170;
  const L = 40;
  const T = 8;
  const B = 20;
  const slot = (W - L) / bars.length;
  const width = Math.min(24, slot - 2);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const every = bars.length > 10 ? 5 : 1;
  const picked = bars.find((b) => b.day === at) ?? null;

  return (
    <div className="mt-4">
      <p className="min-h-5 text-sm" aria-live="polite">
        {picked ? (
          <>
            <bdi>{short(picked.day)}</bdi>: <Money v={picked.total} />
            {kinds.length > 1 &&
              kinds.filter((k) => picked.byKind[k]).map((k) => (
                <span key={k} className="text-ink-soft">
                  {" "}
                  · {KIND_LABEL[k]} <Money v={picked.byKind[k]!} />
                </span>
              ))}
          </>
        ) : (
          <span className="text-ink-soft">
            {near ? "הקו המקווקו: המגבלה היומית, " : "המגבלה היומית: "}
            <Money v={limit} />
          </span>
        )}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1 w-full text-ink-soft"
        style={{ direction: "ltr" }}
        role="group"
        aria-label="עלות AI לפי יום"
        onPointerLeave={() => setAt(null)}
      >
        {[top, top / 2].map((v) => (
          <g key={v}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity={0.18} />
            <text x={L - 5} y={y(v) + 3.5} textAnchor="end" fontSize={11} fill="currentColor">
              {money(v)}
            </text>
          </g>
        ))}
        {bars.map((b, i) => {
          const x = L + i * slot;
          let below = 0;
          return (
            <g
              key={b.day}
              role="img"
              aria-label={`${short(b.day)}: ${money(b.total)}`}
              tabIndex={b.total > 0 ? 0 : undefined}
              onPointerEnter={() => setAt(b.day)}
              onPointerDown={() => setAt(b.day)}
              onFocus={() => setAt(b.day)}
              onBlur={() => setAt(null)}
              className="outline-none"
            >
              {/* the whole column answers, not just the bar */}
              <rect x={x} y={T} width={slot} height={H - T - B} fill="currentColor" fillOpacity={at === b.day ? 0.08 : 0} />
              {kinds.map((k) => {
                const v = b.byKind[k];
                if (!v) return null;
                const y1 = y(below);
                below += v;
                const h = Math.max(y1 - y(below) - (below < b.total ? 2 : 0), 1.5);
                return <rect key={k} x={x + (slot - width) / 2} y={y1 - h} width={width} height={h} rx={Math.min(3, h / 2)} fill={COLOR[k]} />;
              })}
              {(i % every === 0 || b.day === today) && !(b.day !== today && Math.abs(bars.findIndex((z) => z.day === today) - i) < every / 2) && (
                <text x={i === bars.length - 1 ? W : x + slot / 2} y={H - 5} textAnchor={i === bars.length - 1 ? "end" : "middle"} fontSize={11} fill="currentColor" fontWeight={b.day === today ? 700 : 400}>
                  {short(b.day)}
                </text>
              )}
            </g>
          );
        })}
        <line x1={L} x2={W} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity={0.4} />
        {near && <line x1={L} x2={W} y1={y(limit)} y2={y(limit)} stroke="var(--bad)" strokeWidth={1.5} strokeDasharray="5 4" pointerEvents="none" />}
      </svg>
      {kinds.length > 1 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
          {kinds.map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: COLOR[k] }} aria-hidden="true" />
              {KIND_LABEL[k]}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
