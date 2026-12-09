import type { CatalogResource } from "../../shared/api/client";

type FieldConfig = {
  name: string;
  label: string;
  kind?: "text" | "number" | "parent";
  required?: boolean;
  nullable?: boolean;
  parentResource?: CatalogResource;
};

type ResourceConfig = {
  resource: CatalogResource;
  label: string;
  fields: FieldConfig[];
};

export const catalogs: ResourceConfig[] = [
  { resource: "departments", label: "Khoa", fields: [
    { name: "code", label: "Mã khoa", required: true },
    { name: "name", label: "Tên khoa", required: true },
  ] },
  { resource: "majors", label: "Ngành", fields: [
    { name: "department_id", label: "Khoa", kind: "parent", parentResource: "departments", required: true },
    { name: "code", label: "Mã ngành", required: true },
    { name: "name", label: "Tên ngành", required: true },
  ] },
  { resource: "specializations", label: "Chuyên ngành", fields: [
    { name: "major_id", label: "Ngành", kind: "parent", parentResource: "majors", required: true },
    { name: "code", label: "Mã chuyên ngành", nullable: true },
    { name: "name", label: "Tên chuyên ngành", required: true },
  ] },
  { resource: "cohorts", label: "Khóa", fields: [
    { name: "code", label: "Mã khóa", required: true },
    { name: "name", label: "Tên khóa", required: true },
    { name: "enroll_year", label: "Năm nhập học", kind: "number", nullable: true },
    { name: "course_time", label: "Thời gian khóa", nullable: true },
  ] },
  { resource: "student-classes", label: "Lớp sinh hoạt", fields: [
    { name: "cohort_id", label: "Khóa", kind: "parent", parentResource: "cohorts", required: true },
    { name: "code", label: "Mã lớp", required: true },
    { name: "name", label: "Tên lớp", required: true },
  ] },
  { resource: "academic-years", label: "Năm học", fields: [
    { name: "code", label: "Năm học (YYYY-YYYY)", required: true },
  ] },
  { resource: "academic-terms", label: "Học kỳ thực tế", fields: [
    { name: "academic_year_id", label: "Năm học", kind: "parent", parentResource: "academic-years", required: true },
    { name: "code", label: "Mã học kỳ", required: true },
  ] },
  { resource: "graduate-levels", label: "Trình độ đào tạo", fields: [
    { name: "code", label: "Mã trình độ", required: true },
    { name: "name", label: "Tên trình độ", nullable: true },
  ] },
  { resource: "study-types", label: "Hình thức đào tạo", fields: [
    { name: "code", label: "Mã hình thức", required: true },
    { name: "name", label: "Tên hình thức", nullable: true },
  ] },
  { resource: "campuses", label: "Cơ sở", fields: [
    { name: "code", label: "Mã cơ sở", required: true },
    { name: "name", label: "Tên cơ sở", nullable: true },
  ] },
];

export const catalogGroups = [
  { slug: "to-chuc", label: "Tổ chức & ngành đào tạo", resources: ["departments", "majors", "specializations"] },
  { slug: "khoa-lop", label: "Khóa & lớp sinh hoạt", resources: ["cohorts", "student-classes"] },
  { slug: "nam-hoc-hoc-ky", label: "Năm học & học kỳ", resources: ["academic-years", "academic-terms"] },
  { slug: "phu-tro", label: "Danh mục phụ trợ", resources: ["graduate-levels", "study-types", "campuses"] },
];

const resourceSlugs: Record<CatalogResource, string> = {
  departments: "khoa", majors: "nganh", specializations: "chuyen-nganh",
  cohorts: "khoa-dao-tao", "student-classes": "lop-sinh-hoat",
  "academic-years": "nam-hoc", "academic-terms": "hoc-ky",
  "graduate-levels": "trinh-do", "study-types": "hinh-thuc-dao-tao", campuses: "co-so",
};

export const catalogNavigation = catalogGroups.map((group) => ({
  key: `/danh-muc/${group.slug}`,
  label: group.label,
  tabs: group.resources.map((resource) => {
    const catalog = catalogs.find((item) => item.resource === resource)!;
    return { ...catalog, path: `/danh-muc/${group.slug}/${resourceSlugs[catalog.resource]}` };
  }),
}));

export const catalogPages = catalogNavigation.flatMap((group) => group.tabs);
