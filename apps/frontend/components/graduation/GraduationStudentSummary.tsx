"use client";

import Link from "next/link";
import PendingRegistrations from "@/components/students/PendingRegistrations";
import { academicExplanation } from "@/lib/academic-explanation";
import { graduationBlockers, type BlockerInput } from "@/lib/graduation-blockers";
import { creditsText, electiveGroupName, electiveShortfall, missingCourseRows, openConditions } from "@/lib/graduation-detail-view";
import { forecastHeadline } from "@/lib/graduation-headline";
import { rankText } from "@/lib/graduation-rank-view";
import type { AdditionalRequirement, Forecast, StudentInfo } from "./ForecastDetail";
import { decimal } from "@/lib/format-number";

const HEADLINE_TONES = { action: "border-amber-200 bg-amber-50 text-amber-900", ok: "border-emerald-200 bg-emerald-50 text-emerald-900", pending: "border-sky-200 bg-sky-50 text-sky-900" };
const STATE_TONES: Record<string, string> = { "Chưa đạt": "text-amber-700", "Đang chờ": "text-sky-700", "Đang học hoặc chờ điểm": "text-sky-700" };

type Props = { forecast: Forecast; student: StudentInfo & BlockerInput; requirements: AdditionalRequirement[]; progressHref: string | null };

function Figure({ label, value, note }: { label: string; value: string; note?: string | null }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-bold text-slate-900">{value}</dd>
      {note && <dd className="text-xs text-amber-700">{note}</dd>}
    </div>
  );
}

/** One student's graduation result in short: the conclusion, then only what is still open. */
export default function GraduationStudentSummary({ forecast, student, requirements, progressHref }: Props) {
  const headline = forecastHeadline({ actionCount: graduationBlockers(student).blocking.length, isOngoing: false,
    finalStatus: student.finalStatus, remainingCredits: forecast.summary.remainingCredits });
  const rank = student.expectedRank ? rankText(student.expectedRank) : null;
  const conditions = openConditions(requirements);
  const courses = missingCourseRows(forecast.missingRequiredCourses ?? []);
  const electives = electiveShortfall(forecast.requirements.electives, forecast.electiveGroups ?? []);

  return (
    <div className="space-y-4 text-sm text-slate-800">
      <p className={`rounded-xl border px-3.5 py-2.5 font-bold ${HEADLINE_TONES[headline.tone]}`}>{headline.text}</p>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Figure label="Tín chỉ tích lũy" value={creditsText(forecast.summary.completedCredits, forecast.summary.requiredCredits)} />
        <Figure label="GPA tích lũy" value={student.cumulativeGpa4 == null ? "Chưa xác định" : decimal(student.cumulativeGpa4)} />
        {rank && <Figure label="Hạng dự kiến" value={rank.label} note={rank.note} />}
      </dl>

      <PendingRegistrations items={forecast.pendingRegistrations} />

      {conditions.length > 0 && (
        <section>
          <h3 className="font-bold text-slate-900">Điều kiện chưa đạt hoặc đang chờ</h3>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs">
            {conditions.map(condition => (
              <li key={condition.ruleCode} className="px-3 py-2">
                <span className="font-semibold">{condition.name}</span>
                <span className={`font-bold ${STATE_TONES[condition.state] ?? "text-slate-600"}`}> · {condition.state}</span>
                {condition.reason && <p className="mt-0.5 text-slate-500">{academicExplanation(condition.reason)}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {electives.heading && (
        <section>
          <h3 className="font-bold text-slate-900">{electives.heading}</h3>
          {electives.groups.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-600">
              {electives.groups.map(({ group, text }) => <li key={group.code}>{electiveGroupName(group, forecast.electiveReplacementGroups, student.sProgramCode, forecast.electiveGroups)}: {text}</li>)}
            </ul>
          )}
        </section>
      )}

      {courses.length > 0 && (
        <section>
          <h3 className="font-bold text-slate-900">Học phần bắt buộc chưa hoàn thành ({courses.length})</h3>
          <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200">
            <table className="table-cards w-full whitespace-nowrap text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2 text-center table-cell-center">Học kỳ CTĐT</th>
                  <th scope="col" className="px-3 py-2 text-left table-cell-left">Học phần</th>
                  <th scope="col" className="px-3 py-2 text-center table-cell-center">TC</th>
                  <th scope="col" className="px-3 py-2 text-left table-cell-left">Tình trạng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {courses.map(course => (
                  <tr key={course.courseCode}>
                    <td data-label="Học kỳ CTĐT" className="px-3 py-2 text-center font-mono table-cell-center">{course.semesterNo || "—"}</td>
                    <td className="px-3 py-2 text-left table-cell-left"><span className="font-semibold text-slate-900">{course.courseName}</span> <span className="font-mono text-slate-500">{course.courseCode}</span></td>
                    <td data-label="Số TC" className="px-3 py-2 text-center font-mono table-cell-center">{course.credits}</td>
                    <td data-label="Tình trạng" className={`px-3 py-2 text-left font-semibold table-cell-left ${STATE_TONES[course.state] ?? "text-slate-600"}`}>{course.state}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {progressHref && (
        <Link href={progressHref} className="inline-block text-xs font-semibold text-lime-800 underline underline-offset-4">Xem tiến độ</Link>
      )}
    </div>
  );
}
