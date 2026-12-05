import React from "react";

/** "2023-2024" as "23-24": short enough for every term to keep its label on a desktop. */
export const shortYear = (term: string) => term.split(" • ")[1]?.replace(/\d\d(\d\d)/g, "$1") ?? "";

/** The term above its School year, so neighbouring terms fit side by side. */
export function TermTick({ x, y, payload }: { x?: number | string; y?: number | string; payload?: { value: string } }) {
  return (
    <text x={x} y={y} textAnchor="middle" fontSize={11} fill="#475569">
      <tspan x={x} dy="0.9em" fontWeight={600}>{payload?.value.split(" • ")[0]}</tspan>
      <tspan x={x} dy="1.25em">{shortYear(payload?.value ?? "")}</tspan>
    </text>
  );
}
