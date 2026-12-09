import { Card, Descriptions, Typography } from "antd";
import type { Student } from "./api";

export const contactFields = [
  { name: "custom_student_phone", label: "Số điện thoại sinh viên" },
  { name: "custom_temporary_address", label: "Địa chỉ tạm trú" },
  { name: "custom_parent_phone", label: "Số điện thoại phụ huynh" },
] as const;
const labels: Record<string, string> = {
  StudentID: "Mã sinh viên",
  StudentName: "Họ tên nguồn",
  StudentNameWithoutID: "Họ tên",
  FirstName: "Tên",
  LastName: "Họ và tên đệm",
  MiddleName: "Tên đệm",
  ClassStudentID: "Mã lớp",
  BirthDay: "Ngày sinh",
  Birthday: "Ngày sinh",
  BirthPlace: "Nơi sinh",
  Gender: "Giới tính nguồn",
  Genders: "Giới tính",
  IsInClass: "Đang trong lớp",
  StudyProgramID: "Mã CTĐT",
  StudyProgramName: "Tên CTĐT nguồn",
  ClassRoleID: "Mã vai trò lớp",
  ClassRoleName: "Vai trò lớp",
  PermanentResidence: "Thường trú",
  MobilePhone: "Điện thoại di động nguồn",
  ContactPhone: "Điện thoại liên hệ nguồn",
  ContactPersonPhone: "Điện thoại người liên hệ nguồn",
  ContactAddress: "Địa chỉ liên hệ nguồn",
  FatherName: "Họ tên cha",
  MotherName: "Họ tên mẹ",
  Email: "Email",
  Email_2: "Email khác",
  StudyStatusName: "Tình trạng học tập",
  CourseName: "Khóa",
  IDCard: "Số giấy tờ định danh",
};

const display = (value: unknown) =>
  value === null || value === undefined || value === ""
    ? "—"
    : typeof value === "boolean"
      ? value
        ? "Có"
        : "Không"
      : String(value);

export function SourceData({ data }: { data?: Record<string, unknown> }) {
  return data && Object.keys(data).length ? (
    <Descriptions
      bordered
      column={1}
      size="small"
      items={Object.entries(data).map(([key, value]) => ({
        key,
        label: labels[key] ?? key,
        children: display(value),
      }))}
    />
  ) : (
    <Typography.Text>Chưa nhập nguồn này.</Typography.Text>
  );
}

// Main source attributes by the groups of SPEC 02 §3.2; each row lists the export fields to try,
// S2 before S1. Attributes without a documented meaning stay in the source data tab.
const profileGroups: { title: string; rows: [string, ...string[]][] }[] = [
  {
    title: "Nhân thân",
    rows: [
      ["Ngày sinh", "Birthday", "BirthDay"],
      ["Nơi sinh", "BirthPlace"],
      ["Giới tính", "Genders", "Gender"],
      ["Dân tộc", "EthnicName"],
      ["Tôn giáo", "ReligionName"],
      ["Quốc tịch", "CountryName"],
      ["Số giấy tờ định danh", "IDCard"],
      ["Ngày cấp", "IssueDateIDCard"],
      ["Nơi cấp", "IssuePlaceIDCard"],
    ],
  },
  {
    title: "Cư trú và liên hệ nguồn",
    rows: [
      ["Thường trú", "PermanentResidence"],
      ["Tạm trú nguồn", "DchiTTru"],
      ["Tỉnh/thành", "ProvinceName"],
      ["Quận/huyện", "DistrictName"],
      ["Điện thoại di động nguồn", "MobilePhone"],
      ["Điện thoại nhà", "HomePhone"],
      ["Email", "Email"],
      ["Email khác", "Email_2"],
      ["Địa chỉ liên hệ nguồn", "ContactAddress"],
      ["Điện thoại liên hệ nguồn", "ContactPhone"],
      ["Người liên hệ", "ContactPersonName"],
      ["Điện thoại người liên hệ nguồn", "ContactPersonPhone"],
    ],
  },
  {
    title: "Gia đình",
    rows: [
      ["Họ tên cha", "FatherName"],
      ["Năm sinh cha", "FatherBirthday"],
      ["Nghề nghiệp cha", "FatherOccupation"],
      ["Họ tên mẹ", "MotherName"],
      ["Năm sinh mẹ", "MotherBirthday"],
      ["Nghề nghiệp mẹ", "MotherOccupation"],
      ["Thành phần gia đình", "FamilyPartName"],
    ],
  },
  {
    title: "Tuyển sinh",
    rows: [
      ["Năm thi", "EnrollTestingYear"],
      ["Nguyện vọng", "EnrollAspirationName"],
      ["Diện ưu tiên", "PriorityName"],
      ["Khu vực", "AreaName"],
    ],
  },
  {
    title: "Đào tạo",
    rows: [
      ["Trình độ", "GraduateLevelName"],
      ["Khóa", "CourseName"],
      ["Khoa", "DepartmentName"],
      ["Ngành", "OlogyName"],
      ["Lớp", "ClassStudentName", "ClassStudentID"],
      ["Vai trò lớp", "ClassRoleName"],
      ["Cơ sở", "CampusName"],
      ["Thời gian học", "CourseTime"],
      ["CTĐT nguồn", "StudyProgramName", "StudyProgramID"],
      ["Tình trạng học tập nguồn", "StudyStatusName"],
    ],
  },
  {
    title: "Đoàn thể",
    rows: [
      ["Ngày vào Đoàn", "NgayVaoDoan"],
      ["Ngày vào Đảng", "NgayVaoDang"],
    ],
  },
];

function sourceValue(student: Student, keys: string[]) {
  for (const source of [student.detail, student.overview]) {
    for (const key of keys) {
      const value = source?.[key];
      if (value !== undefined && value !== null && String(value).trim() !== "") return value;
    }
  }
  return null;
}

export function StudentProfileInfo({ student }: { student: Student }) {
  return (
    <div className="student-profile-groups">
      {profileGroups.map((group) => (
        <Card key={group.title} size="small" title={group.title}>
          <Descriptions
            column={1}
            size="small"
            items={group.rows.map(([label, ...keys]) => ({
              key: label,
              label,
              children: display(sourceValue(student, keys)),
            }))}
          />
        </Card>
      ))}
      <Typography.Text type="secondary">
        Giá trị lấy từ nguồn chi tiết (S2), thiếu thì từ nguồn tổng quan (S1). Các thuộc tính khác xem tại tab Dữ liệu nguồn.
      </Typography.Text>
    </div>
  );
}
