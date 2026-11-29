import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { studentIdWhere } from "@/lib/utils/is-uuid";
import { ReportsService } from "@/lib/services/reports";
import { loadClassAdvisorNames } from "@/lib/services/class-advisors";
import { classMembershipWhere, studentIsInClass, suspensionInfo, suspensionWhere } from "../student-monitoring-scope";
import { ApiError } from "@/lib/utils/api-error";
import type { ExportTable } from "@/lib/services/export";

const WARNING_LEVEL_LABELS = { red: "Nguy cơ cao", yellow: "Cần chú ý", green: "Bình thường", insufficient: "Chưa đủ dữ liệu" } as const;

async function lockStudentCodes(tx: Prisma.TransactionClient, codes: string[]) {
  for (const code of [...new Set(codes)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`student-code:${code}`}))`;
  }
}

async function assertStudentCodeAvailable(tx: Prisma.TransactionClient, code: string, exceptId?: string) {
  const existing = await tx.student.findFirst({ where: { sStudentId: code, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
  if (existing) throw new ApiError("Mã sinh viên đã tồn tại; không thể tạo hoặc đổi sang mã trùng.", "DUPLICATE_STUDENT", 409);
}

export interface StudentFilter {
  search?: string;
  cohortId?: string;
  classStudentId?: string;
  isInClass?: boolean;
  gender?: string;
  classRoleId?: number;
  studyProgramId?: string;
  warningLevel?: string;
  /** Students still in a class whose studies are paused now. */
  suspended?: boolean;
}

export interface StudentUpsertInput {
  studentId: string;
  firstName: string;
  lastName: string;
  fullName?: string;
  birthDate: string | Date;
  birthPlace?: string | null;
  gender?: string | null;
  classRoleId?: number;
  permanentResidence?: string | null;
  isInClass?: boolean;
  classStudentId?: string | null;
  studyProgramId?: string | null;
}

function validateStudentInput(input: Partial<StudentUpsertInput>, partial = false) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new ApiError("Hồ sơ sinh viên phải là một đối tượng.", "INVALID_REQUEST", 400);
  for (const [key, max] of [["studentId", 32], ["firstName", 120], ["lastName", 200], ["fullName", 320]] as const) {
    const value = input[key];
    if ((value !== undefined || !partial && key !== "fullName") && (typeof value !== "string" || !value.trim() || value.length > max)) {
      throw new ApiError(`Trường ${key} phải có từ 1 đến ${max} ký tự.`, "INVALID_REQUEST", 400);
    }
  }
  if (input.birthDate !== undefined || !partial) {
    const date = new Date(input.birthDate!);
    if (!input.birthDate || Number.isNaN(date.getTime()) || typeof input.birthDate === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) {
      throw new ApiError("Ngày sinh phải có định dạng YYYY-MM-DD hợp lệ.", "INVALID_REQUEST", 400);
    }
    if (typeof input.birthDate === "string" && date.toISOString().slice(0, 10) !== input.birthDate) throw new ApiError("Ngày sinh không hợp lệ.", "INVALID_REQUEST", 400);
  }
  for (const key of ["birthPlace", "gender", "permanentResidence", "classStudentId", "studyProgramId"] as const) {
    if (input[key] != null && typeof input[key] !== "string") throw new ApiError(`Trường ${key} phải là chuỗi hoặc null.`, "INVALID_REQUEST", 400);
  }
  if (input.isInClass !== undefined && typeof input.isInClass !== "boolean") throw new ApiError("isInClass phải là true hoặc false.", "INVALID_REQUEST", 400);
  if (input.classRoleId !== undefined && (!Number.isInteger(input.classRoleId) || input.classRoleId < 0 || input.classRoleId > 32767)) throw new ApiError("Vai trò lớp không hợp lệ.", "INVALID_REQUEST", 400);
}

async function orderedStudentPage(where: Prisma.StudentWhereInput, skip = 0, take?: number) {
  // Keep Prisma's permission/filter scope intact. Only IDs are read across the
  // scope; PostgreSQL sorts with Vietnamese collation and selects the page.
  const matching = await prisma.student.findMany({ where, select: { id: true } });
  if (!matching.length) return { total: 0, items: [] };
  const pageIds = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT s.id::text AS id
    FROM students s
    LEFT JOIN classes c ON c.class_id = s.s_class_student_id AND c.deleted_at IS NULL
    LEFT JOIN cohorts co ON co.id = c.cohort_id AND co.deleted_at IS NULL
    WHERE s.id IN (${Prisma.join(matching.map(student => Prisma.sql`${student.id}::uuid`))})
    ORDER BY
      substring(COALESCE(co.s_cohort_code, s.s_class_student_id) from 'K([0-9]+)')::integer ASC NULLS LAST,
      NULLIF(trim(s.s_class_student_id), '') COLLATE "vi-x-icu" ASC NULLS LAST,
      NULLIF(trim(s.s_last_name), '') COLLATE "vi-x-icu" ASC NULLS LAST,
      s.s_first_name COLLATE "vi-x-icu" ASC,
      s.s_full_name COLLATE "vi-x-icu" ASC,
      s.s_student_id ASC, s.id ASC
    ${take === undefined ? Prisma.empty : Prisma.sql`LIMIT ${take}`}
    OFFSET ${skip}
  `);
  if (!pageIds.length) return { total: matching.length, items: [] };
  const rows = await prisma.student.findMany({
    where: { AND: [where, { id: { in: pageIds.map(student => student.id) } }] },
    include: { studySuspensions: { where: suspensionWhere() } },
  });
  const positions = new Map(pageIds.map((student, index) => [student.id, index]));
  rows.sort((left, right) => positions.get(left.id)! - positions.get(right.id)!);
  return { total: matching.length, items: rows };
}

async function filteredStudentScope(filter: StudentFilter, scope: Prisma.StudentWhereInput, includeAcademicWarnings: boolean) {
    const where: Prisma.StudentWhereInput = {
      deletedAt: null,
      AND: [scope],
    };

    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim();
      where.OR = [
        { sStudentId: { contains: q, mode: "insensitive" } },
        { sFullName: { contains: q, mode: "insensitive" } },
      ];
    }

    if (filter.cohortId) {
      let cohortUuid = filter.cohortId;
      const isGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(filter.cohortId);
      if (!isGuid) {
        const cohortRecord = await prisma.cohort.findFirst({
          where: { sCohortCode: filter.cohortId, deletedAt: null },
          select: { id: true },
        });
        if (cohortRecord) {
          cohortUuid = cohortRecord.id;
        }
      }
      const cohortClasses = await prisma.class.findMany({
        where: { cohortId: cohortUuid, deletedAt: null },
        select: { classId: true },
      });
      const classCodes = cohortClasses.map((c) => c.classId);
      where.sClassStudentId = { in: classCodes };
    }

    if (filter.classStudentId) {
      where.AND = [...(where.AND as Prisma.StudentWhereInput[]), { sClassStudentId: filter.classStudentId }];
    }

    if (filter.isInClass !== undefined) {
      where.AND = [...(where.AND as Prisma.StudentWhereInput[]), filter.isInClass
        ? classMembershipWhere() : { NOT: classMembershipWhere() }];
    }

    if (filter.suspended) {
      where.AND = [...(where.AND as Prisma.StudentWhereInput[]),
        { AND: [classMembershipWhere(), { studySuspensions: { some: suspensionWhere() } }] }];
    }

    if (filter.gender) {
      where.sGender = filter.gender;
    }

    if (filter.classRoleId !== undefined) {
      where.sClassRoleId = filter.classRoleId;
    }

    if (filter.studyProgramId) {
      where.sStudyProgramId = filter.studyProgramId;
    }

    // Levels, GPA and debt on every page and in the file come from one assessed term.
    const warningTerm = includeAcademicWarnings ? await ReportsService.latestAssessedTerm(scope) : null;
    let warningFilterReport: Awaited<ReturnType<typeof ReportsService.academicWarningStudents>> | null = null;
    if (includeAcademicWarnings && filter.warningLevel && filter.warningLevel !== "all") {
      warningFilterReport = await ReportsService.academicWarningStudents({
        academicTermId: warningTerm?.id,
        severity: filter.warningLevel === "red" ? "high" : filter.warningLevel === "yellow" ? "medium" : undefined,
        presentationState: filter.warningLevel === "green" || filter.warningLevel === "partial"
          ? "NORMAL"
          : filter.warningLevel === "insufficient"
            ? "INSUFFICIENT_DATA"
            : undefined,
        includeAllStates: true,
        page: 1,
        pageSize: 1000,
      }, where);
      const matchingIds = warningFilterReport.items.map((warning) => warning.studentId);
      where.id = { in: matchingIds };
    }

    return { where, warningFilterReport, warningTerm };
}

/** Class name, cohort and current advisor by class code. */
async function loadClassMeta(codes: Array<string | null>) {
  const classIds = [...new Set(codes.filter(Boolean) as string[])];
  const classes = classIds.length
    ? await prisma.class.findMany({
        where: { classId: { in: classIds }, deletedAt: null },
        select: { id: true, classId: true, className: true, cohortId: true },
      })
    : [];
  const cohortIds = [...new Set(classes.map((c) => c.cohortId).filter(Boolean) as string[])];
  const [cohorts, advisors] = await Promise.all([
    cohortIds.length
      ? prisma.cohort.findMany({
          where: { id: { in: cohortIds }, deletedAt: null },
          select: { id: true, sCohortCode: true, sCohortName: true },
        })
      : Promise.resolve([]),
    loadClassAdvisorNames(classes.map((c) => c.id)),
  ]);
  const cohortCodes = new Map(cohorts.map((c) => [c.id, c.sCohortCode]));
  return new Map(classes.map((c) => [c.classId, {
    className: c.className,
    cohortCode: c.cohortId ? cohortCodes.get(c.cohortId) : null,
    advisorName: advisors.get(c.id) ?? null,
  }]));
}

export class StudentsService {
  static async list(
    filter: StudentFilter = {},
    page = 1,
    pageSize = 20,
    scope: Prisma.StudentWhereInput = {},
    includeAcademicWarnings = false,
  ) {
    const { where, warningFilterReport, warningTerm } = await filteredStudentScope(filter, scope, includeAcademicWarnings);

    const skip = (page - 1) * pageSize;
    const take = pageSize;

    const { total, items } = await orderedStudentPage(where, skip, take);

    const studentIds = items.map((s) => s.id);
    const warningRows = !includeAcademicWarnings
      ? []
      : warningFilterReport
      ? warningFilterReport.items.filter((warning) => studentIds.includes(warning.studentId))
      : studentIds.length
        ? (await ReportsService.academicWarningStudents(
            { academicTermId: warningTerm?.id, page: 1, pageSize: 1000, includeAllStates: true },
            { id: { in: studentIds } },
          )).items
        : [];
    const warningMap = new Map<string, any>();
    for (const warning of warningRows) {
      warningMap.set(warning.studentId, {
        maxSeverity: warning.severity,
        reasonCount: warning.reasonCount,
        termGpa4: warning.termGpa4,
        cumulativeGpa4: warning.cumulativeGpa4,
        debtCredits: warning.debtCredits,
        academicWarningDecisions: warning.academicWarningDecisions,
        dataStatus: warning.dataStatus,
        presentationState: warning.presentationState,
      });
    }

    const classMap = await loadClassMeta(items.map((s) => s.sClassStudentId));

    return {
      items: items.map((s) => mapStudent(
        s,
        includeAcademicWarnings ? warningMap.get(s.id) : undefined,
        s.sClassStudentId ? classMap.get(s.sClassStudentId) : undefined,
        includeAcademicWarnings,
      )),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
      warningTermLabel: warningTerm?.label ?? null,
    };
  }

  static async getById(id: string) {
    const student = await prisma.student.findFirst({
      where: {
        ...studentIdWhere(id),
        deletedAt: null,
      },
      include: { studySuspensions: { where: suspensionWhere() } },
    });

    if (!student) return null;

    const [cumulative, terms] = await Promise.all([
      prisma.studentCumulativeSummary.findFirst({
        where: { studentId: student.id, sProgramCode: student.sStudyProgramId || "" },
      }),
      prisma.studentTermSummary.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const [program, studentClass] = await Promise.all([
      student.sStudyProgramId
        ? prisma.trainingProgram.findFirst({
            where: { sProgramCode: student.sStudyProgramId, deletedAt: null },
          })
        : null,
      student.sClassStudentId
        ? prisma.class.findFirst({
            where: { classId: student.sClassStudentId, deletedAt: null },
          })
        : null,
    ]);
    const [cohort, advisorAssignment] = await Promise.all([
      studentClass?.cohortId
        ? prisma.cohort.findFirst({ where: { id: studentClass.cohortId, deletedAt: null } })
        : null,
      studentClass
        ? prisma.classAdvisorAssignment.findFirst({
            where: { classId: studentClass.id, status: "active", revokedAt: null },
            orderBy: { assignedAt: "desc" },
          })
        : null,
    ]);
    const advisor = advisorAssignment
      ? await prisma.user.findFirst({
          where: { id: advisorAssignment.userId, deletedAt: null, isActive: true },
          select: { id: true, fullName: true },
        })
      : null;

    return {
      ...mapStudent(student),
      cumulative: cumulative ? {
        cumulativeGpa4: cumulative.cumulativeGpa4 != null ? Number(cumulative.cumulativeGpa4) : null,
        cumulativeGpa10: cumulative.cumulativeGpa10 != null ? Number(cumulative.cumulativeGpa10) : null,
        cumulativeCredits: cumulative.cumulativeCredits != null ? Number(cumulative.cumulativeCredits) : null,
      } : null,
      termSummaries: terms.map((t) => ({
        id: t.id,
        academicTermId: t.academicTermId,
        programCode: t.sProgramCode,
        gpa4: t.gpa4 != null ? Number(t.gpa4) : null,
        gpa10: t.gpa10 != null ? Number(t.gpa10) : null,
        creditsEarned: t.creditsEarned != null ? Number(t.creditsEarned) : null,
        registeredCredits: Number(t.registeredCredits),
        classificationName: t.classificationName,
      })),
      program: program ? {
        id: program.id,
        code: program.sProgramCode,
        name: program.sProgramName,
        degreeLevel: program.sDegreeLevel,
        major: program.sMajor,
        studyType: program.sStudyType,
        facultyCode: program.s_faculty_code,
      } : null,
      class: studentClass ? {
        id: studentClass.id,
        code: studentClass.classId,
        name: studentClass.className,
      } : null,
      cohort: cohort ? {
        code: cohort.sCohortCode,
        name: cohort.sCohortName,
      } : null,
      advisor: advisor ? {
        id: advisor.id,
        fullName: advisor.fullName,
      } : null,
    };
  }

  static async create(input: StudentUpsertInput) {
    validateStudentInput(input);
    const fullName = input.fullName?.trim() || `${input.firstName.trim()} ${input.lastName.trim()}`;
    const birthDate = new Date(input.birthDate);

    const created = await prisma.$transaction(async (tx) => {
      await lockStudentCodes(tx, [input.studentId.trim()]);
      await assertStudentCodeAvailable(tx, input.studentId.trim());
      return tx.student.create({
      data: {
        sStudentId: input.studentId.trim(),
        sFirstName: input.firstName.trim(),
        sLastName: input.lastName.trim(),
        sFullName: fullName,
        sBirthDate: birthDate,
        sBirthPlace: input.birthPlace || null,
        sGender: input.gender || null,
        sClassRoleId: input.classRoleId ?? 0,
        sPermanentResidence: input.permanentResidence || null,
        sIsInClass: input.isInClass ?? true,
        sClassStudentId: input.classStudentId || null,
        sStudyProgramId: input.studyProgramId || null,
      },
      });
    });

    return mapStudent(created);
  }

  static async update(id: string, input: Partial<StudentUpsertInput>) {
    validateStudentInput(input, true);
    const data: Prisma.StudentUpdateInput = {};

    if (input.studentId) data.sStudentId = input.studentId.trim();
    if (input.firstName) data.sFirstName = input.firstName.trim();
    if (input.lastName) data.sLastName = input.lastName.trim();
    if (input.fullName) data.sFullName = input.fullName;
    if (input.birthDate) data.sBirthDate = new Date(input.birthDate);
    if (input.birthPlace !== undefined) data.sBirthPlace = input.birthPlace;
    if (input.gender !== undefined) data.sGender = input.gender;
    if (input.classRoleId !== undefined) data.sClassRoleId = input.classRoleId;
    if (input.permanentResidence !== undefined) data.sPermanentResidence = input.permanentResidence;
    if (input.isInClass !== undefined) data.sIsInClass = input.isInClass;
    if (input.classStudentId !== undefined) data.sClassStudentId = input.classStudentId;
    if (input.studyProgramId !== undefined) data.sStudyProgramId = input.studyProgramId;

    const student = await prisma.student.findFirst({
      where: { ...studentIdWhere(id), deletedAt: null },
    });

    if (!student) throw new Error("Không tìm thấy sinh viên.");

    if (!input.fullName && (input.firstName !== undefined || input.lastName !== undefined)) {
      data.sFullName = `${input.firstName?.trim() ?? student.sFirstName} ${input.lastName?.trim() ?? student.sLastName}`.trim();
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (input.studentId) {
        await lockStudentCodes(tx, [input.studentId.trim()]);
        await assertStudentCodeAvailable(tx, input.studentId.trim(), student.id);
      }
      return tx.student.update({
      where: { id: student.id },
      data,
      });
    });

    return mapStudent(updated);
  }

  static async delete(id: string) {
    const student = await prisma.student.findFirst({
      where: { ...studentIdWhere(id), deletedAt: null },
    });
    if (!student) return false;

    await prisma.student.update({
      where: { id: student.id },
      data: { deletedAt: new Date() },
    });
    return true;
  }

  static async exportAll(scope: Prisma.StudentWhereInput = {}, filter: StudentFilter = {}, includeAcademicWarnings = false) {
    const { where } = await filteredStudentScope(filter, scope, includeAcademicWarnings);
    const { items } = await orderedStudentPage(where);
    return items.map((s) => mapStudent(s));
  }

  /** The filtered list as a spreadsheet: the columns the screen shows, no address or birthplace. */
  static async exportTable(scope: Prisma.StudentWhereInput, filter: StudentFilter, includeAcademicWarnings: boolean): Promise<ExportTable> {
    const { where, warningTerm } = await filteredStudentScope(filter, scope, includeAcademicWarnings);
    const { items } = await orderedStudentPage(where);
    const classMap = await loadClassMeta(items.map(item => item.sClassStudentId));
    const warnings = new Map<string, any>();
    // The warning report answers at most 1000 students at a time.
    for (let from = 0; includeAcademicWarnings && from < items.length; from += 1000) {
      const ids = items.slice(from, from + 1000).map(student => student.id);
      const report = await ReportsService.academicWarningStudents({ academicTermId: warningTerm?.id, page: 1, pageSize: 1000, includeAllStates: true }, { id: { in: ids } });
      for (const warning of report.items) warnings.set(warning.studentId, warning);
    }
    return {
      title: "Danh sách sinh viên",
      subtitle: `${items.length} sinh viên theo bộ lọc · tạo lúc ${new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`,
      sheetName: "Sinh viên",
      columns: [
        { header: "Mã sinh viên", key: "studentCode", width: 14 }, { header: "Họ và tên", key: "fullName", width: 28 },
        { header: "Ngày sinh", key: "birthDate", width: 13 }, { header: "Giới tính", key: "gender", width: 10 },
        { header: "Lớp", key: "className", width: 12 }, { header: "Cố vấn", key: "advisor", width: 24 },
        { header: "Chương trình đào tạo", key: "program", width: 22 }, { header: "Trạng thái", key: "status", width: 22 },
        ...(includeAcademicWarnings ? [
          // All three come from that term's assessment, so each names it.
          ...[["Mức cảnh báo", "warningLevel", 34], ["GPA tích lũy", "cumulativeGpa4", 30], ["Tín chỉ nợ", "debtCredits", 28]]
            .map(([name, key, width]) => ({ header: warningTerm ? `${name} (${warningTerm.label})` : String(name), key: String(key), width: Number(width) })),
        ] : []),
      ],
      rows: items.map(item => {
        const warning = warnings.get(item.id);
        const student = mapStudent(item, warning, undefined, includeAcademicWarnings);
        // A student who left or is paused has no current figures, even if an old result remains.
        const current = student.isInClass && !student.isSuspended ? warning : undefined;
        return {
          studentCode: student.studentCode, fullName: student.fullName,
          birthDate: student.birthDate ? student.birthDate.split("-").reverse().join("/") : "",
          gender: student.gender || "", className: student.classStudentId || "", program: student.studyProgramId || "",
          advisor: classMap.get(student.classStudentId || "")?.advisorName ?? "Chưa phân công",
          status: !student.isInClass ? "Đã rời lớp" : student.isSuspended ? "Đang nghỉ tạm thời" : "Trong lớp",
          ...(includeAcademicWarnings ? {
            warningLevel: !student.isInClass ? "Đã ngừng theo dõi" : student.isSuspended ? "Tạm dừng đánh giá" : WARNING_LEVEL_LABELS[student.warningLevel!],
            cumulativeGpa4: current?.cumulativeGpa4 ?? "—",
            debtCredits: current?.debtCredits ?? "—",
          } : {}),
        };
      }),
    };
  }

  static async importBatch(items: StudentUpsertInput[], scope: Prisma.StudentWhereInput = {}, preview = false) {
    const errors: { studentId: string; message: string }[] = [];
    const unique = new Map<string, StudentUpsertInput>();
    for (const item of items) {
      try { validateStudentInput(item); }
      catch (error) { errors.push({ studentId: typeof item?.studentId === "string" ? item.studentId : "", message: error instanceof Error ? error.message : "Hồ sơ không hợp lệ" }); continue; }
      const code = item.studentId?.trim();
      const birthDate = new Date(item.birthDate);
      if (!code || !item.firstName?.trim() || !item.lastName?.trim() || Number.isNaN(birthDate.getTime())) {
        errors.push({ studentId: code || "", message: "studentId, firstName, lastName and a valid birthDate are required" });
        continue;
      }
      if (unique.has(code)) {
        errors.push({ studentId: code, message: "Duplicate studentId in import batch" });
        continue;
      }
      unique.set(code, { ...item, studentId: code });
    }
    const validItems = [...unique.values()];
    const existing = await prisma.student.findMany({
      where: { sStudentId: { in: validItems.map((item) => item.studentId) } },
      select: { id: true, sStudentId: true, deletedAt: true },
    });
    const accessibleExisting = await prisma.student.findMany({
      where: { AND: [{ sStudentId: { in: validItems.map((item) => item.studentId) } }, scope] },
      select: { sStudentId: true },
    });
    const accessibleCodes = new Set(accessibleExisting.map((student) => student.sStudentId));
    const outsideScope = new Set(
      existing.filter((student) => !accessibleCodes.has(student.sStudentId)).map((student) => student.sStudentId),
    );
    for (const code of outsideScope) errors.push({ studentId: code, message: "Existing student is outside data scope" });
    const scopedItems = validItems.filter((item) => !outsideScope.has(item.studentId));
    const existingByCode = new Map(existing.map((student) => [student.sStudentId, student.id]));
    const archivedCodes = new Set(existing.filter(student => student.deletedAt).map(student => student.sStudentId));
    for (const code of archivedCodes) errors.push({ studentId: code, message: "Hồ sơ đã xóa; cần khôi phục riêng trước khi nhập cập nhật." });
    const importableItems = scopedItems.filter(item => !archivedCodes.has(item.studentId));
    const dataFor = (item: StudentUpsertInput, updating = false) => ({
      sStudentId: item.studentId,
      sFirstName: item.firstName.trim(),
      sLastName: item.lastName.trim(),
      sFullName: item.fullName?.trim() || `${item.firstName.trim()} ${item.lastName.trim()}`,
      sBirthDate: new Date(item.birthDate),
      sBirthPlace: updating && item.birthPlace === undefined ? undefined : item.birthPlace || null,
      sGender: updating && item.gender === undefined ? undefined : item.gender || null,
      sClassRoleId: updating && item.classRoleId === undefined ? undefined : item.classRoleId ?? 0,
      sPermanentResidence: updating && item.permanentResidence === undefined ? undefined : item.permanentResidence || null,
      sIsInClass: updating && item.isInClass === undefined ? undefined : item.isInClass ?? true,
      sClassStudentId: updating && item.classStudentId === undefined ? undefined : item.classStudentId || null,
      sStudyProgramId: updating && item.studyProgramId === undefined ? undefined : item.studyProgramId || null,
    });
    if (!preview) await prisma.$transaction(async (tx) => {
      await lockStudentCodes(tx, importableItems.map(item => item.studentId));
      const fresh = await tx.student.findMany({ where: { sStudentId: { in: importableItems.map(item => item.studentId) } }, select: { id: true, sStudentId: true } });
      if (fresh.some(row => existingByCode.get(row.sStudentId) !== row.id)) {
        throw new ApiError("Hồ sơ đã thay đổi trong khi nhập; tải lại và thử lại.", "STUDENT_IMPORT_CONFLICT", 409);
      }
      const newRows = importableItems.filter((item) => !existingByCode.has(item.studentId)).map(item => dataFor(item));
      if (newRows.length) await tx.student.createMany({ data: newRows });
      for (const item of importableItems) {
        const id = existingByCode.get(item.studentId);
        if (id) await tx.student.update({ where: { id }, data: dataFor(item, true) });
      }
    });
    return { total: items.length, imported: preview ? 0 : importableItems.length, eligible: importableItems.length,
      created: importableItems.filter(item => !existingByCode.has(item.studentId)).length,
      updated: importableItems.filter(item => existingByCode.has(item.studentId)).length, preview, errors };
  }
}

function mapStudent(
  s: any,
  warningResult?: any,
  classMeta?: { className?: string | null; cohortCode?: string | null; advisorName?: string | null },
  includeAcademicWarnings = false,
) {
  let warningLevel: "red" | "yellow" | "green" | "insufficient" = warningResult ? "green" : "insufficient";
  if (warningResult?.presentationState === "HIGH_RISK" || warningResult?.presentationState === "VERIFY_REQUIRED") {
    warningLevel = "red";
  } else if (warningResult?.presentationState === "MONITORING") {
    warningLevel = "yellow";
  } else if (warningResult?.presentationState === "INSUFFICIENT_DATA") {
    warningLevel = "insufficient";
  }

  return {
    id: s.id,
    studentId: s.sStudentId,
    studentCode: s.sStudentId,
    firstName: s.sFirstName,
    lastName: s.sLastName,
    fullName: s.sFullName,
    birthDate: s.sBirthDate ? new Date(s.sBirthDate).toISOString().split("T")[0] : null,
    birthPlace: s.sBirthPlace,
    gender: s.sGender,
    classRoleId: s.sClassRoleId,
    permanentResidence: s.sPermanentResidence,
    isInClass: studentIsInClass(s),
    isSuspended: studentIsInClass(s) && Boolean(suspensionInfo(s)),
    suspension: studentIsInClass(s) ? suspensionInfo(s) : null,
    departure: s.leftClassDecisionId ? { decisionId: s.leftClassDecisionId, fromYear: s.leftClassFromYear,
      fromTerm: s.leftClassFromTerm, effectiveAt: s.leftClassEffectiveAt?.toISOString() || null } : null,
    classStudentId: s.sClassStudentId,
    className: classMeta?.className || s.sClassStudentId,
    classId: s.sClassStudentId,
    cohortCode: classMeta?.cohortCode || null,
    advisorName: classMeta?.advisorName ?? null,
    studyProgramId: s.sStudyProgramId,
    ...(includeAcademicWarnings ? {
      warningLevel,
      cumulativeGpa4: warningResult?.cumulativeGpa4 != null ? Number(warningResult.cumulativeGpa4) : null,
      debtCredits: warningResult?.debtCredits ?? null,
      warningInfo: warningResult ? {
        maxSeverity: warningResult.maxSeverity,
        reasonCount: warningResult.reasonCount,
        termGpa4: warningResult.termGpa4 != null ? Number(warningResult.termGpa4) : null,
        cumulativeGpa4: warningResult.cumulativeGpa4 != null ? Number(warningResult.cumulativeGpa4) : null,
        academicWarningDecisions: warningResult.academicWarningDecisions || 0,
        dataStatus: warningResult.dataStatus,
        presentationState: warningResult.presentationState,
      } : null,
    } : {}),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}
