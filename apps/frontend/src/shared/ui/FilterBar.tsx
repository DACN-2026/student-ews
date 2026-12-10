import { Button, Typography } from "antd";
import type { ReactNode } from "react";

type FilterBarProps = {
  children: ReactNode;
  /** Passed only while something narrows the list. */
  onClear?: (() => void) | false;
  /** Rows matching the filters, once the list has answered. */
  total?: number;
};

export function FilterBar({ children, onClear, total }: FilterBarProps) {
  return (
    <div className="filter-bar">
      <div className="catalog-filters">
        {children}
        {onClear && <Button type="link" onClick={onClear}>Xóa lọc</Button>}
      </div>
      {total !== undefined && <Typography.Text type="secondary" aria-live="polite">{total} kết quả</Typography.Text>}
    </div>
  );
}
