"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { missingCurrentFeePolicy } from "@/lib/fee-policy-term";
import type { TermOption } from "@/lib/term-choice";

/** Says only what the record holds; without the term list it says nothing. */
export default function FeeTermNote({ rows }: { rows: Array<{ termId?: string | null; yearStudy?: string | null }> }) {
  const [terms, setTerms] = useState<TermOption[]>([]);
  useEffect(() => {
    let active = true;
    apiFetch("/api/v1/academic-context").then(response => readApiJson<{ terms?: TermOption[] }>(response))
      .then(body => { if (active) setTerms(body.terms ?? []); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const missing = missingCurrentFeePolicy(rows, terms);
  return missing && <p className="text-xs leading-5 text-slate-700">Dữ liệu chưa ghi nhận chính sách nào cho {missing} (học kỳ đang học).</p>;
}
