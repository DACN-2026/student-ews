import { HistoryOutlined } from "@ant-design/icons";
import { Button, Tooltip } from "antd";

// Shown while a page opened without a term reads an earlier one, because the current term has nothing
// yet: the change of term is never silent, and one click goes to the current term.
export default function FallbackTermTag({ onCurrent }: { onCurrent: () => void }) {
  return (
    <Tooltip title="Kỳ hiện tại chưa có dữ liệu. Bấm để xem kỳ hiện tại.">
      <Button color="primary" variant="filled" icon={<HistoryOutlined />} onClick={onCurrent}>Kỳ gần nhất có dữ liệu</Button>
    </Tooltip>
  );
}
