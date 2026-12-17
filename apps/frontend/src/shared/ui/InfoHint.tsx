import { InfoCircleOutlined } from "@ant-design/icons";
import { Button, Tooltip } from "antd";
import type { ReactNode } from "react";

export const PointList = ({ points }: { points: string[] }) => <ul className="info-hint-list">{points.map((point) => <li key={point}>{point}</li>)}</ul>;

// An explanation kept off the page until it is asked for: hover or focus shows it. With children
// it is a tag that marks something and explains it; without, an icon beside the thing it explains.
// A tap focuses the icon, so no click trigger: it would close what hovering has just opened.
// Several points are given as a list, so they read one under another instead of as one block.
export default function InfoHint({ text, label = "Giải thích", children }: { text: string | string[]; label?: string; children?: ReactNode }) {
  const icon = <InfoCircleOutlined aria-hidden="true" />;
  return (
    <Tooltip title={Array.isArray(text) ? <PointList points={text} /> : text}
      trigger={["hover", "focus"]} classNames={{ root: "info-hint" }}>
      {children
        ? <Button size="small" color="gold" variant="filled" icon={icon}>{children}</Button>
        // A click must not also sort or open what the icon sits on.
        : <Button type="text" size="small" shape="circle" aria-label={label} icon={icon} onClick={(event) => event.stopPropagation()} />}
    </Tooltip>
  );
}
