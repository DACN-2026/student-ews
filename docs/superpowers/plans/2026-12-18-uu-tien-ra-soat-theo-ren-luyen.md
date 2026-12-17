# Điểm rèn luyện hỗ trợ Cảnh báo học tập — Kế hoạch sửa đổi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Mục tiêu:** Bỏ trang "Cảnh báo rèn luyện" riêng. Trang "Cảnh báo học tập" hiện điểm rèn luyện và gắn nhãn "Ưu tiên rà soát" theo hướng dẫn của thầy Hiếu.

**Kiến trúc:** Hoàn tác commit `5be48b0` (PR #19) và xóa 4 bảng của nó bằng một migration mới. Cờ ưu tiên được tính lúc đọc qua một view, nên không cần chạy lại đánh giá.

**Công nghệ:** Go, sqlc 1.31.1, goose, PostgreSQL; React, antd, react-query, zod, vitest.

## Quy tắc

Mức cảnh báo chỉ do dữ liệu học tập quyết định. Ngưỡng rèn luyện là **dưới 65**, áp dụng mọi năm học.

| Mức học tập | Điểm rèn luyện | Hệ thống làm gì |
|---|---|---|
| An toàn | Dưới 65 | Chỉ hiện điểm |
| Theo dõi, Chú ý | Dưới 65 | Nhãn "Ưu tiên rà soát", xếp lên đầu nhóm chưa tới mức Nguy cơ (đổi ngày 18/12 theo yêu cầu người dùng) |
| Nguy cơ, Vi phạm | Dưới 65 | Hiện điểm, mức và trạng thái giữ nguyên |
| Bất kỳ | Chưa có | Ghi "Chưa có điểm rèn luyện", không có nhãn |

### Ba điểm tự quyết, cần người dùng kiểm

1. **Kỳ chưa có điểm rèn luyện thì lấy kỳ gần nhất trước đó.** Ví dụ đợt đầu kỳ HK01 2026-2027 dùng điểm HK02 2025-2026, và giao diện ghi rõ kỳ lấy điểm. Nếu chỉ lấy đúng kỳ thì cả 599 sinh viên của HK01 2026-2027 đều "Chưa có điểm".
2. **Sinh viên "Theo dõi" có nhãn được tính là "Chờ xem xét"** (hiện nay mức này không cần xem xét). HK02 2025-2026 có 12 sinh viên như vậy.
3. **"Chưa đủ dữ liệu"** (chưa có mức): chỉ hiện điểm, không gắn nhãn. Mọi sinh viên Nguy cơ, Vi phạm ghi nhãn "Cần xử lý ngay" ở cột "Việc cần làm" (người dùng yêu cầu ngày 18/12; chỉ hiển thị, không đổi thứ tự).

## Ràng buộc chung

- Nhánh mới `feat/uu-tien-ra-soat-ren-luyen` từ `origin/main` mới nhất. Một nhánh, một PR, gộp bằng Squash and merge.
- Tác giả và người commit là `Cookie1109 <2312708@dlu.edu.vn>`, không thêm dòng ghi công của Claude.
- Làm từng phần: xong một phần thì kiểm tra, báo và chờ. Đẩy lên GitHub chỉ khi người dùng đã xem ứng dụng chạy và đồng ý.
- Chạy migration lên `academic360_api` phải được người dùng đồng ý trước.
- Không sửa, xóa điểm rèn luyện. Mức, chỉ số và trạng thái xem xét đã lưu không đổi.
- Điểm xét là `source_data.LastScore` khi là số.
- Không đổi trang Tổng quan, trang lớp, báo cáo và file Word (ngoại lệ, người dùng yêu cầu ngày 18/12: cột "Xem xét" trong file Word của sinh viên ghi giống trên web). Trang lớp vẫn xếp rèn luyện dưới 50 vào "cần nhắc nhở".
- Repo công khai: không đưa dữ liệu sinh viên thật vào mã, kiểm thử, commit hay mô tả PR.

## Review Focus

1. Điểm đúng 65: không có nhãn.
2. Kỳ mới nhập điểm một số lớp: lớp chưa nhập ghi "Chưa có điểm rèn luyện", không mượn điểm kỳ cũ.
3. Sinh viên mới nhập học không có điểm kỳ được mượn: "Chưa có điểm rèn luyện".
4. Sinh viên "Theo dõi" có nhãn phải lưu được xem xét cả ở danh sách lẫn hồ sơ.
5. Cố vấn chỉ thấy lớp được phân công, như hiện nay.

---

### Task 1: Gỡ Cảnh báo rèn luyện riêng

**Files:**
- Revert: toàn bộ `5be48b0` (50 tệp)
- Giữ lại: `apps/db/migrations/00040_conduct_warnings.sql`; 3 nhãn `conduct_warning_*` trong `apps/frontend/src/features/access/auditLabels.ts` (nhật ký thao tác đã có bản ghi)
- Create: `apps/db/migrations/00041_drop_conduct_warnings.sql`

- [ ] **Bước 1:** Tạo nhánh từ `origin/main`, chạy `git revert --no-commit 5be48b0`, rồi khôi phục migration 00040 và 3 nhãn nhật ký.
- [ ] **Bước 2:** Viết 00041. Up: xóa 4 bảng theo thứ tự assessments, runs, criteria, criteria_sets. Down: chép phần Up của 00040.
- [ ] **Bước 3:** Trên cơ sở dữ liệu thử, chạy `up`, `down` một bước, rồi `up` lại. Expected: cả ba đạt, cuối cùng không còn bảng `conduct_warning_%`.
- [ ] **Bước 4:** `git diff ce5dd29 --stat`. Expected: chỉ có 00040, 00041, `auditLabels.ts` và tệp kế hoạch này.
- [ ] **Bước 5:** `gofmt`, `go vet ./...`, `sqlc diff`, `go test ./...` (có biến DSN thử); `tsc --noEmit`, `eslint .`, `vitest run`, `vite build`. Expected: chỉ còn 27 bài Go trượt sẵn do thiếu tệp mẫu.
- [ ] **Bước 6:** Commit `feat(canh-bao): gỡ trang cảnh báo rèn luyện riêng`.

### Task 2: Máy chủ trả điểm rèn luyện và cờ ưu tiên

**Files:**
- Create: `apps/db/migrations/00042_academic_warning_conduct_view.sql`
- Modify: `apps/db/schema/schema.sql`, `apps/db/queries/academic_warnings.sql`, `apps/backend/internal/database/dbgen/` (sinh lại), `apps/backend/internal/academicwarning/service.go`, `history.go`, `apps/backend/internal/httpapi/academic_warnings.go`, `apps/backend/api/openapi.yaml`
- Test: `apps/backend/internal/academicwarning/conduct_priority_test.go`

**Interfaces — Produces:**
- `ResultItem` và mỗi học kỳ trong lịch sử thêm: `conduct_score: number|null`, `conduct_term: {term_code, year_code}|null`, `review_priority: boolean`.
- `GET /academic-warnings/assessments?priority=1` chỉ trả sinh viên có nhãn; `ResultFilter.Priority string`.

- [ ] **Bước 1:** Viết kiểm thử trượt `TestConductPriority`:
  - (mức 1, 64) và (mức 2, 64) có cờ; (mức 1, 65), (mức 0, 40), (mức 4, 40), (không mức, 40), (mức 2, chưa có điểm) không có cờ.
  - Trong cùng mức 2, sinh viên có cờ đứng trước dù chỉ số thấp hơn.
  - `review_status=PENDING` gồm sinh viên mức 1 có cờ, không gồm mức 1 không cờ.
  - `priority=1` chỉ trả sinh viên có cờ, `total_count` khớp.
  - Kỳ không có điểm nào lấy kỳ gần nhất trước đó và `conduct_term` ghi kỳ ấy.
  - Kỳ đã có điểm một phần: sinh viên chưa có điểm không mượn kỳ cũ.
  - Lịch sử của một sinh viên trả cùng ba trường.
- [ ] **Bước 2:** Chạy bài kiểm thử. Expected: FAIL vì chưa có các trường.
- [ ] **Bước 3:** Tạo view, chỗ duy nhất chứa ngưỡng 65 (Down: `DROP VIEW`):

```sql
CREATE VIEW academic_warning_conduct AS
SELECT a.id AS assessment_id, s.term_id AS conduct_term_id,
    (c.source_data->>'LastScore')::numeric AS score,
    coalesce(a.level IN (1, 2) AND (c.source_data->>'LastScore')::numeric < 65, false) AS review_priority
FROM academic_warning_assessments a
JOIN academic_terms t ON t.id = a.academic_term_id
JOIN academic_years y ON y.id = t.academic_year_id
-- The latest term up to the assessed one that has any conduct score.
LEFT JOIN LATERAL (
    SELECT t2.id AS term_id FROM academic_terms t2
    JOIN academic_years y2 ON y2.id = t2.academic_year_id
    WHERE y2.code || '/' || t2.code <= y.code || '/' || t.code
    AND EXISTS (SELECT 1 FROM student_conduct_scores x
        WHERE x.academic_term_id = t2.id AND jsonb_typeof(x.source_data->'LastScore') = 'number')
    ORDER BY y2.code DESC, t2.code DESC LIMIT 1
) s ON true
LEFT JOIN student_conduct_scores c ON c.student_id = a.student_id AND c.academic_term_id = s.term_id
    AND jsonb_typeof(c.source_data->'LastScore') = 'number';
```

- [ ] **Bước 4:** Nối view vào `ListAcademicWarningAssessments`, `CountAcademicWarningAssessments`, `StudentAcademicWarningHistory`. Thứ tự: `level DESC`, `review_priority DESC`, rồi như cũ. Điều kiện `PENDING` thêm `OR review_priority`. Sinh lại sqlc, cập nhật service, handler, openapi.
- [ ] **Bước 5:** Chạy lại bài kiểm thử và cả bộ như Task 1, bước 5. Expected: PASS, không thêm bài trượt.
- [ ] **Bước 6:** Commit `feat(canh-bao): trả điểm rèn luyện và cờ ưu tiên rà soát`.

### Task 3: Giao diện Cảnh báo học tập

**Files:**
- Modify: `apps/frontend/src/features/warnings/api.ts`, `AcademicWarningsPage.tsx`, `ReviewTag.tsx`, `ReviewModal.tsx`, `StudentWarningHistory.tsx`
- Test: `apps/frontend/src/features/warnings/AcademicWarnings.test.tsx`

**Interfaces — Consumes:** ba trường và tham số `priority` của Task 2. `needsReview` đổi thành `needsReview(row: { level: number | null; review_priority: boolean })`.

- [ ] **Bước 1:** Viết kiểm thử trượt:
  - Cột "Rèn luyện" sau "Chỉ số": điểm, hoặc "Chưa có điểm rèn luyện".
  - Nhãn "Ưu tiên rà soát" cạnh điểm khi `review_priority`.
  - Điểm mượn kỳ khác: đầu cột có chú thích ghi kỳ lấy điểm.
  - Bộ lọc "Rèn luyện" có lựa chọn "Ưu tiên rà soát", gửi `priority=1`; "Xóa lọc" bỏ được.
  - Sinh viên "Theo dõi" có cờ: cột "Xem xét" ghi "Chờ xem xét", hộp chi tiết có "Lưu xem xét" và dòng "Điểm rèn luyện".
- [ ] **Bước 2:** Chạy `vitest run AcademicWarnings`. Expected: FAIL.
- [ ] **Bước 3:** Cài đặt, dùng sẵn kiểu cột, bộ lọc và thẻ của trang.
- [ ] **Bước 4:** Chạy `tsc --noEmit`, `eslint .`, `vitest run`, `vite build`. Expected: đạt.
- [ ] **Bước 5:** Commit `feat(canh-bao): hiện điểm rèn luyện trên cảnh báo học tập`.

### Task 4: Cập nhật cơ sở dữ liệu, chạy thử, đưa lên

- [ ] **Bước 1:** Hỏi người dùng trước khi chạy 00041 và 00042 lên `academic360_api`. 00041 xóa 2 lần chạy và kết quả rèn luyện của 599 sinh viên.
- [ ] **Bước 2:** Sao lưu 4 bảng bằng `pg_dump` ra tệp ngoài kho (có dữ liệu sinh viên), rồi chạy migration.
- [ ] **Bước 3:** Khởi động lại API và web, người dùng xem. Expected ở HK02 2025-2026: lọc "Ưu tiên rà soát" ra 28 sinh viên; menu không còn "Cảnh báo rèn luyện".
- [ ] **Bước 4:** Một lượt rà soát cả nhánh bằng agent riêng, sửa lỗi nghiêm trọng nếu có.
- [ ] **Bước 5:** Khi người dùng đồng ý: đẩy nhánh, mở PR, chờ đồng ý gộp.

## Chỉnh sau khi xem trên trang (18/12)

Người dùng yêu cầu thêm sau khi dùng thử; phần này thay cho mô tả giao diện ở Task 3 khi hai bên khác nhau.

- Hai nhãn "Cần xử lý ngay", "Ưu tiên rà soát" nằm chung cột "Việc cần làm"; cột "Rèn luyện" chỉ hiện điểm.
- Điểm của dòng được ưu tiên tô đậm cùng màu nhãn; rê chuột vào nhãn thấy điểm và ngưỡng.
- Đổi tên cột "Chỉ số" thành "Mức rủi ro", "Mức" thành "Mức cảnh báo" (cả hồ sơ và file Word).
- Ghi chú khi xem xét hiện cùng "Ghi chú nội bộ", có liên kết mở đúng cửa sổ xem xét của học kỳ đó.
- Ghi chú sửa ngay tại chỗ; bấm ra ngoài cửa sổ không làm mất chữ đang gõ.
