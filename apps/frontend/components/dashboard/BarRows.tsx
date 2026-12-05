import Link from "next/link";
import { chartLegend, segmentText, type ChartRow } from "@/lib/dashboard-charts";

/**
 * Horizontal bars written as a list, so every figure is read without hovering and a row can be
 * opened by keyboard. `scale` "row" compares shares; "max" compares sizes.
 */
export default function BarRows({ rows, scale, hrefFor, legend = false }: {
  rows: ChartRow[]; scale: "row" | "max"; hrefFor?: (row: ChartRow) => string | undefined; legend?: boolean;
}) {
  const largest = Math.max(1, ...rows.map(row => row.total));
  return (
    <>
      <ul className="space-y-0.5">
        {rows.map(row => {
          const href = hrefFor?.(row);
          const content = (
            <>
              <span className="truncate text-xs font-semibold text-slate-700" title={row.label}>{row.label}</span>
              <span className="col-span-2 row-start-2 flex h-3.5 overflow-hidden rounded bg-slate-100 sm:col-span-1 sm:row-start-auto" aria-hidden="true">
                {row.segments.map(segment => (
                  <span key={segment.name} title={segmentText(row, segment)}
                    style={{ width: `${segment.value * 100 / (scale === "row" ? row.total || 1 : largest)}%`, backgroundColor: segment.color }} />
                ))}
              </span>
              <span className="justify-self-end text-right text-xs tabular-nums text-slate-600">{row.summary}</span>
              {legend && <span className="sr-only">{row.segments.map(segment => segmentText(row, segment)).join("; ")}</span>}
            </>
          );
          const layout = "grid min-h-8 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-1.5 sm:grid-cols-[6.5rem_minmax(0,1fr)_12rem]";
          return (
            <li key={row.key}>
              {href
                ? <Link href={href} className={`${layout} hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]`}>{content}</Link>
                : <div className={layout}>{content}</div>}
            </li>
          );
        })}
      </ul>
      {legend && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 px-2 text-xs text-slate-700">
          {chartLegend(rows).map(item => (
            <li key={item.name} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ backgroundColor: item.color }} aria-hidden="true" />{item.name}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
