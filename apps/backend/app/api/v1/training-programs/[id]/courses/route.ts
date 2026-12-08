import { requireApiPermission } from "@/lib/auth/authorize";
import { NextRequest } from "next/server";
import { TrainingProgramsService } from "@/lib/services/training-programs";
import { jsonResponse, errorResponse } from "@/lib/utils/api-response";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const access = await requireApiPermission(req);
    if (!access.authorized) return access.response;
    const { id } = await params;
    const semesterNo = Number(req.nextUrl.searchParams.get("semesterNo") || 0);
    // The plan form also needs the courses the School's documents add to the source list.
    const forPlan = req.nextUrl.searchParams.get("forPlan") === "true";
    const courses = (await (forPlan ? TrainingProgramsService.getPlanCourses(id) : TrainingProgramsService.getProgramCourses(id)))
      .filter((course) => !semesterNo || course.semesterNo === semesterNo);
    return jsonResponse({ items: courses, total: courses.length });
  } catch (err) {
    console.error("Get program courses error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
