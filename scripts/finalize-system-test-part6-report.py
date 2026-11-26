"""Append Part6 once, retaining the entire Part1-5 report byte-for-byte."""
from pathlib import Path
import json,re,collections,hashlib,datetime

base=Path('docs/reports/evidence/part6')
report=Path('docs/reports/KET_QUA_KIEM_THU_HE_THONG.md')
original=(base/'report-parts1-5-preserved.md').read_bytes()
assert report.read_bytes()==original,'Report changed since entry; review before appending, never overwrite history.'
data=json.loads((base/'verified.json').read_text(encoding='utf8'))
assert data['totals']['fail']==0 and len(data['checks'])==17
quality=json.loads((base/'final-validation.json').read_text(encoding='utf8'))
plan=Path('docs/KE_HOACH_KIEM_THU_HE_THONG.md').read_text(encoding='utf8')
codes=['AT01','QT01']+[f'NV{i:02}' for i in range(1,13)]+[f'BI{i:02}' for i in range(1,8)]+[f'CN{i:02}' for i in range(1,21)]
names={}
for line in plan.splitlines():
    match=re.search(r'\b(AT01|QT01|NV\d{2}|BI\d{2}|CN\d{2})\s*[—–-]\s*([^|]+)',line)
    if match and match[1] not in names:names[match[1]]=re.sub(r'\*\*|\s*/\s*P\d.*','',match[2]).strip()
notes={
'AT01':'P0: vị trí lộ khóa đã ghi bằng fingerprint; chủ dịch vụ chưa xác nhận tính hợp lệ/biện pháp xử lý. Không thử khóa/thu hồi khóa.',
'QT01':'Chưa có ma trận phê duyệt phạm vi, phiên bản và hiệu lực chính sách của Trường; mã nguồn không thay căn cứ.',
'NV01':'Hồi quy API đạt: GPA null, tiêu chí GPA NOT_EVALUATED, tỷ lệ không đạt vẫn xét độc lập; UI/phê duyệt còn thiếu.',
'NV02':'Hồi quy API đạt: học lại chỉ hoàn thành 3 TC, chờ học lại chưa giải quyết nợ, chờ cải thiện giữ điểm đạt; UI còn thiếu.',
'NV03':'Hồi quy API đạt: CTĐT đích chỉ dùng công nhận đã xác minh, không dùng môn khác mã cùng tên; chờ xác nhận nghiệp vụ/UI.',
'NV04':'Hồi quy API đạt: nghỉ ở T2, trở lại T4, lịch sử T2 còn loại khỏi xét; UI/phê duyệt còn thiếu.',
'NV05':'Hồi quy API đạt: trước tiếp nhận ngoài phạm vi, đúng kỳ tiếp nhận có đăng ký; UI/phê duyệt còn thiếu.',
'NV06':'Hồi quy API đạt: VT chưa xác định khác VT nguồn đạt/trượt, không gán F/0; UI/phê duyệt còn thiếu.',
'NV07':'Hồi quy API đạt: 60 TC chọn ngưỡng năm2=1,4 trên fixture; chưa phê duyệt áp dụng khóa cũ/UI.',
'NV08':'Hồi quy API đạt: hai/ba kỳ chính, hè không cộng chuỗi, không tạo quyết định thôi học; còn phê duyệt/UI.',
'NV09':'Hồi quy API đạt: 150 TC với ngoại ngữ NOT_AVAILABLE/PASS/FAIL/PENDING giữ bốn trạng thái; còn phê duyệt/UI.',
'NV10':'FAIL lịch sử đã sửa nhánh văn bản thu hồi riêng và kiểm lại API; toàn ca BLOCKED vì lịch sử marker nguồn thiếu mốc/liên kết được duyệt và chưa có UI.',
'NV11':'Hồi quy API đạt: kết quả hè không sửa nghĩa vụ trước hè; phạm vi ảnh hưởng kỳ chính còn cần phê duyệt/UI.',
'NV12':'Hồi quy API đạt: cố vấn thuần A bị từ chối đọc/ghi B, hash bảng nghiệp vụ giữ nguyên; chưa kiểm URL trên UI.',
'BI01':'Ranh giới trình độ đã kiểm kỹ thuật phần3 và test cuối; phê duyệt ngưỡng/phạm vi và UI còn thiếu.',
'BI02':'Dưới/tại/trên GPA tích lũy đã kiểm kỹ thuật phần3; phê duyệt và UI còn thiếu.',
'BI03':'GPA kỳ đầu/kỳ sau đã kiểm kỹ thuật phần3; phê duyệt và UI còn thiếu.',
'BI04':'Nợ 23/24/25 TC đã kiểm kỹ thuật phần3; phê duyệt và UI còn thiếu.',
'BI05':'Tỷ lệ 9/20,10/20,11/20 và mẫu số0 đã kiểm kỹ thuật phần3; phê duyệt và UI còn thiếu.',
'BI06':'Các ranh giới tốt nghiệp và trạng thái chờ đã kiểm phần4/test cuối; bộ chuẩn áp dụng và UI chưa duyệt.',
'BI07':'Trước/tại/sau mốc ký/hiệu lực đã kiểm kỹ thuật phần3; hợp đồng hồi tố và UI chưa xác nhận.',
'CN01':'API auth đã kiểm phần5; chưa kiểm màn hình và chưa chốt yêu cầu vô hiệu access JWT ngay sau logout.',
'CN02':'Ma trận quyền–lớp–khoa–kỳ đã kiểm phần5, endpoint xuất lịch sử mới giữ phạm vi; UI còn thiếu.',
'CN03':'Hồ sơ/tìm/lọc/phân trang/CRUD đã kiểm API phần2; UI thực tế còn thiếu.',
'CN04':'Payload/chuỗi điểm/cờ/ngày/GPA nguồn đã kiểm kỹ thuật; chưa thay xác minh nguồn thật và UI.',
'CN05':'Định danh lượt học trống/nhập lặp/xung đột đã kiểm phần2/test cuối; UI/tích hợp nguồn thực còn giới hạn.',
'CN06':'CTĐT/kế hoạch khóa/phiên bản đã kiểm phần2/test cuối; nghiệp vụ từng CTĐT và UI chưa xác nhận.',
'CN07':'Môn khác mã/công nhận có phạm vi đã kiểm kỹ thuật; ma trận tương đương được duyệt và UI chưa có.',
'CN08':'GDTC/GDQP đạt/chờ/trượt/không xác minh/chuyển-miễn đã kiểm phần4; bộ chuẩn và UI chưa duyệt.',
'CN09':'Điều kiện tốt nghiệp bật, rèn luyện toàn khóa ngoài phạm vi đã kiểm phần4; phê duyệt/UI còn thiếu.',
'CN10':'Phạm vi theo dõi/đồng bộ quyết định đã kiểm phần3; nhánh NV10 sửa và hồi quy; mốc nguồn/UI còn chặn.',
'CN11':'Rèn luyện/miễn giảm đã kiểm API và DB phần2; chưa kiểm UI và hợp đồng nghiệp vụ nguồn thực.',
'CN12':'Lifecycle hỗ trợ/hoạt động/chuyển người đã kiểm phần5; UI và upload nếu được yêu cầu chưa kiểm.',
'CN13':'Mốc Asia/Bangkok và hai cập nhật qua API đã kiểm phần5; chưa chứng minh hai màn hình đồng thời.',
'CN14':'Đánh giá lại không tạo trùng/ghi đè lịch sử cố vấn đã kiểm phần5; UI còn thiếu.',
'CN15':'R1: dashboard/report/125 chi tiết/Excel/PDF cùng phạm vi khớp; chưa quan sát dashboard/danh sách/chi tiết trên UI.',
'CN16':'R1 hash/nguồn/quy tắc giữ nguyên sau R2; xuất R1 mới đạt API/BFF; mở/chọn/xuất đợt trên UI còn thiếu.',
'CN17':'Đạt hợp đồng tệp qua API thật:125 dòng Excel,125 MSSV PDF, tiếng Việt/đủ trường/lý do dài/phân trang/phạm vi quyền; đã render kiểm bố cục. Còn BLOCKED thao tác nút tải trình duyệt và bố cục thực tế Excel.',
'CN18':'Thư viện cache đã kiểm qua HTTP giả lập và unit; đổi lựa chọn/sang trang/refresh trên UI chưa thực hiện.',
'CN19':'8 kiểm tra client qua Postman/network đạt; chưa kiểm thông báo UI và toàn luồng chạy đánh giá khi phụ thuộc lỗi.',
'CN20':'Đã đo n/p50/p95/dung lượng; chưa có ngưỡng chấp nhận đã thống nhất, chưa PASS hiệu năng.'}
cases=[{'code':c,'name':names.get(c,c),'status':'BLOCKED','basis':notes[c]} for c in codes]
assert len(cases)==41 and len({x['code'] for x in cases})==41
counts={k:sum(x['status']==k for x in cases) for k in ['PASS','FAIL','BLOCKED','Chưa chạy','Không áp dụng']}
(base/'final-cases.json').write_text(json.dumps({'generatedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'counts':counts,'cases':cases,'technicalResultsAreNotFullCasePass':True},ensure_ascii=False,indent=2),encoding='utf8')
table='\n'.join(f"| {x['code']} — {x['name']} | {x['status']} | {x['basis']} |" for x in cases)
reg='\n'.join(f"| {x['caseId']} | Đạt kiểm tra API kỹ thuật | {x['name'].removeprefix('regression: ')} | BLOCKED: {notes[x['caseId']]} |" for x in data['checks'] if x['caseId'].startswith('NV'))
performance='\n'.join(f"| {x['name']} | {x['n']} | {x['p50']:.2f} | {x['p95']:.2f} | {min(x.get('bytes',[0]))}–{max(x.get('bytes',[0]))} |" for x in data['performance'])
append=f'''

## 13. PHẦN 6 — Báo cáo, lịch sử và hồi quy tổng thể (03/11/2026)

Đã hoàn tất phần có thể kiểm chứng trong phạm vi phần6. **Chưa đáp ứng nghiệm thu toàn hệ thống.** Kết quả tổng hợp hiện tại: **PASS0, FAIL0, BLOCKED41, Chưa chạy0, Không áp dụng0 /41 mã**. CN17 đã đạt kiểm tra hợp đồng tệp qua API và bố cục PDF được render; toàn ca vẫn BLOCKED vì chưa kiểm thao tác xuất trong trình duyệt và bố cục thực tế trong Excel. Các ca có yêu cầu màn hình vẫn BLOCKED. FAIL của NV10 ở phần3 được giữ nguyên trong lịch sử; trạng thái hiện tại chuyển BLOCKED sau sửa nhánh kỹ thuật, còn thiếu căn cứ đầy đủ cho biến thể marker nguồn và UI.

Không dùng 17 subcheck API,8 subcheck giả lập,491 unit pass hoặc smoke để thay cho PASS nghiệp vụ toàn ca. Phần1–5 phía trên giữ nguyên từng byte; bản sao ở [report-parts1-5-preserved.md](evidence/part6/report-parts1-5-preserved.md). Bảng13.6 là trạng thái hiện tại, thay cho các bảng ban đầu theo nghĩa cập nhật tiến độ, không xóa kết quả cũ.

### 13.1 Môi trường, phiên bản và bảo toàn dữ liệu

- HEAD: `b62d37ce61f886f6dd846087669b8ad0df5fdc7c` cộng các thay đổi chưa commit của người dùng và phần1–6. Node22.18.0, Next16.3.4, Prisma6.19.3, PostgreSQL18.3,22 migrations. Windows; thời gian ứng dụng/DB và báo cáo dùng `Asia/Bangkok` (UTC+07); timestamp JSON dùng ISO UTC.
- Frontend `http://127.0.0.1:3100`, backend `http://127.0.0.1:3101`, Webpack dev trong `.codex-qa/system-test/runtime`. Build production Webpack tách tại `build-runtime`; chưa chạy tải sản xuất hay triển khai.20 tệp nghiệp vụ thay đổi trong route/lib/component khớp bản được build: [build-source-match.json](evidence/part6/build-source-match.json).
- Chỉ DB `127.0.0.1:54832/sews_system_test`, data directory `.codex-qa/system-test/pgdata`, xác minh cả tên DB/cổng/đường dẫn vật lý trước thao tác ghi. Không dùng DATABASE_URL kế thừa của môi trường vận hành. Không gọi School API, không sửa dữ liệu vận hành trong phần6.
- Đầu phần6:248 sinh viên,17 tài khoản. Cuối:373 sinh viên,17 tài khoản; thêm125 sinh viên `TEST-P6-001..125`,100 lớp `TEST-P6-A`,25 lớp `TEST-P6-B`, khóa `TEST-P6`, CTĐT `TEST-P6-X`, hai môn bắt buộc3 TC. Dùng tài khoản thử có sẵn; không tạo mật khẩu/token mới trong báo cáo. `TEST-admin` đối chứng quản trị; `TEST-P5-REPLACEMENT` là cố vấn thuần lớp A, `TEST-P5-VIEWER` không có quyền xuất. Ma trận gốc ở12.2 và `evidence/part5/matrix-environment.json` vẫn áp dụng.
- Payload250 lượt học ở hai kỳ chính, GPA nguồn0,7; R2 đổi riêng kết quả kỳ2 của001 thành đạt/GPA3,0 và dùng draft policy khác. Payload trước ghi và oracle trước chạy: [verified-source-grades.json](evidence/part6/verified-source-grades.json), [verified-expected.json](evidence/part6/verified-expected.json), [verified-regression-expected.json](evidence/part6/verified-regression-expected.json). Đây là dữ liệu tổng hợp thử, không là căn cứ quy định của Trường.
- Snapshot riêng đầu/cuối: `.codex-qa/system-test/part6/entry.dump`, `verified.dump`. Đã thực sự restore snapshot cuối và so cả số dòng/hash nội dung56 bảng: [verified-before-restore-environment.json](evidence/part6/verified-before-restore-environment.json), [verified-after-restore-environment.json](evidence/part6/verified-after-restore-environment.json).124 tệp evidence phần1–5 không đổi. Không reset/reseed hay ghi đè dump phần cũ.

### 13.2 Kết quả CN15–CN20 theo từng tầng

| Mã | Trước / sau và bằng chứng đã thực thi | Giới hạn còn lại |
|---|---|---|
| CN15 | API cùng TEST-admin/kỳ2/khóa P6/CTĐT X:125 sinh viên,125 nguy cơ cao ở R1; dashboard `metrics.warningStudents.value` và report `counts.high` đều125. Đã tải hết2 trang API và đối chiếu125 chi tiết; Excel/PDF đủ125 MSSV. [verified.json](evidence/part6/verified.json). | Chưa có màn hình dashboard/danh sách/chi tiết thực. Không ép chỉ số đăng ký hiện tại, tiến độ, rèn luyện, trung vị GPA bằng số sinh viên nguy cơ. GPA mô tả dashboard tổng hợp từ GPA nguồn; không tự tính lại GPA cá nhân. |
| CN16 | R1 `{data['ids']['r1']}`; R2 `{data['ids']['r2']}`. Hash toàn run + results R1 trước/sau giống nhau; ruleResults R2 đổi có căn cứ mới. Đọc/xuất tốt nghiệp R1 giữ trạng thái. Trước sửa chưa có endpoint xuất warning R1 (404); sau sửa endpoint theo runId trả200 XLSX/PDF,125 dòng và GPA0,7/policy R1 sau R2; BFF trả200. [history-before.json](evidence/part6/history-before.json), [history-verified.json](evidence/part6/history-verified.json), [history-scope-verified.json](evidence/part6/history-scope-verified.json). | API báo cáo chung vẫn là kỳ/latest; xuất lịch sử dùng endpoint mới13.8. Chưa kiểm nối nút/chọn đợt/xuất R1 trên UI. |
| CN17 | **Đạt subcheck API/PDF, toàn ca BLOCKED.** Trước: font subset thiếu Latin/số, PDF hiện ô vuông; footer tạo thêm trang, dòng cố định cắt lý do/trường sau thứ6. Sau: Excel125 dòng duy nhất, tên tiếng Việt; PDF125 MSSV,21 trang, không trang chỉ có footer; mẫu dài1 trang giữ `TEST-P6-REASON-END` và trường cuối. PDF tốt nghiệp5 trang, PDF lịch sử42 trang không footer-only. Cố vấn ngoài khóa404, viewer403; cùng khóa P5 chỉ xuất đúng A1/A2, không có B. [verified-pdf-inspection.json](evidence/part6/verified-pdf-inspection.json). | Đã kiểm ảnh render toàn trang/tổng quan và nội dung; không nhận thao tác trình duyệt là đã chạy. Không suy rộng sang mọi bộ lọc/font/ngôn ngữ, mọi kích thước dữ liệu. |
| CN18 | Unit cache + HTTP thật tới giả lập Postman: khóa sinh viên/kỳ khác nhau độc lập; abort phản hồi cũ, đổi user xóa cache. [faults-client.json](evidence/part6/faults-client.json). | Đây là thư viện client, chưa là trạng thái render của React khi đổi nhanh, back/forward hoặc refresh. BLOCKED UI. |
| CN19 | 401/403/500, HTML không hợp lệ, socket đứt qua proxy502, mạng cổng đóng, timeout40ms so với delay400ms đều bị từ chối; lỗi không cache thành rỗng, lần sau phục hồi thành công.8/8 subcheck. [postman-simulation.ndjson](evidence/part6/postman-simulation.ndjson). | Không gọi School API thật; không chứng minh màn hình lỗi hoặc toàn workflow đánh giá khi phụ thuộc thật hỏng. Harness không có client DB hay request tạo đánh giá; không suy thành đã kiểm rollback backend cho mọi lỗi mạng. BLOCKED phần đó. |
| CN20 | Đã đo danh sách, report, dashboard, detail, XLSX/PDF và chạy đánh giá125 sinh viên; số liệu13.5. | Không thấy ngưỡng đã thống nhất trong kế hoạch/tóm tắt; BLOCKED nghiệm thu hiệu năng. |

Phạm vi tổng khác nhau được giữ rõ: danh sách sinh viên toàn hệ thống có372 bản ghi chưa xóa và trả tối đa100 mỗi trang; dashboard/report P6 là125 theo bộ lọc; số tiến độ/đăng ký hiện tại không đồng nhất với số nguy cơ tại mốc R1. Chỉ đối chiếu các đại lượng cùng định nghĩa. Mức HIGH_RISK/OFFICIAL run trong lưu trữ là kết quả phân tích của hệ thống; không thay quyết định cảnh báo/thôi học/tốt nghiệp có chữ ký.

### 13.3 Lỗi đã sửa, nguyên nhân, tệp và kiểm thử lại

| Lỗi / mã | Bằng chứng trước sửa | Nguyên nhân và tệp phần6 | Kết quả sau sửa |
|---|---|---|---|
| P6-PDF-01 / CN17, CN15, CN16, tốt nghiệp | [before-2-pdf-inspection.json](evidence/part6/before-2-pdf-inspection.json), PNG/PDF `before-2-*`: cảnh báo18 trang với9 trang nội dung +9 trang footer; mẫu dài mất hai sentinel; ký tự thường/số mất glyph. | `apps/backend/lib/services/export.ts`: font CSS Vietnamese subset không đủ glyph; footer806 ngoài bottom margin tự tạo trang; chỉ6 cột phụ và height19/ellipsis. Dùng TTF đầy đủ, giữ margin footer, đo chiều cao dòng, giữ dòng thường cùng trang, dòng thực sự dài được chảy trang và in mọi trường. `assets/fonts/` chứa hai TTF và SIL OFL1.1, nguồn/hash ở SOURCE.json. | PDF/Excel kiểm API thật, text và ảnh render; mẫu dài/đủ trường/không trang rác đạt. `pdf-export-regression.test.ts` kiểm footer1 trang và glyph Latin/Việt cùng font. Không bỏ/giảm kiểm tra để đạt. |
| P6-NV10-01 / NV10, CN10 | Phần3 `after-fix-1.json`: xác minh văn bản “Thu hồi quyết định” riêng trả422 REVOKED_DECISION. Lỗi cũ vẫn còn nguyên ở báo cáo phần3. | `academic-standing-rules.ts` phân biệt tiêu đề văn bản thu hồi với marker xóa/thu hồi trên bản gốc; không tự suy RETURNED. `academic-standing.ts` truyền tên quyết định vào kiểm tra; engine QD600 lênv26 trong `academic-warning-qd600-rules.ts`. | API verified RETURNED/T2 trả200; T1 vẫn excluded, T2 không excluded, số quyết định/điểm và nội dung gốc giữ nguyên. Test thêm trong `academic-standing.test.ts` gồm bản thu hồi chưa xác minh, đã xác minh, bản thu hồi cũng bị xóa và marker bản gốc. Còn BLOCKED nghiệp vụ/UI, không nhận mọi kiểu thu hồi đã xử lý. |
| P6-HISTORY-01 / CN16, CN17 | [history-before.json](evidence/part6/history-before.json): GET xuất theo runId trả404; export báo cáo chung chỉ chọn latest kỳ, không đủ chứng minh xuất R1. | Thêm route `academic-warnings/runs/[runId]/export/route.ts` và `warning-run-export.ts`: dùng policy/name/GPA/ruleResults đã lưu, không tính lại; kiểm cả report.export, academic_warning.read, quyền run/kỳ, lớp đã lưu và student scope hiện tại. `api-permissions.ts`, inventory `tests/fixtures/api-operations.json` đăng ký đúng endpoint mới. | XLSX/PDF R1 sau R2 giữ125 bản ghi/GPA0,7/policyR1; cố vấn cùng khóa chỉ A1/A2; ngoài khóa404, thiếu quyền403, BFF200. `warning-run-export.test.ts` kiểm bất biến/null không thành0/phạm vi rỗng; kiểm API thật trong history-scope-verified. |

Tệp kiểm chứng phần6: `apps/backend/scripts/verify-system-test-part6.ts`, `verify-system-test-part6-regression.ts`, `verify-system-test-part6-state.ts`, `apps/frontend/scripts/verify-system-test-part6-faults.ts`, `scripts/system-test-part6.cjs`, `system-test-part6-history.cjs`, `inspect-system-test-part6-pdf.py`; test mới được đăng ký trong static runner backend. Mock local ở `postman/mocks/sews-faults/`, simulation/context ở `postman/simulations/sews-part6/`. Đã dùng skill Postman api-engineer/api-testing/api-simulation và pdf; không publish workspace, không gửi thông điệp ra bên ngoài. Font từ [kho Noto chính thức](https://github.com/notofonts/noto-fonts/tree/main/hinted/ttf/NotoSans); không tải font lúc runtime.

Các lỗi đã sửa phần1–5, nguyên nhân và tệp giữ ở mục8–12 (policy/mốc, định danh lượt học, cờ nguồn, công nhận theo CTĐT, phân kỳ quyết định, tốt nghiệp theo cutoff, thu hồi phân công, lịch sử hỗ trợ…). Bộ unit cuối có các regression đó,12 tình huống được chạy lại như13.4. [final-change-inventory.json](evidence/part6/final-change-inventory.json) liệt kê toàn cây Git đang bẩn, bao gồm **thay đổi có sẵn của người dùng**, không nhận tất cả là tác giả phần6. Tệp `academic-debt-missing-data-analysis-2026-10-11.md`, tài liệu đầu vào và thay đổi phần trước được bảo toàn. `next-env.d.ts` chỉ khôi phục thay đổi do typegen tạo ra ở tệp vốn sạch lúc đầu.

Đính chính bộ kiểm thử, không che thành PASS ứng dụng: lần trước gửi nhầm PUT hồ sơ (405) đã sửa về PATCH hợp đồng và kiểm lại403/404 + DB; các lần `before-2`/`final-candidate`/`release`/`final` chưa tải trang2 report nên trường đếm detail125 không là bằng chứng125 request. Bằng chứng chốt **verified** đã tải đủ2 trang và thực hiện125 detail, tổng256 request. Nhãn đo danh sách ban đầu “125” được sửa thành100 bản ghi trang đầu trên372 bản ghi toàn hệ thống, vì classCode không phải bộ lọc của endpoint đó. Lần Postman disconnect trả502 qua proxy thay vì reject fetch ở tầng HTTP đã được phân biệt với lỗi mạng cổng đóng; cả hai phải qua kiểm từ chối phù hợp. Không thay kỳ vọng nghiệp vụ để hợp thức hóa các lỗi harness này.

### 13.4 Hồi quy12 tình huống bắt buộc

Oracle được ghi trước các lượt gọi mới trong `verified-regression-expected.json`; kết quả/giá trị/nguồn API và ID run lưu trong `verified.json`. P2 tạo completion mới cùng cutoff, P3 chạy warning enginev26 mới, P4 đọc đợt tốt nghiệp bất biến, P5 dùng cố vấn thuần đã nhận bàn giao. Bảng này phân biệt subcheck kỹ thuật đạt với kết quả toàn ca.

| Mã | Kỹ thuật đã chạy | Kết quả quan sát | Trạng thái toàn ca / việc còn thiếu |
|---|---|---|---|
{reg}

Không chạy lại các harness phần1–3 bằng cách nới guard hoặc reset dữ liệu: chúng còn guard cổng55432, khác cổng54832 hiện tại. Phần6 dùng runner có xác minh cluster vật lý. Các ca trước còn BLOCKED được đánh giá lại điều kiện: lỗi NV10 đã mở được nhánh xác minh; P0/chính sách/UI/ngưỡng hiệu năng chưa có điều kiện gỡ chặn. Không mặc định hoàn cảnh nghiệp vụ/trường rỗng là lỗi thiếu dữ liệu nguồn.

### 13.5 Tự động, API, tệp, UI và hiệu năng

- Unit toàn workspace: **492 test,491 pass,0 fail,1 skip**; backend434/433pass/1skip, frontend58/58. Skip do external SWE spec vắng, inventory nội bộ vẫn được kiểm; không tính skip là pass. [unit-tests.log](evidence/part6/unit-tests.log).
- Typecheck hai app PASS; lint exit0 với14 warning frontend có sẵn (không có error); build production Webpack backend/frontend PASS. Log chốt: [typecheck.log](evidence/part6/typecheck.log), [lint.log](evidence/part6/lint.log), [backend-build.log](evidence/part6/backend-build.log), [frontend-build.log](evidence/part6/frontend-build.log). [final-validation.json](evidence/part6/final-validation.json).
- API tích hợp thật: **17/17 subcheck,256 request** trong lượt verified; thêm xuất lịch sử/denial/BFF ở history-verified và history-scope-verified. DB trước/sau kiểm API lịch sử chỉ audit_logs/refresh_tokens thay đổi,53 bảng nghiệp vụ không đổi; từ chối NV12 cũng so hash53 bảng trong verified.56 bảng snapshot/restore sau cùng khớp toàn bộ.
- Smoke HTTP PASS session/dashboard/pagination/conduct/graduation/login shell/guard/proxy/origin/cookie. Default export smoke **SKIP**, không nhận đã chạy ở smoke; kiểm tệp xuất thật được chạy riêng phía trên. [smoke.txt](evidence/part6/smoke.txt). Đây không là browser screenshot hay production load.
- PDF: [verified-pdf-inspection.json](evidence/part6/verified-pdf-inspection.json), PDF/text/PNG `verified-*` và `history-verified-*`. Đã xem ảnh trang đầu/cuối và tổng quan toàn trang để kiểm không ô vuông, chồng/cắt nội dung hoặc footer thừa; giữ đủ125 ID và sentinel lý do dài. XLSX được mở bằng ExcelJS đối chiếu ô/dòng/Unicode, chưa kiểm giao diện desktop Excel/in giấy.
- UI ứng dụng **BLOCKED**: browser inventory rỗng, host unavailable; Chrome hiện New Tab nhưng cửa sổ minimized, API được hướng dẫn không có activate_window. [ui-blocker.json](evidence/part6/ui-blocker.json). Đã dừng UI và không dùng công nghệ khác vượt chặn. HTTP shell/BFF hoặc ảnh PDF không được ghi thành đã kiểm màn hình React.
- Postman simulation local3131 thực sự chạy,8/8 subcheck client, không publish hay dùng token thật. Đã dừng tiến trình thử bằng Ctrl+C; exit do dừng không là lỗi ứng dụng. Log và manifest giữ để chạy lại. Không coi mock là bằng chứng School API thật đang hoạt động.

Hiệu năng đo tuần tự trên dev loopback, có1 warm-up cho mỗi loại GET rồi đo; đợt đánh giá3 lần không warm-up riêng, nên p95 với n3 chỉ là max mẫu. p50/p95 theo nearest-rank, ms, thời gian đến khi đọc hết body. Không thử đồng thời, mạng WAN hoặc dung lượng vận hành; không có ngưỡng duyệt để PASS.

| Tác vụ / tập dữ liệu | n | p50 ms | p95 ms | Byte phản hồi min–max |
|---|---:|---:|---:|---:|
{performance}

`student-list-first-100-of-372`: API cap100, total372, không phải danh sách125 P6. `warning-report-125`: tổng125 nhưng trang API đo trả100; export nội bộ tải đủ125. Dashboard phạm vi125. Dung lượng byte đánh giá xem request POST trong verified; cột0 của dòng đánh giá nghĩa không tổng hợp byte ở mảng performance, không phải body rỗng. Không tự đặt SLA rồi kết luận hiệu năng đạt.

### 13.6 Danh sách cuối đủ41 mã ca

| Mã / tên ca | Trạng thái hiện tại | Căn cứ / giới hạn |
|---|---|---|
{table}

Tổng **PASS0 / FAIL0 / BLOCKED41 / Chưa chạy0 / Không áp dụng0 =41**; file kiểm đếm độc lập [final-cases.json](evidence/part6/final-cases.json). “Chưa chạy0” nghĩa không mã nào bị bỏ quên khỏi đánh giá trạng thái; các bước chưa thực hiện được ghi BLOCKED, không có nghĩa đã chạy đủ tất cả thao tác.

### 13.7 Lỗi/điều kiện còn mở và quy tắc cần xác nhận

1. **P0 AT01:** chủ dịch vụ phải xác nhận và xử lý vị trí công khai khóa theo fingerprint phần1; chưa có bằng chứng đóng. Không in/thử/đổi/thu hồi khóa thật trong phần6. Không nghiệm thu an toàn chỉ vì API thử dùng tài khoản TEST.
2. **QT01 và nghiệp vụ:** cần phê duyệt văn bản/phiên bản/phạm vi khóa–CTĐT/kỳ hiệu lực; ngưỡng năm học/GPA/nợ/tỷ lệ; hè–kỳ chính; học lại/cải thiện/môn tương đương/công nhận; bộ chuẩn TC học thuật, nhóm tự chọn, ngoại ngữ/GDTC/GDQP và điều kiện đầu ra. Fixture draft chỉ chứng minh tính toán theo đầu vào thử. Các căn cứ ký ở phần1 chưa thay phê duyệt phạm vi triển khai.
3. **NV10 còn giới hạn:** văn bản thu hồi riêng đã xác minh xử lý được; marker sửa đè trên nguồn chưa có mốc/liên kết/độ hồi tố được duyệt không đủ phục dựng trước/sau thu hồi. Cần hợp đồng dữ liệu quyết định hoặc metadata xác minh có mốc; không xóa quyết định/điểm hoặc đoán free text để PASS.
4. **UI/CN15,16,18,19 và các ca cũ:** phục hồi browser host/cửa sổ có thể quan sát. Thực thi đăng nhập đúng ma trận, đổi lựa chọn nhanh, lỗi/timeout/401/403 trên luồng màn hình, mở/export R1, và12 NV. API lịch sử mới đã có; nút/chọn đợt UI chưa được xác minh kết nối đến endpoint này. Chưa chứng minh toàn luồng đánh giá thật không báo thành công khi phụ thuộc lỗi.
5. **CN01:** access JWT sao chép vẫn có thể dùng đến hết hạn khoảng15 phút sau logout, còn refresh bị thu hồi/cookie bị xóa. Cần chốt thời gian vô hiệu access bắt buộc; nếu yêu cầu tức thì, bổ sung cơ chế phiên/thu hồi và kiểm lại. Không tuyên bố logout vô hiệu mọi access ngay lập tức.
6. **CN20:** chủ hệ thống chốt SLA theo tập dữ liệu, cấu hình, concurrency/mạng mục tiêu trước nghiệm thu; bổ sung số đo đại diện vận hành. Hiện chỉ có thống kê dev/synthetic.

Chưa phát hiện lỗi đọc/ghi ngoài quyền còn tái hiện trong endpoint/ma trận đã thử, gồm route xuất lịch sử mới; không suy rộng thành kiểm toàn bộ cấu hình. Chưa đủ điều kiện nghiệm thu P0, nghiệp vụ và UI bắt buộc; **không kết luận toàn hệ thống đạt hoặc sẵn sàng phát hành**.

### 13.8 Bàn giao môi trường và chạy lại

Đang giữ bộ cuối verified,373 sinh viên/17 tài khoản, DB54832, app3100/3101. Tất cả tài khoản và phân công phần5 vẫn còn; A bị thu hồi, dùng TEST-P5-REPLACEMENT. Snapshot cuối có kết quả xác minh thu hồi thử P3 và125 sinh viên P6. Không đưa private.json, dump DB hoặc log có cookie ra báo cáo dùng chung.

Lấy ID từ `evidence/part6/verified.json`; xuất R1 qua API **GET `/api/v1/academic-warnings/runs/{{runId}}/export?format=xlsx|pdf`**, dùng phiên đăng nhập đã có quyền. Endpoint chỉ xuất dữ liệu đã lưu trong phạm vi hiện tại cho phép; không dùng query `runId` trên báo cáo chung để tưởng đang xem lịch sử. Cấu hình/nguồn/engine và source hash nằm trong run; PDF lịch sử có ID kỳ bất biến và tên policy đã lưu.

```powershell
# Xác minh và dùng bộ cuối; mỗi runner tự chặn nhầm DB/cluster.
node scripts/system-test-env.cjs check
node scripts/system-test-part6.cjs restore-final verified
node scripts/system-test-env.cjs sync
node scripts/system-test-env.cjs smoke

# Chạy lại phần6 từ entry chỉ trên DB thử; giữ mọi evidence cũ, chọn nhãn mới.
node scripts/system-test-part6.cjs restore entry
node scripts/system-test-part6.cjs run rerun-20261103-01
$env:PART6_FIXTURE_LABEL='rerun-20261103-01'
node scripts/system-test-part6-history.cjs scope-rerun-20261103-01
python scripts/inspect-system-test-part6-pdf.py rerun-20261103-01 --assert
node scripts/system-test-part6.cjs unit
node scripts/system-test-part6.cjs quality
node scripts/system-test-env.cjs build
# Sau khi cần bàn giao lại đúng bộ đang báo cáo:
node scripts/system-test-part6.cjs restore-final verified

# Giả lập kỹ thuật ở terminal riêng; hoàn toàn local, dừng Ctrl+C sau kiểm.
postman simulation run postman/simulations/sews-part6/sews-part6.sim.yaml --port 3131 --no-history --output ndjson
# Terminal thứ hai:
node --require ./scripts/node-platform-shim.cjs --import tsx apps/frontend/scripts/verify-system-test-part6-faults.ts
```

`run` tạo dữ liệu/kết quả thử nên phải restore entry trước khi replay; label đã có bị từ chối để giữ lịch sử. Chọn nhãn riêng cho snapshot/inspect, không ghi đè snapshot verified. Python/PyMuPDF/Pillow chỉ phục vụ QA render, runtime PDF không phụ thuộc Python. Không dùng reset/seed cũ hoặc nới guard cổng tùy tiện. Build và smoke đã chạy; chưa commit, push hoặc triển khai. Phần6 dừng tại kết quả thực tế và các chặn trên, không chuyển sang phần khác.
'''
report.write_bytes(original+append.encode('utf8'))
print(json.dumps({'cases':len(cases),'counts':counts,'reportPrefixPreserved':report.read_bytes().startswith(original)},ensure_ascii=True))
