import { Button, Space } from "antd";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { StatisticsBucket } from "./api";

// One series: a single hue, no legend; the bucket buttons double as the table view and keyboard access.
// plotMissing=false keeps a large "no data" bucket out of the bars so the measured buckets stay readable.
const barColor = "#2a78d6";
const inkSecondary = "#475569";

export default function DistributionChart({ title, buckets, onSelect, plotMissing = true }: { title: string; buckets: StatisticsBucket[]; onSelect: (bucket: StatisticsBucket) => void; plotMissing?: boolean }) {
  const total = buckets.reduce((sum, bucket) => sum + bucket.students, 0);
  const plotted = plotMissing ? buckets : buckets.filter((bucket) => bucket.key !== "NONE");
  return <figure className="report-chart" aria-label={title}>
    {plotted.some((bucket) => bucket.students > 0) && <div className="report-chart-plot" style={{ height: plotted.length * 32 + 24 }} aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={plotted} layout="vertical" margin={{ top: 0, right: 40, bottom: 0, left: 0 }}>
          <CartesianGrid horizontal={false} stroke="#eef0f3" />
          <XAxis type="number" allowDecimals={false} tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" width={170} tick={{ fill: inkSecondary, fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: "rgba(42, 120, 214, 0.08)" }} formatter={(value) => [`${value} sinh viên`, ""]} separator="" />
          <Bar dataKey="students" fill={barColor} barSize={18} radius={[0, 4, 4, 0]} cursor="pointer" onClick={(entry) => onSelect(entry.payload as StatisticsBucket)}>
            <LabelList dataKey="students" position="right" fill="#172033" fontSize={12} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>}
    <Space wrap size={[4, 4]} className="report-chart-buckets">
      {buckets.map((bucket) => <Button key={bucket.metric} size="small" type="text" disabled={bucket.students === 0} onClick={() => onSelect(bucket)}>
        {`${bucket.label}: ${bucket.students}`}{total > 0 && bucket.students > 0 && ` (${Math.round((bucket.students / total) * 100)}%)`}
      </Button>)}
    </Space>
  </figure>;
}
