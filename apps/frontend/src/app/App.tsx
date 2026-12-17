import { Result } from "antd";
import { Link, Navigate, Route, Routes, useLocation } from "react-router";
import HomePage from "../features/health/HomePage";
import LoginPage from "../features/auth/LoginPage";
import RequireAdmin from "../features/auth/RequireAdmin";
import CatalogPage from "../features/catalog/CatalogPage";
import { catalogNavigation, catalogPages } from "../features/catalog/catalogConfig";
import ConductScoreDetailPage from "../features/conduct/ConductScoreDetailPage";
import ConductScoresPage from "../features/conduct/ConductScoresPage";
import CourseRegistrationDetailPage from "../features/registrations/CourseRegistrationDetailPage";
import CourseRegistrationsPage from "../features/registrations/CourseRegistrationsPage";
import RegistrationProgressPage from "../features/registrations/RegistrationProgressPage";
import CurriculumProgressPage from "../features/progress/CurriculumProgressPage";
import CurriculumProgressDetailPage from "../features/progress/CurriculumProgressDetailPage";
import CourseScoreDetailPage from "../features/scores/CourseScoreDetailPage";
import CourseScoresPage from "../features/scores/CourseScoresPage";
import TuitionExemptionsPage from "../features/tuition/TuitionExemptionsPage";
import DecisionsPage from "../features/decisions/DecisionsPage";
import StudentsPage from "../features/students/StudentsPage";
import StudentDetailPage from "../features/students/StudentDetailPage";
import CoursesPage from "../features/curriculum/CoursesPage";
import CurriculumPage from "../features/curriculum/CurriculumPage";
import StatisticsReportPage from "../features/reports/StatisticsReportPage";
import ModulePage from "../features/modules/ModulePage";
import { PermissionsPage, UsersPage } from "../features/access/AccessPage";
import AuditLogPage from "../features/access/AuditLogPage";
import AcademicWarningsPage from "../features/warnings/AcademicWarningsPage";
import ConductWarningsPage from "../features/warnings/ConductWarningsPage";
import CriteriaSetsPage from "../features/warnings/CriteriaSetsPage";
import CriteriaSetDetailPage from "../features/warnings/CriteriaSetDetailPage";
import { conductKind } from "../features/warnings/kind";
import { academicModules } from "../features/modules/modules";
import AdminLayout from "./AdminLayout";

// RenamedPage sends an old URL to its renamed page, keeping the filters in the query string.
function RenamedPage({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={to + search} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAdmin>{(session) => <AdminLayout session={session} />}</RequireAdmin>}>
        <Route index element={<HomePage />} />
        <Route path="danh-muc" element={<Navigate to={catalogPages[0].path} replace />} />
        {catalogNavigation.map((group) => (
          <Route key={group.key} path={group.key} element={<Navigate to={group.tabs[0].path} replace />} />
        ))}
        {catalogPages.map((page) => (
          <Route key={page.path} path={page.path} element={<CatalogPage key={page.resource} activeResource={page.resource} />} />
        ))}
        <Route path="truy-cap-truy-vet" element={<Navigate to="/he-thong/nguoi-dung" replace />} />
        <Route path="canh-bao-som" element={<RenamedPage to="/canh-bao-hoc-tap" />} />
        <Route path="khung-chuong-trinh/:versionId/:tab?" element={<CurriculumPage kind="FRAMEWORK" />} />
        <Route path="ke-hoach-dang-ky/:versionId/:tab?" element={<CurriculumPage kind="PLAN" />} />
        <Route path="chuong-trinh-thuc-te/:versionId/:tab?" element={<CurriculumPage kind="APPLIED" />} />
        <Route path="dang-ky-hoc-phan/:studentId/:termId?" element={<CourseRegistrationDetailPage />} />
        <Route path="diem-so/:studentId/:termId?" element={<CourseScoreDetailPage />} />
        <Route path="ren-luyen/:studentId/:termId?" element={<ConductScoreDetailPage />} />
        <Route path="doi-chieu-tien-do/:studentId" element={<CurriculumProgressDetailPage />} />
        <Route path="sinh-vien/:studentId/:tab?" element={<StudentDetailPage />} />
        <Route path="bo-tieu-chi-canh-bao/:setId" element={<CriteriaSetDetailPage />} />
        <Route path="bo-tieu-chi-canh-bao/ren-luyen/:setId" element={<CriteriaSetDetailPage kind={conductKind} />} />
        {academicModules.map((module) => (
          <Route key={module.path} path={module.path.slice(1)} element={module.path === "/hoc-phan" ? <CoursesPage /> : ["/khung-chuong-trinh", "/chuong-trinh-thuc-te", "/ke-hoach-dang-ky"].includes(module.path) ? <CurriculumPage key={module.path} kind={{ "/hoc-phan": "COURSES", "/khung-chuong-trinh": "FRAMEWORK", "/chuong-trinh-thuc-te": "APPLIED", "/ke-hoach-dang-ky": "PLAN" }[module.path]!} /> : module.path === "/sinh-vien" ? <StudentsPage /> : module.path === "/quyet-dinh-sinh-vien" ? <DecisionsPage /> : module.path === "/ren-luyen" ? <ConductScoresPage /> : module.path === "/dang-ky-hoc-phan" ? <CourseRegistrationsPage /> : module.path === "/tien-do-dang-ky" ? <RegistrationProgressPage /> : module.path === "/doi-chieu-tien-do" ? <CurriculumProgressPage /> : module.path === "/diem-so" ? <CourseScoresPage /> : module.path === "/mien-giam-hoc-phi" ? <TuitionExemptionsPage /> : module.path === "/canh-bao-hoc-tap" ? <AcademicWarningsPage /> : module.path === "/canh-bao-ren-luyen" ? <ConductWarningsPage /> : module.path === "/bo-tieu-chi-canh-bao" ? <CriteriaSetsPage /> : module.path === "/bao-cao" ? <StatisticsReportPage /> : module.path === "/he-thong/nguoi-dung" ? <UsersPage /> : module.path === "/he-thong/phan-quyen" ? <PermissionsPage /> : module.path === "/he-thong/nhat-ky" ? <AuditLogPage /> : <ModulePage module={module} />} />
        ))}
        <Route path="*" element={<Result status="404" title="Không tìm thấy trang" extra={<Link to="/">Về Tổng quan</Link>} />} />
      </Route>
    </Routes>
  );
}
