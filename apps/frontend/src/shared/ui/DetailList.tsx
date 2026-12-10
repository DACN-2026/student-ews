import { Descriptions } from "antd";
import type { ReactNode } from "react";

export type DetailRow = [label: string, value: ReactNode];

// A record's details as label and value pairs; empty values are left out.
export function DetailList({ rows }: { rows: DetailRow[] }) {
  return (
    <Descriptions
      column={1}
      items={rows
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(([label, value]) => ({ key: label, label, children: <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{value}</span> }))}
    />
  );
}
