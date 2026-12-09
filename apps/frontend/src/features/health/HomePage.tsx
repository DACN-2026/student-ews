import { useQuery } from "@tanstack/react-query";
import { Alert } from "antd";
import { getReadiness } from "../../shared/api/client";
import { useSession } from "../auth/session";
import ClassDashboard from "../dashboard/ClassDashboard";
import FacultyDashboard from "../dashboard/FacultyDashboard";

// Faculty-wide roles see the executive dashboard (SPEC 14); advisors see their class dashboard (SPEC 15).
export default function HomePage() {
  const session = useSession();
  const advisorOnly = session !== null && !session.full_scope;
  const readiness = useQuery({
    queryKey: ["health", "ready"],
    queryFn: getReadiness,
    retry: false,
  });

  return (
    <div className="admin-page home-page">
      <h1 className="admin-visually-hidden">Tổng quan</h1>
      {readiness.isError && (
        <Alert
          className="home-readiness"
          type="error"
          showIcon
          title="Dịch vụ chưa sẵn sàng"
          description={
            readiness.error instanceof Error
              ? readiness.error.message
              : "Đã xảy ra lỗi khi kiểm tra dịch vụ."
          }
        />
      )}

      {advisorOnly ? <ClassDashboard /> : <FacultyDashboard />}
    </div>
  );
}
