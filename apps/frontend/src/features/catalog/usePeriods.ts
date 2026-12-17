import { useQuery } from "@tanstack/react-query";
import { getCurrentAcademicTerm } from "../../shared/api/client";
import { conductCatalogOptions } from "../conduct/api";

type Year = { id: number; code: string };
type Term = { id: number; code: string; academic_year_id?: number };

// The years and terms a page offers. A term after the current one has not started, so it is left out,
// and picking a year lands on its first term. A term already picked stays listed, to show its name.
export function usePeriods(years: Year[] | undefined) {
  const current = useQuery({ queryKey: ["catalog", "academic-terms", "current"], queryFn: getCurrentAcademicTerm });
  const all = useQuery({ queryKey: ["catalog", "academic-terms", "all"], queryFn: () => conductCatalogOptions("academic-terms") });
  const codeOf = (yearId: unknown) => years?.find((year) => year.id === yearId)?.code;
  const currentYear = codeOf(current.data?.academic_year_id);
  const started = (term: Term) => {
    const year = codeOf(term.academic_year_id);
    return !currentYear || !year || year < currentYear || (year === currentYear && term.code <= String(current.data?.code));
  };
  return {
    years: (selected?: number) => (years ?? []).filter((year) => !currentYear || year.code <= currentYear || year.id === selected),
    terms: <T extends Term>(terms: T[] | undefined, yearId: number | undefined, selected?: number) =>
      (terms ?? []).filter((term) => term.academic_year_id === yearId && (term.id === selected || started(term))),
    firstTerm: (yearId: number | undefined) =>
      (all.data ?? []).filter((term) => term.academic_year_id === yearId).sort((a, b) => a.code.localeCompare(b.code))[0],
  };
}
