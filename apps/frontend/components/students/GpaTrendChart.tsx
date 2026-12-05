import React from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { decimal } from "@/lib/format-number";
import type { gpaTrend } from "@/lib/gpa-trend";

/** "2023-2024" as "23-24": short enough for every term to keep its label on a desktop. */
export const shortYear = (term: string) => term.split(" • ")[1]?.replace(/\d\d(\d\d)/g, "$1") ?? "";

/** The term above its School year, so neighbouring terms fit side by side. */
export function TermTick({ x, y, payload }: { x?: number | string; y?: number | string; payload?: { value: string } }) {
  return (
    <text x={x} y={y} textAnchor="middle" fontSize={11} fill="#64748B">
      <tspan x={x} dy="0.9em" fontWeight={600}>{payload?.value.split(" • ")[0]}</tspan>
      <tspan x={x} dy="1.25em">{shortYear(payload?.value ?? "")}</tspan>
    </text>
  );
}

export default function GpaTrendChart({ points }: { points: ReturnType<typeof gpaTrend> }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={points} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
        {/* The formatter only sizes the labels, so that crowded ones are skipped rather than overlapped. */}
        <XAxis dataKey="term" tick={TermTick} tickFormatter={shortYear} height={40} minTickGap={2} padding={{ left: 18, right: 18 }} tickLine={false} />
        <YAxis domain={[0, 4]} ticks={[0, 1, 2, 3, 4]} tick={{ fontSize: 12, fill: "#64748B" }} tickLine={false} axisLine={false} />
        <Tooltip formatter={value => decimal(Number(value), 2)} contentStyle={{ backgroundColor: "#FFFFFF", borderRadius: "10px", border: "1px solid #E2E8F0", fontSize: "12px" }} />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 4 }} />
        <Line dataKey="gpa4" name="GPA học kỳ" stroke="#4D7C0F" strokeWidth={2.5} dot={{ r: 4 }} />
        <Line dataKey="cumulativeGpa4" name="GPA tích lũy" stroke="#2563EB" strokeWidth={2.5} dot={{ r: 4 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
