import { useQuery } from "@tanstack/react-query";
import { Select } from "antd";
import { conductCatalogOptions } from "../conduct/api";
import { usePeriods } from "./usePeriods";

type YearTermFilterProps = { year: string; term: string; onChange: (year: string, term: string) => void };

// Year and term by code, for the lists whose records store the codes.
export function YearTermFilter({ year, term, onChange }: YearTermFilterProps) {
  const years = useQuery({ queryKey: ["catalog", "academic-years", "year-term-filter"], queryFn: () => conductCatalogOptions("academic-years") });
  const yearId = years.data?.find((item) => item.code === year)?.id;
  const terms = useQuery({ queryKey: ["catalog", "academic-terms", "year-term-filter", yearId], queryFn: () => conductCatalogOptions("academic-terms", yearId), enabled: yearId !== undefined });
  const periods = usePeriods(years.data);
  return <>
    <Select className="catalog-filter catalog-filter-narrow" aria-label="Năm học" prefix="Năm học" placeholder="Tất cả" allowClear showSearch optionFilterProp="label" loading={years.isPending}
      value={year || undefined}
      options={periods.years().map((item) => ({ value: item.code, label: item.code })).sort((a, b) => b.label.localeCompare(a.label))}
      onChange={(value?: string) => onChange(value ?? "", periods.firstTerm(years.data?.find((item) => item.code === value)?.id)?.code ?? "")} />
    <Select className="catalog-filter catalog-filter-narrow" aria-label="Học kỳ" prefix="Học kỳ" placeholder="Tất cả" allowClear disabled={!year} loading={yearId !== undefined && terms.isPending}
      value={term || undefined}
      options={periods.terms(terms.data, yearId).map((item) => ({ value: item.code, label: item.code }))}
      onChange={(value?: string) => onChange(year, value ?? "")} />
  </>;
}
