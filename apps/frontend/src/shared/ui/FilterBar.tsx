import { Button, Typography } from "antd";
import type { ReactNode } from "react";

type FilterBarProps = {
  children: ReactNode;
  /** Passed only while something narrows the list. */
  onClear?: (() => void) | false;
  /** Rows matching the filters, once the list has answered. */
  total?: number;
  /** How to read the list, kept behind an icon beside the count. */
  hint?: ReactNode;
};

export function FilterBar({ children, onClear, total, hint }: FilterBarProps) {
  return (
    <div className="catalog-filters filter-bar">
      {children}
      {onClear && <Button type="link" onClick={onClear}>Xóa lọc</Button>}
      {(total !== undefined || hint) && <Typography.Text type="secondary" className="filter-bar-total" aria-live="polite">
        {total !== undefined && `${total} kết quả`}
        {hint}
      </Typography.Text>}
    </div>
  );
}
