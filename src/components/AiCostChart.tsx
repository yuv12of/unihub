"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { KIND_COLOR, KIND_LABEL, type AiKind } from "@/lib/ai/models";
import { money, type DayBar } from "@/lib/ai/usage";

const KINDS = Object.keys(KIND_LABEL) as AiKind[];
const config = Object.fromEntries(KINDS.map((k) => [k, { label: KIND_LABEL[k], color: KIND_COLOR[k] }])) satisfies ChartConfig;
const TICK = { fill: "var(--ink-soft)" };
const short = (d: string) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}`;

/** Cost per day, stacked by task (shadcn chart). The limit is drawn once the bars get near it; until then it's written. */
export default function AiCostChart({ bars, limit }: { bars: DayBar[]; limit: number }) {
  const kinds = KINDS.filter((k) => bars.some((b) => b.byKind[k]));
  const top = Math.max(...bars.map((b) => b.total));
  if (!(top > 0)) return <p className="mt-4 rounded-lg bg-bg p-4 text-center text-sm text-ink-soft">אין עלויות בתקופה הזו.</p>;
  const near = limit > 0 && top >= limit / 2;

  return (
    <div className="mt-4">
      <p className="text-sm text-ink-soft">
        {near ? "הקו המקווקו: המגבלה היומית, " : "המגבלה היומית: "}
        <bdi dir="ltr">{money(limit)}</bdi>
      </p>
      {/* time runs left to right, like the site's other charts */}
      <ChartContainer config={config} dir="ltr" className="mt-2 aspect-auto h-52 w-full">
        <BarChart data={bars.map((b) => ({ day: b.day, ...b.byKind }))} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickFormatter={short} tickLine={false} axisLine={false} tick={TICK} tickMargin={8} minTickGap={18} />
          <YAxis tickFormatter={money} tickLine={false} axisLine={false} tick={TICK} width={48} tickCount={4} />
          <ChartTooltip
            isAnimationActive={false}
            cursor={{ fill: "var(--ink)", fillOpacity: 0.08, stroke: "none" }}
            content={
              <ChartTooltipContent
                className="[direction:rtl]"
                labelFormatter={(_, p) => short(String(p[0]?.payload?.day ?? ""))}
                formatter={(v, name) => (
                  <span className="flex w-full items-center justify-between gap-4">
                    <span className="text-ink-soft">{KIND_LABEL[name as AiKind] ?? name}</span>
                    <bdi dir="ltr" className="font-medium tabular-nums">
                      {money(Number(v))}
                    </bdi>
                  </span>
                )}
              />
            }
          />
          {kinds.length > 1 && <ChartLegend content={<ChartLegendContent className="[direction:rtl]" />} />}
          {kinds.map((k) => (
            <Bar key={k} dataKey={k} stackId="cost" fill={`var(--color-${k})`} stroke="var(--surface)" strokeWidth={kinds.length > 1 ? 1 : 0} radius={kinds.length > 1 ? 0 : [3, 3, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          ))}
          {near && <ReferenceLine y={limit} stroke="var(--bad)" strokeWidth={1.5} strokeDasharray="5 4" ifOverflow="extendDomain" />}
        </BarChart>
      </ChartContainer>
    </div>
  );
}
