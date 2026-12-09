-- Ẩn danh hóa dữ liệu sinh viên trên một DB BẢN SAO (phương án A).
--   - Thay MSSV, họ tên, ngày sinh (giữ năm), nơi sinh, email bằng giá trị giả.
--   - Xóa (đặt null) các trường nhân thân khác: CCCD, STK, SĐT, địa chỉ, cha mẹ, dân tộc...
--   - Giữ nguyên điểm số, GPA, điểm rèn luyện, cảnh báo.
--   - Đổi mã lớp CTKxx -> ITKxx (ví dụ CTK47A -> ITK47A).
--   - Làm sạch các bản sao trong source_data, curriculum_progress_assessments.detail, audit_events.
-- Không lưu bảng đối chiếu thật–giả (bảng tạm bị xóa khi COMMIT).
--
-- Chạy: psql -d academic360_demo -f scripts/anonymize_demo_db.sql
\set ON_ERROR_STOP on

BEGIN;

DO $$
BEGIN
  IF current_database() = 'academic360' THEN
    RAISE EXCEPTION 'Không chạy script ẩn danh trên DB thật academic360';
  END IF;
END $$;

-- Ghi đè các khóa trong p lên j, chỉ với khóa j đã có (giữ nguyên hình dạng JSON).
CREATE FUNCTION pg_temp.patch(j jsonb, p jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(j) = 'object'
    THEN j || COALESCE((SELECT jsonb_object_agg(k, v) FROM jsonb_each(p) e(k, v) WHERE j ? k), '{}')
    ELSE j END
$$;

SELECT setseed(0.2026);

CREATE TEMP TABLE fake ON COMMIT DROP AS
WITH l AS (
  SELECT
    ARRAY['Nguyễn','Trần','Lê','Phạm','Hoàng','Huỳnh','Phan','Vũ','Võ','Đặng','Bùi','Đỗ','Hồ','Ngô','Dương','Lý'] AS ho,
    ARRAY['Văn','Hữu','Minh','Quốc','Đức','Thanh','Công','Gia','Tuấn','Hoàng'] AS dem_nam,
    ARRAY['Thị','Ngọc','Thu','Thanh','Mỹ','Khánh','Bảo','Phương','Hoài','Diệu'] AS dem_nu,
    ARRAY['An','Bình','Cường','Dũng','Duy','Hải','Hiếu','Hoàng','Huy','Khang','Khoa','Kiên','Lâm','Long',
          'Minh','Nam','Nghĩa','Nhân','Phong','Phúc','Quang','Sơn','Tài','Thắng','Thành','Thịnh','Toàn',
          'Trung','Tú','Tuấn','Việt','Vinh'] AS ten_nam,
    ARRAY['Anh','Chi','Dung','Giang','Hà','Hạnh','Hằng','Hoa','Hương','Lan','Linh','Mai','My','Nga',
          'Ngân','Nhi','Oanh','Phương','Quyên','Thảo','Trang','Uyên','Vân','Vy','Yến'] AS ten_nu,
    ARRAY['Lâm Đồng','Khánh Hòa','Đắk Lắk','Gia Lai','Ninh Thuận','Bình Thuận','Phú Yên','Đắk Nông',
          'Quảng Ngãi','Bình Định','Kon Tum','Đồng Nai'] AS tinh
), r AS MATERIALIZED (
  -- Tạo số ngẫu nhiên riêng, tránh planner gộp các random() trùng biểu thức với khóa sắp xếp.
  SELECT id, student_id AS old_id,
    COALESCE(overview_data->>'Gender', detail_data->>'Genders') = 'Nữ' AS female,
    right(overview_data->>'BirthDay', 4) AS birth_year,
    random() AS r0, random() AS r1, random() AS r2, random() AS r3, random() AS r4, random() AS r5, random() AS r6
  FROM students
), s AS (
  SELECT r.*, row_number() OVER (PARTITION BY left(old_id, 2) ORDER BY r0) AS seq FROM r
), n AS (
  SELECT s.id, s.old_id, s.birth_year,
    -- Giữ 2 số đầu (năm vào học), số thứ 3 là 9 để không trùng MSSV thật.
    left(s.old_id, 2) || '9' || lpad(s.seq::text, length(s.old_id) - 3, '0') AS new_id,
    l.ho[1 + floor(s.r1 * cardinality(l.ho))::int] AS ho,
    CASE WHEN s.female THEN l.dem_nu[1 + floor(s.r2 * cardinality(l.dem_nu))::int]
         ELSE l.dem_nam[1 + floor(s.r2 * cardinality(l.dem_nam))::int] END AS dem,
    CASE WHEN s.female THEN l.ten_nu[1 + floor(s.r3 * cardinality(l.ten_nu))::int]
         ELSE l.ten_nam[1 + floor(s.r3 * cardinality(l.ten_nam))::int] END AS ten,
    lpad((1 + floor(s.r4 * 28))::int::text, 2, '0') || '/' ||
      lpad((1 + floor(s.r5 * 12))::int::text, 2, '0') || '/' || s.birth_year AS birthday,
    l.tinh[1 + floor(s.r6 * cardinality(l.tinh))::int] AS place
  FROM s CROSS JOIN l
)
SELECT id, old_id, new_id,
  ho || ' ' || dem || ' ' AS last_name,
  ten AS first_name,
  ho || ' ' || dem || ' ' || ten AS full_name,
  birthday, place
FROM n;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM fake f JOIN students s ON s.student_id = f.new_id) THEN
    RAISE EXCEPTION 'MSSV giả trùng với MSSV đang có';
  END IF;
END $$;

-- 1. Hồ sơ sinh viên
UPDATE students s SET
  student_id = f.new_id,
  overview_data = pg_temp.patch(s.overview_data, jsonb_build_object(
    'StudentID', f.new_id,
    'StudentName', '[' || f.new_id || '] ' || f.full_name,
    'StudentNameWithoutID', f.full_name,
    'FirstName', f.first_name,
    'LastName', f.last_name,
    'BirthDay', f.birthday,
    'BirthPlace', f.place,
    'PermanentResidence', f.place)),
  -- detail_data: giữ các trường đào tạo, thay trường định danh bằng giá trị giả, còn lại đặt null.
  detail_data = COALESCE((
    SELECT jsonb_object_agg(e.k, CASE
      WHEN e.v = 'null'::jsonb THEN e.v
      WHEN e.k = ANY (ARRAY[
        'CampusID','CampusName','ClassRoleName','ClassStudentID','ClassStudentName','CollegeID','CollegeName',
        'CountryID','CountryName','CourseID','CourseName','CourseTime','DepartmentID','DepartmentName',
        'EnrollTestingYear','EnrollYear','Gender','Genders','GraduateLevelID','GraduateLevelName','IsInClass',
        'OlogyID','OlogyName','OriginCourseID','OriginCourseName','OriginOlogyID','OriginOlogyName',
        'ParentOlogyName','StudentTypeID','StudentTypeName','StudyProgramID','StudyProgramName',
        'StudyStatusID','StudyStatusName','StudyTypeID','StudyTypeName','StudyYears','AttendedDate',
        'TestingOlogyID','TestingOlogyName','TestingOlogyMapping','TestingOlogyNameMapping'])
        THEN e.v
      WHEN x.fd ? e.k THEN x.fd -> e.k
      ELSE 'null'::jsonb END)
    FROM jsonb_each(s.detail_data) e(k, v)), '{}'),
  custom_student_phone = '',
  custom_parent_phone = '',
  custom_temporary_address = ''
FROM fake f
CROSS JOIN LATERAL (SELECT jsonb_build_object(
  'StudentID', f.new_id,
  'StudentName', f.full_name,
  'StudentNameWithID', '[' || f.new_id || '] ' || f.full_name,
  'FirstName', f.first_name,
  'LastName', f.last_name,
  'MiddleName', '',
  'Birthday', f.birthday,
  'BirthPlace', f.place,
  'Email', f.new_id || '@example.com') AS fd) x
WHERE f.id = s.id;

-- 2. Bản sao dữ liệu nguồn
UPDATE student_conduct_scores c SET source_data = pg_temp.patch(c.source_data, jsonb_build_object(
  'StudentID', f.new_id, 'FirstName', f.first_name, 'LastName', f.last_name,
  'BirthDay', f.birthday, 'UpdateStaff', NULL))
FROM fake f WHERE f.id = c.student_id;

UPDATE student_decisions d SET source_data = pg_temp.patch(d.source_data, jsonb_build_object(
  'StudentID', f.new_id, 'SignStaff', NULL, 'UpdateStaff', NULL))
FROM fake f WHERE f.id = d.student_id;

UPDATE student_tuition_exemptions t SET source_data = pg_temp.patch(t.source_data, jsonb_build_object(
  'StudentID', f.new_id))
FROM fake f WHERE f.id = t.student_id;

UPDATE curriculum_progress_assessments c SET detail = pg_temp.patch(c.detail, jsonb_build_object(
  'student_id', f.new_id, 'name', f.full_name))
FROM fake f WHERE f.id = c.student_id;

UPDATE student_notes SET content = 'Ghi chú mẫu (dữ liệu demo).';

-- 3. Nhật ký audit
UPDATE audit_events a SET
  before_data = pg_temp.patch(a.before_data, x.p),
  after_data = pg_temp.patch(a.after_data, x.p)
FROM students s
CROSS JOIN LATERAL (SELECT jsonb_build_object(
  'student_id', s.student_id,
  'name', s.overview_data->>'StudentNameWithoutID',
  'birthday', s.overview_data->>'BirthDay',
  'overview', s.overview_data,
  'detail', s.detail_data,
  'custom_student_phone', '',
  'custom_parent_phone', '',
  'custom_temporary_address', '') AS p) x
WHERE a.entity_type = 'student' AND a.entity_id = s.id;

UPDATE audit_events a SET
  before_data = pg_temp.patch(a.before_data, x.p),
  after_data = pg_temp.patch(a.after_data, x.p)
FROM fake f
CROSS JOIN LATERAL (SELECT jsonb_build_object('student_id', f.new_id, 'name', f.full_name) AS p) x
WHERE a.entity_type IN ('student_conduct_score', 'student_decision', 'student_tuition_exemption', 'student_note')
  AND COALESCE(a.after_data, a.before_data)->>'student_id' = f.old_id;

-- source_data trong audit: chép lại bản đã ẩn danh của dòng tương ứng.
UPDATE audit_events a SET
  before_data = pg_temp.patch(a.before_data, jsonb_build_object('source_data', c.source_data)),
  after_data = pg_temp.patch(a.after_data, jsonb_build_object('source_data', c.source_data))
FROM student_conduct_scores c WHERE a.entity_type = 'student_conduct_score' AND a.entity_id = c.id;

UPDATE audit_events a SET
  before_data = pg_temp.patch(a.before_data, jsonb_build_object('source_data', d.source_data)),
  after_data = pg_temp.patch(a.after_data, jsonb_build_object('source_data', d.source_data))
FROM student_decisions d WHERE a.entity_type = 'student_decision' AND a.entity_id = d.id;

UPDATE audit_events a SET
  before_data = pg_temp.patch(a.before_data, jsonb_build_object('source_data', t.source_data)),
  after_data = pg_temp.patch(a.after_data, jsonb_build_object('source_data', t.source_data))
FROM student_tuition_exemptions t WHERE a.entity_type = 'student_tuition_exemption' AND a.entity_id = t.id;

UPDATE audit_events a SET
  before_data = pg_temp.patch(a.before_data, jsonb_build_object('content', 'Ghi chú mẫu (dữ liệu demo).')),
  after_data = pg_temp.patch(a.after_data, jsonb_build_object('content', 'Ghi chú mẫu (dữ liệu demo).'))
WHERE a.entity_type = 'student_note';

-- Tên file báo cáo có dạng "Báo cáo ... - <MSSV> - <Họ tên>.<đuôi>": thay phần sau MSSV.
UPDATE audit_events a SET after_data = jsonb_set(jsonb_set(a.after_data,
    '{params,student_id}', to_jsonb(f.new_id)),
    '{file_name}', to_jsonb(regexp_replace(a.after_data->>'file_name',
      f.old_id || ' - .*?(\.[A-Za-z0-9]+)?$', f.new_id || ' - ' || f.full_name || '\1')))
FROM fake f
WHERE a.entity_type = 'report_export' AND a.after_data->'params'->>'student_id' = f.old_id;

-- 4. Mã lớp CTKxx -> ITKxx
UPDATE student_classes SET
  code = regexp_replace(code, '^CTK', 'ITK'),
  name = regexp_replace(name, '^CTK', 'ITK')
WHERE code ~ '^CTK';

UPDATE students SET
  overview_data = regexp_replace(overview_data::text, 'CTK(\d)', 'ITK\1', 'g')::jsonb,
  detail_data = regexp_replace(detail_data::text, 'CTK(\d)', 'ITK\1', 'g')::jsonb;

UPDATE student_conduct_scores SET
  class_code = regexp_replace(class_code, 'CTK(\d)', 'ITK\1', 'g'),
  source_data = regexp_replace(source_data::text, 'CTK(\d)', 'ITK\1', 'g')::jsonb
WHERE class_code ~ 'CTK\d' OR source_data::text ~ 'CTK\d';

UPDATE student_decisions SET source_data = regexp_replace(source_data::text, 'CTK(\d)', 'ITK\1', 'g')::jsonb
WHERE source_data::text ~ 'CTK\d';

UPDATE curriculum_progress_assessments SET detail = regexp_replace(detail::text, 'CTK(\d)', 'ITK\1', 'g')::jsonb
WHERE detail::text ~ 'CTK\d';

UPDATE audit_events SET
  before_data = regexp_replace(before_data::text, 'CTK(\d)', 'ITK\1', 'g')::jsonb,
  after_data = regexp_replace(after_data::text, 'CTK(\d)', 'ITK\1', 'g')::jsonb
WHERE before_data::text ~ 'CTK\d' OR after_data::text ~ 'CTK\d';

COMMIT;
