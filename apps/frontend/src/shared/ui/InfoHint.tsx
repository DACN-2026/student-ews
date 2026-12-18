import { InfoCircleOutlined } from "@ant-design/icons";
import { Button, Tooltip } from "antd";
import type { ReactNode } from "react";

// An explanation kept off the page until it is asked for: hover or focus shows it. With children
// it is a tag that marks something and explains it; without, an icon beside the thing it explains.
// A tap focuses the icon, so no click trigger: it would close what hovering has just opened.
export default function InfoHint({ text, label = "Giải thích", children }: { text: ReactNode; label?: string; children?: ReactNode }) {
  const icon = <InfoCircleOutlined aria-hidden="true" />;
  return (
    <Tooltip title={text} trigger={["hover", "focus"]}>
      {children
        ? <Button size="small" color="gold" variant="filled" icon={icon}>{children}</Button>
        // A click must not also sort or open what the icon sits on.
        : <Button type="text" size="small" shape="circle" aria-label={label} icon={icon} onClick={(event) => event.stopPropagation()} />}
    </Tooltip>
  );
}
