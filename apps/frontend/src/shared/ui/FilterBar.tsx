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
    <div className="catalog-filters filter-bar">
      {children}
      {onClear && <Button type="link" onClick={onClear}>Xóa lọc</Button>}
      {total !== undefined && <Typography.Text type="secondary" className="filter-bar-total" aria-live="polite">{total} kết quả</Typography.Text>}
    </div>
  );
}
