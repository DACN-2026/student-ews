import type { ReactNode } from "react";

// The tables behind a warning reason, drawn like the transcript's. They follow the width they are given
// (the profile tab or the narrower side panel): when it is small, the side columns move under the name.
export const CELL = "px-3 py-2 align-top leading-5";
export const WIDE_ONLY = "@max-2xl:hidden";
export const NARROW_ONLY = "block font-normal text-slate-500 @2xl:hidden";
export const CODE_CELL = `${CELL} whitespace-nowrap font-mono text-slate-500 ${WIDE_ONLY}`;
export const NAME_CELL = `${CELL} font-medium text-slate-800`;
export const NUMBER_CELL = `${CELL} whitespace-nowrap text-center font-mono text-slate-700`;
export const RESULT_CELL = `${CELL} font-medium`;

export type ProofColumn = { label: string; className?: string };
export const CODE_COLUMN: ProofColumn = { label: "Mã HP", className: `w-32 ${WIDE_ONLY}` };
export const NAME_COLUMN: ProofColumn = { label: "Tên học phần" };
export const CREDIT_COLUMN: ProofColumn = { label: "TC", className: "w-14 text-center" };
export const RESULT_COLUMN: ProofColumn = { label: "Kết quả", className: "w-44 @max-2xl:w-28" };
// Marks as the transcript names them. The narrowest tables move the scale-4 score under the course name.
export const MARK_COLUMNS: ProofColumn[] = [{ label: "Điểm 10", className: "w-20 text-center @max-sm:w-14" },
  { label: "Điểm 4", className: "w-20 text-center @max-sm:hidden" }, { label: "Chữ", className: "w-28 text-center @max-2xl:w-20 @max-sm:w-16" }];
export const SCORE4_CELL = `${NUMBER_CELL} @max-sm:hidden`;

export default function ProofTable({ columns, children }: { columns: ProofColumn[]; children: ReactNode }) {
  return (
    <div className="@container">
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
              {columns.map((column) => <th key={column.label} scope="col" className={`px-3 py-2 font-bold uppercase tracking-wider @max-2xl:tracking-normal ${column.className ?? ""}`}>{column.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 [&>tr:hover]:bg-slate-50">{children}</tbody>
        </table>
      </div>
    </div>
  );
}
