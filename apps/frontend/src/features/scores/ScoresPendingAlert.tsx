import { Alert, Button } from "antd";
import type { TermRef } from "./api";

// ScoresPendingAlert tells that a term's scores are not finalized, so score figures are left out,
// and links to the latest finalized term rather than switching to it (SPEC 08 §6).
export default function ScoresPendingAlert({ term, latest, onOpen }: { term: string; latest: TermRef | null; onOpen: (latest: TermRef) => void }) {
  return <Alert type="info" showIcon title={`Kỳ ${term} chưa chốt điểm: điểm, TB, xếp loại và học phần chưa đạt của kỳ chưa được tính; số liệu đăng ký học phần vẫn đầy đủ.`}
    action={latest && <Button size="small" onClick={() => onOpen(latest)}>Xem kỳ {latest.term_code} {latest.year_study} (đã chốt)</Button>} />;
}
