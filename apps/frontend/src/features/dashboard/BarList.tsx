export type BarRow = { key: string; label: string; value: number; color?: string; onClick?: () => void };

// Horizontal bars as plain HTML: each row names its count and its share of `total`, so the bar is
// never the only carrier of the number. Rows with a list are buttons.
export default function BarList({ title, rows, total, empty = "Chưa có dữ liệu" }: { title: string; rows: BarRow[]; total: number; empty?: string }) {
  const max = Math.max(0, ...rows.map((row) => row.value));
  if (total === 0) return <div className="dashboard-empty dashboard-empty-short">{empty}</div>;
  return <ul className="dashboard-bars" aria-label={title}>
    {rows.map((row) => {
      const content = <>
        <span className="dashboard-bar-label">{row.label}</span>
        <span className="dashboard-bar-value">{row.value} SV · {(Math.round((row.value / total) * 1000) / 10).toLocaleString("vi-VN")}%</span>
        <span className="dashboard-bar-track" aria-hidden="true">
          <span className="dashboard-bar-fill" style={{ width: max > 0 ? `${(row.value / max) * 100}%` : 0, background: row.color ?? "#2a78d6" }} />
        </span>
      </>;
      return <li key={row.key}>
        {row.onClick && row.value > 0
          ? <button type="button" className="dashboard-bar" onClick={row.onClick} aria-label={`${row.label}: ${row.value} SV, mở danh sách`}>{content}</button>
          : <div className="dashboard-bar">{content}</div>}
      </li>;
    })}
  </ul>;
}
