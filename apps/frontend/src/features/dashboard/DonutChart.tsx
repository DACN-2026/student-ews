import { Fragment } from "react";
import { Button } from "antd";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { StatisticsBucket } from "../reports/api";

export type DonutSlice = { bucket: StatisticsBucket; color: string; note?: string };

const share = (part: number, whole: number) => whole > 0 ? `${(Math.round((part / whole) * 1000) / 10).toLocaleString("vi-VN")}%` : "—";

// Part-to-whole of a few ordered bands. The legend is the text view: every band with its count and
// share, as a button that opens its students when there is a list; bands left out of the ring (no value) are named below and open theirs too.
export default function DonutChart({ title, slices, rest = [], onSelect }: {
  title: string; slices: DonutSlice[]; rest?: StatisticsBucket[]; onSelect?: (bucket: StatisticsBucket) => void;
}) {
  const measured = slices.reduce((sum, slice) => sum + slice.bucket.students, 0);
  const plotted = slices.filter((slice) => slice.bucket.students > 0);
  const left = rest.filter((bucket) => bucket.students > 0);
  return <figure className="dashboard-donut" aria-label={title}>
    {measured === 0 ? <div className="dashboard-empty dashboard-empty-short">Chưa có dữ liệu</div> : <div className="dashboard-donut-plot" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip allowEscapeViewBox={{ x: true, y: true }} wrapperStyle={{ zIndex: 10, pointerEvents: "none" }} offset={16} content={({ active, payload }) => {
            const slice = payload?.[0]?.payload as DonutSlice | undefined;
            if (!active || !slice) return null;
            return <div className="dashboard-tooltip dashboard-donut-tooltip">
              <div className="dashboard-donut-tooltip-name"><span className="dashboard-legend-swatch" style={{ background: slice.color }} /><strong>{slice.bucket.label}</strong></div>
              {slice.note && <div className="dashboard-tooltip-muted">{slice.note}</div>}
              <div className="dashboard-donut-tooltip-value"><strong>{slice.bucket.students} SV</strong><span>{share(slice.bucket.students, measured)}</span></div>
            </div>;
          }} />
          <Pie data={plotted} dataKey="bucket.students" nameKey="bucket.label" innerRadius="62%" outerRadius="92%" startAngle={90} endAngle={-270}
            stroke="#fff" strokeWidth={2} isAnimationActive={false} cursor={onSelect ? "pointer" : undefined} onClick={(entry) => onSelect?.((entry.payload as DonutSlice).bucket)}>
            {plotted.map((slice) => <Cell key={slice.bucket.key} fill={slice.color} />)}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="dashboard-donut-center"><strong>{measured.toLocaleString("vi-VN")}</strong><span>SV</span></div>
    </div>}
    <ul className="dashboard-legend">
      {slices.map((slice) => {
        const content = <>
          <span className="dashboard-legend-swatch" style={{ background: slice.color }} />
          <span className="dashboard-legend-label">{slice.bucket.label}{slice.note && <small>{slice.note}</small>}</span>
          <span className="dashboard-legend-value">{slice.bucket.students}</span>
          <span className="dashboard-legend-share">{share(slice.bucket.students, measured)}</span>
        </>;
        return <li key={slice.bucket.key}>
          {onSelect ? <button type="button" className="dashboard-legend-item" disabled={slice.bucket.students === 0} onClick={() => onSelect(slice.bucket)}
            aria-label={`${slice.bucket.label}: ${slice.bucket.students} SV, mở danh sách`}>{content}</button>
            : <div className="dashboard-legend-item">{content}</div>}
        </li>;
      })}
    </ul>
    {left.length > 0 && <figcaption className="dashboard-tooltip-muted">
      {left.map((bucket, i) => <Fragment key={bucket.key}>
        {i > 0 && " · "}
        {onSelect ? <Button type="link" size="small" style={{ padding: 0, height: "auto", fontSize: "inherit" }} onClick={() => onSelect(bucket)}
          aria-label={`${bucket.label}: ${bucket.students} SV, mở danh sách`}>{bucket.label}: {bucket.students} SV</Button>
          : `${bucket.label}: ${bucket.students} SV`}
      </Fragment>)} (không tính vào tỷ lệ)
    </figcaption>}
  </figure>;
}
