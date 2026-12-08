import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

const PROGRESS_TONES: Record<string, string> = { "Chậm tiến độ": "text-amber-800", "Đúng tiến độ": "text-emerald-800" };
const value = "block text-lg font-bold leading-7 tabular-nums";
const note = "block text-xs leading-5 text-slate-600";

const keepTermsWhole = (text: string) => text.split(/(HK\d{2} \d{4}-\d{4})/).filter(Boolean)
  .map((part, index) => part.startsWith("HK") ? <span key={index} className="whitespace-nowrap">{part}</span> : part);

function Figure({ name, children }: { name: string; children: ReactNode }) {
  return <div className="min-w-0">
    <dt className="text-xs leading-5 text-slate-600">{name}</dt>
    <dd>{children}</dd>
  </div>;
}

/** The figures of the header, each written the same way: its name, its value, then what it refers to. */
export default function ProfileFigures({ gpa4, gpa10, credits, conduct, progress, onConduct }: {
  gpa4: string; gpa10: string; credits: string;
  /** These two describe how the student is doing now, so they are left out for a student on leave. */
  conduct: { score: string; grade: string; note: string; tone: string } | null;
  progress: { status: string; note: string } | null;
  onConduct: () => void;
}) {
  const columns = conduct && progress
    ? { stacked: "lg:grid-cols-4", beside: "xl:grid-cols-[repeat(3,max-content)_minmax(0,max-content)] xl:justify-between" }
    : { stacked: "", beside: "xl:grid-cols-2" };
  return (
    <dl className={`grid grid-cols-2 gap-x-6 gap-y-4 border-t border-slate-100 pt-3 ${columns.stacked} xl:flex-1 ${columns.beside} xl:border-l xl:border-t-0 xl:py-1 xl:pl-8`}>
      <Figure name="GPA tích lũy (hệ 4)">
        <span className={`${value} text-slate-900`}>{gpa4}</span>
        <span className={note}>Hệ 10: {gpa10}</span>
      </Figure>
      <Figure name="Tín chỉ đạt">
        <span className={`${value} text-slate-900`}>{credits}</span>
      </Figure>
      {conduct && <Figure name="Điểm rèn luyện">
        <button type="button" onClick={onConduct} className="group block cursor-pointer rounded text-left max-md:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]">
          <span className={`${value} ${conduct.tone}`}>{conduct.score}{conduct.grade && <span className="ml-2 text-sm font-semibold">{conduct.grade}</span>}</span>
          <span className={`${note} flex items-center gap-0.5 group-hover:text-slate-900 group-hover:underline`}>{conduct.note}<ChevronRight size={14} aria-hidden="true" /></span>
          <span className="sr-only">. Xem điểm rèn luyện</span>
        </button>
      </Figure>}
      {progress && <Figure name="Tiến độ đào tạo">
        <span className={`${value} ${PROGRESS_TONES[progress.status] ?? "text-slate-900"}`}>{progress.status}</span>
        {progress.note && <span className={note}>{keepTermsWhole(progress.note)}</span>}
      </Figure>}
    </dl>
  );
}
