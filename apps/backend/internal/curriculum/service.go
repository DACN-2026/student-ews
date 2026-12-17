package curriculum

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct{ pool *pgxpool.Pool }

func NewService(pool *pgxpool.Pool) *Service { return &Service{pool: pool} }

type Error struct {
	Status        int
	Code, Message string
}

func (e *Error) Error() string     { return e.Message }
func invalid(message string) error { return &Error{400, "invalid_curriculum", message} }
func conflict() error {
	return &Error{409, "revision_conflict", "Dữ liệu đã thay đổi. Vui lòng tải lại và xem trước."}
}
func id(v int64) pgtype.Int8 { return pgtype.Int8{Int64: v, Valid: v > 0} }

type Request struct {
	Kind             string          `json:"kind"`
	PartOnly         bool            `json:"part_only"`
	Track            string          `json:"track"`
	Raw              json.RawMessage `json:"source"`
	SourceText       string          `json:"source_text,omitempty"`
	MajorID          int64           `json:"major_id"`
	CohortID         int64           `json:"cohort_id"`
	SpecializationID int64           `json:"specialization_id"`
	FrameworkID      int64           `json:"framework_id"`
	BaseID           int64           `json:"base_id"`
	// Clone copies the common part BaseID into a specialized applied curriculum again (SPEC 18).
	Clone              bool   `json:"clone"`
	AcademicTermID     int64  `json:"academic_term_id"`
	TargetID           int64  `json:"target_id"`
	ExpectedRevision   int32  `json:"expected_revision"`
	Token              string `json:"preview_token"`
	Key                string `json:"idempotency_key"`
	termYear, termCode string
}
type Preview struct {
	Document  Document `json:"document"`
	Issues    []Issue  `json:"issues"`
	Totals    Totals   `json:"totals"`
	Token     string   `json:"preview_token"`
	CanCommit bool     `json:"can_commit"`
}
type VersionView struct {
	db.CurriculumVersion
	Document json.RawMessage `json:"document"`
	Snapshot json.RawMessage `json:"snapshot"`
}

func versionView(v db.CurriculumVersion) VersionView {
	return VersionView{CurriculumVersion: v, Document: json.RawMessage(v.Document), Snapshot: json.RawMessage(v.Snapshot)}
}

type Detail struct {
	PlanMatches []PlanMatch            `json:"plan_matches"`
	Version     VersionView            `json:"version"`
	Document    Document               `json:"document"`
	Issues      []Issue                `json:"issues"`
	Totals      Totals                 `json:"totals"`
	Mappings    []db.CurriculumMapping `json:"mappings"`
}

func document(row db.CurriculumVersion) (Document, error) {
	var d Document
	err := json.Unmarshal(row.Document, &d)
	if d.Summaries == nil {
		d.Summaries = []SemesterSummary{}
	}
	return d, err
}
func (s *Service) List(ctx context.Context, kind string, page, size int32) (any, error) {
	q := db.New(s.pool)
	rows, err := q.ListCurriculumVersions(ctx, db.ListCurriculumVersionsParams{Kind: kind, PageLimit: size, PageOffset: (page - 1) * size})
	if err != nil {
		return nil, err
	}
	total, err := q.CountCurriculumVersions(ctx, kind)
	if rows == nil {
		rows = []db.CurriculumVersion{}
	}
	views := make([]VersionView, 0, len(rows))
	for _, v := range rows {
		views = append(views, versionView(v))
	}
	return map[string]any{"items": views, "pagination": map[string]any{"page": page, "page_size": size, "total_count": total}}, err
}
func load(ctx context.Context, q *db.Queries, versionID int64) (db.CurriculumVersion, Document, error) {
	v, err := q.GetCurriculumVersion(ctx, versionID)
	if errors.Is(err, pgx.ErrNoRows) {
		return v, Document{}, &Error{404, "not_found", "Không tìm thấy phiên bản."}
	}
	if err != nil {
		return v, Document{}, err
	}
	d, err := document(v)
	return v, d, err
}
func (s *Service) Get(ctx context.Context, versionID int64) (Detail, error) {
	return detail(ctx, db.New(s.pool), versionID)
}

// Coverage is the dashboard of an applied curriculum: how its rows are reconciled and how they cover
// the framework (SPEC 17). Only the curriculum's own rows are read, a clone included (SPEC 18).
func (s *Service) Coverage(ctx context.Context, versionID int64) (CoverageReport, error) {
	q := db.New(s.pool)
	v, d, err := load(ctx, q, versionID)
	if err != nil {
		return CoverageReport{}, err
	}
	if d.Kind != "APPLIED" {
		return CoverageReport{}, &Error{422, "not_applied", "Chỉ CTĐT áp dụng có tổng quan đối soát."}
	}
	mappings, err := q.ListCurriculumMappings(ctx, v.ID)
	if err != nil {
		return CoverageReport{}, err
	}
	if !v.FrameworkID.Valid {
		report := BuildCoverage(Document{}, nil, "", d, mappings)
		report.Status = ProgramNoFramework
		return report, nil
	}
	framework, frameworkDocument, err := load(ctx, q, v.FrameworkID.Int64)
	if err != nil {
		return CoverageReport{}, err
	}
	targets, err := q.ListCurriculumItems(ctx, framework.ID)
	if err != nil {
		return CoverageReport{}, err
	}
	track, err := appliedTrack(ctx, q, v, d)
	if err != nil {
		return CoverageReport{}, err
	}
	report := BuildCoverage(frameworkDocument, targets, track, d, mappings)
	report.Framework = &CoverageFramework{ID: framework.ID, Code: framework.Code, Name: framework.Name, Version: framework.Version, GraduationCredits: frameworkDocument.GraduationCredits}
	if v.BaseID.Valid {
		base, err := q.GetCurriculumVersion(ctx, v.BaseID.Int64)
		if err != nil {
			return CoverageReport{}, err
		}
		report.Base = &CoverageBase{ID: base.ID, Code: base.Code, Version: base.Version, Status: base.Status, Revision: base.Revision, ClonedRevision: d.BaseRevision, Replacement: d.Replacement}
	}
	return report, nil
}
func detail(ctx context.Context, q *db.Queries, versionID int64) (Detail, error) {
	v, d, err := load(ctx, q, versionID)
	if err != nil {
		return Detail{}, err
	}
	issues := Validate(d)
	resolutions, err := q.ListCurriculumResolutions(ctx, versionID)
	if err != nil {
		return Detail{}, err
	}
	m, err := q.ListCurriculumMappings(ctx, versionID)
	if m == nil {
		m = []db.CurriculumMapping{}
	}
	if d.Kind == "APPLIED" {
		if !v.FrameworkID.Valid {
			issues = append(issues, issue("framework-link", "BLOCKER", "Chọn phiên bản khung để đối soát học phần.", -1))
		}
		if v.FrameworkID.Valid {
			_, framework, e := load(ctx, q, v.FrameworkID.Int64)
			if e != nil {
				return Detail{}, e
			}
			targets, e := q.ListCurriculumItems(ctx, v.FrameworkID.Int64)
			if e != nil {
				return Detail{}, e
			}
			d.GraduationCredits = framework.GraduationCredits
			issues = append(issues, MappingIssues(d, targets, framework.Selections, m)...)
			track, e := appliedTrack(ctx, q, v, d)
			if e != nil {
				return Detail{}, e
			}
			extra, e := cloneIssues(ctx, q, v, d, track, targets, framework.Selections, m)
			if e != nil {
				return Detail{}, e
			}
			issues = append(issues, extra...)
		}

	}
	planMatches := []PlanMatch{}
	if d.Kind == "PLAN" {
		var extra []Issue
		planMatches, extra, err = planReconciliation(ctx, q, v, &d)
		if err != nil {
			return Detail{}, err
		}
		issues = append(issues, extra...)
	}
	for n := range issues {
		for _, r := range resolutions {
			if issues[n].Key == r.IssueKey {
				issues[n].Status = r.Status
				issues[n].Reason = r.Reason
			}
		}
	}

	return Detail{Version: versionView(v), Document: d, Issues: issues, Totals: Summarize(d), Mappings: m, PlanMatches: planMatches}, err
}
func preview(ctx context.Context, q *db.Queries, r Request) (Preview, error) {
	if len(r.Raw) == 0 || len(r.Raw) > 10<<20 {
		return Preview{}, invalid("File phải có nội dung và không quá 10 MiB.")
	}
	d, err := Parse(r.Raw, r.Kind, r.Track)
	if err != nil {
		return Preview{}, invalid(err.Error())
	}
	if len(d.Items) > 10000 {
		return Preview{}, invalid("Tối đa 10.000 dòng.")
	}
	stamps := []any{r.MajorID, r.CohortID, r.SpecializationID, r.FrameworkID, r.BaseID, r.TargetID, r.ExpectedRevision, hash(r.Raw), r.Kind, r.Track, r.PartOnly, r.Clone, r.AcademicTermID}
	if r.PartOnly && d.Kind == "APPLIED" {
		baseStamp, err := cloneFromCommon(ctx, q, r, &d)
		if err != nil {
			return Preview{}, err
		}
		stamps = append(stamps, baseStamp...)
	} else if r.Clone {
		return Preview{}, invalid("Chỉ CTĐT áp dụng nhập từng phần mới chép được phần chung.")
	} else if d.Strategy == "CLONE_REPLACE" {
		if r.BaseID <= 0 || r.BaseID == r.TargetID {
			return Preview{}, invalid("Chọn revision chương trình cơ sở.")
		}
		v, base, err := load(ctx, q, r.BaseID)
		if err != nil {
			return Preview{}, err
		}
		if (v.MajorID.Valid && v.MajorID.Int64 != r.MajorID) || (v.CohortID.Valid && v.CohortID.Int64 != r.CohortID) {
			return Preview{}, invalid("CTĐT cơ sở không cùng ngành/khóa.")
		}
		if v.Kind != "APPLIED" || base.Strategy != "SINGLE_SOURCE" || d.BaseCode != "" && base.Code != d.BaseCode {
			return Preview{}, invalid("Chương trình cơ sở không khớp với file hoặc tạo kế thừa vòng.")
		}
		replacement := d.Items
		var internal struct {
			Schema string `json:"schema_version"`
		}
		_ = json.Unmarshal(r.Raw, &internal)
		if internal.Schema == "curriculum.v1" {
			replacement = []Item{}
			for _, item := range d.Items {
				if item.Origin != "INHERITED" {
					replacement = append(replacement, item)
				}
			}
		}
		d.Items, err = Compose(base.Items, replacement, d.Replacement, d.SemesterCount)
		if err != nil {
			return Preview{}, invalid(err.Error())
		}
		d.BaseRevision = v.Revision
		stamps = append(stamps, v.ID, v.Revision)
	} else if d.Strategy != "SINGLE_SOURCE" {
		return Preview{}, invalid("Chiến lược hợp thành không hợp lệ.")
	}
	if r.TargetID > 0 {
		v, _, err := load(ctx, q, r.TargetID)
		if err != nil {
			return Preview{}, err
		}
		if v.Revision != r.ExpectedRevision || v.Status != "DRAFT" || v.Kind != d.Kind || v.Code != d.Code {
			return Preview{}, conflict()
		}
		stamps = append(stamps, v.Revision)
	}
	if r.FrameworkID > 0 {
		v, framework, err := load(ctx, q, r.FrameworkID)
		if err != nil {
			return Preview{}, err
		}
		if v.MajorID.Valid && v.MajorID.Int64 != r.MajorID {
			return Preview{}, invalid("Khung không cùng ngành.")
		}
		if v.Kind != "FRAMEWORK" {
			return Preview{}, invalid("Liên kết khung không hợp lệ.")
		}
		if d.Kind == "APPLIED" {
			d.GraduationCredits = framework.GraduationCredits
		}
		stamps = append(stamps, v.ID, v.Revision)
	}
	if d.Kind == "PLAN" {
		base, baseDocument, err := load(ctx, q, r.BaseID)
		if err != nil {
			return Preview{}, err
		}
		d.BaseRevision = base.Revision
		d.SemesterCount = baseDocument.SemesterCount
		d.DurationYears = baseDocument.DurationYears
		d.AcademicYear = r.termYear
		d.TermCode = r.termCode
		stamps = append(stamps, base.ID, base.Revision)
		_, framework, err := load(ctx, q, r.FrameworkID)
		if err != nil {
			return Preview{}, err
		}
		d.GraduationCredits = framework.GraduationCredits
	}
	issues := Validate(d)
	can := true
	for _, i := range issues {
		if i.Severity == "BLOCKER" {
			can = false
		}
	}
	b, _ := json.Marshal(stamps)
	return Preview{Document: d, Issues: issues, Totals: Summarize(d), Token: hash(b), CanCommit: can}, nil
}
func (s *Service) Preview(ctx context.Context, r Request) (Preview, error) {
	if r.SourceText != "" {
		r.Raw = json.RawMessage(r.SourceText)
		r.SourceText = ""
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return Preview{}, err
	}
	defer tx.Rollback(ctx)
	if err := validateReferences(ctx, tx, &r); err != nil {
		return Preview{}, err
	}
	return preview(ctx, db.New(tx), r)
}
func validateReferences(ctx context.Context, tx pgx.Tx, r *Request) error {
	if r.Kind == "PLAN" {
		d, e := Parse(r.Raw, r.Kind, r.Track)
		if e != nil {
			return invalid(e.Error())
		}
		if r.BaseID <= 0 {
			return invalid("Chọn CTĐT áp dụng cho phần kế hoạch.")
		}
		base, _, err := load(ctx, db.New(tx), r.BaseID)
		if err != nil {
			return err
		}
		if base.Kind != "APPLIED" || base.Status != "PUBLISHED" || !base.FrameworkID.Valid {
			return invalid("Chọn CTĐT áp dụng đã công bố và có khung liên kết.")
		}
		if (r.MajorID > 0 && r.MajorID != base.MajorID.Int64) || (r.CohortID > 0 && r.CohortID != base.CohortID.Int64) || (r.SpecializationID > 0 && r.SpecializationID != base.SpecializationID.Int64) || (r.FrameworkID > 0 && r.FrameworkID != base.FrameworkID.Int64) {
			return invalid("Phạm vi kế hoạch không khớp CTĐT áp dụng.")
		}
		if d.PlanTrack == "COMMON" && base.SpecializationID.Valid {
			return invalid("Phần kế hoạch Chung cần liên kết CTĐT áp dụng phần chung.")
		}
		if code, specialized := planTrackSpecializations[d.PlanTrack]; specialized {
			var actual string
			if !base.SpecializationID.Valid {
				return invalid("Kế hoạch chuyên ngành cần liên kết CTĐT áp dụng của chuyên ngành đó.")
			}
			if err = tx.QueryRow(ctx, "SELECT code FROM specializations WHERE id=$1", base.SpecializationID.Int64).Scan(&actual); err != nil {
				return err
			}
			if actual != code {
				return invalid("Kế hoạch chuyên ngành cần liên kết CTĐT áp dụng của chuyên ngành đó.")
			}
		}
		if r.AcademicTermID <= 0 {
			return invalid("Chọn học kỳ thực tế của kế hoạch.")
		}
		err = tx.QueryRow(ctx, "SELECT y.code,t.code FROM academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE t.id=$1", r.AcademicTermID).Scan(&r.termYear, &r.termCode)
		if errors.Is(err, pgx.ErrNoRows) {
			return invalid("Không tìm thấy học kỳ thực tế.")
		}
		if err != nil {
			return err
		}
		if (d.AcademicYear != "" && d.AcademicYear != r.termYear) || (d.TermCode != "" && d.TermCode != r.termCode) {
			return invalid("Học kỳ thực tế đã chọn không khớp năm học và học kỳ trong kế hoạch.")
		}
		r.MajorID = base.MajorID.Int64
		r.CohortID = base.CohortID.Int64
		r.SpecializationID = base.SpecializationID.Int64
		r.FrameworkID = base.FrameworkID.Int64
		if d.CohortCode != "" {
			var code string
			// A plan may name the intake alone ("DHCQ2024") where the catalog adds the course ("DHCQ2024-K48").
			if e = tx.QueryRow(ctx, "SELECT code FROM cohorts WHERE id=$1", r.CohortID).Scan(&code); e != nil || code != d.CohortCode && !strings.HasPrefix(code, d.CohortCode+"-K") {
				return invalid("Khóa đã chọn không khớp khóa trong file kế hoạch.")
			}
		}
	}

	for _, ref := range []struct {
		value int64
		table string
	}{{r.MajorID, "majors"}, {r.CohortID, "cohorts"}, {r.SpecializationID, "specializations"}} {
		if ref.value <= 0 {
			continue
		}
		var exists bool
		if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM "+ref.table+" WHERE id=$1)", ref.value).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return invalid("Không tìm thấy danh mục: " + ref.table)
		}
	}
	if r.SpecializationID > 0 {
		var major int64
		if err := tx.QueryRow(ctx, "SELECT major_id FROM specializations WHERE id=$1", r.SpecializationID).Scan(&major); err != nil {
			return err
		}
		if major != r.MajorID {
			return invalid("Chuyên ngành không thuộc ngành đã chọn.")
		}
	}
	return nil
}
func audit(ctx context.Context, tx pgx.Tx, versionID int64, action string, before, after any, actor int16, requestID string) error {
	b, _ := json.Marshal(before)
	a, _ := json.Marshal(after)
	_, err := tx.Exec(ctx, "INSERT INTO audit_events(entity_type,entity_id,action,before_data,after_data,admin_id,request_id) VALUES('curriculum',$1,$2,$3,$4,$5,$6)", versionID, action, b, a, actor, requestID)
	return err
}
func (s *Service) Commit(ctx context.Context, r Request, actor int16, requestID string) (Detail, error) {
	if r.SourceText != "" {
		r.Raw = json.RawMessage(r.SourceText)
		r.SourceText = ""
	}
	if strings.TrimSpace(r.Key) == "" {
		return Detail{}, invalid("Thiếu idempotency_key.")
	}
	token := r.Token
	payload := r
	payload.Token = ""
	payload.Key = ""
	encoded, _ := json.Marshal(payload)
	payloadHash := hash(encoded)
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		return Detail{}, err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(360,15)"); err != nil {
		return Detail{}, err
	}
	var priorID int64
	var priorHash string
	err = tx.QueryRow(ctx, "SELECT version_id,payload_hash FROM curriculum_import_keys WHERE idempotency_key=$1", r.Key).Scan(&priorID, &priorHash)
	if err == nil {
		if priorHash != payloadHash {
			return Detail{}, conflict()
		}
		return detail(ctx, db.New(tx), priorID)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Detail{}, err
	}
	result, err := commitPrepared(ctx, tx, r, token, payloadHash, actor, requestID)
	if err != nil {
		return result, err
	}
	return result, tx.Commit(ctx)
}

// commitPrepared validates and writes one version inside the caller's locked transaction.
func commitPrepared(ctx context.Context, tx pgx.Tx, r Request, token, payloadHash string, actor int16, requestID string) (Detail, error) {
	if err := validateReferences(ctx, tx, &r); err != nil {
		return Detail{}, err
	}
	p, err := preview(ctx, db.New(tx), r)
	if err != nil {
		return Detail{}, err
	}
	if !p.CanCommit {
		return Detail{}, invalid("File có lỗi chặn; xem kết quả kiểm tra.")
	}
	if token == "" || token != p.Token {
		return Detail{}, conflict()
	}
	data, _ := json.Marshal(p.Document)
	var versionID int64
	var before any
	linkedCourses := map[string]int64{}
	retainedMappings := map[string]db.CurriculumMapping{}
	retainedPlanMappings := map[string][]db.CurriculumPlanMapping{}
	if r.TargetID > 0 {
		old, err := db.New(tx).LockCurriculumVersion(ctx, r.TargetID)
		if err != nil {
			return Detail{}, err
		}
		if old.Kind == "APPLIED" && old.FrameworkID.Valid && old.FrameworkID.Int64 == r.FrameworkID && old.MajorID.Int64 == r.MajorID && old.CohortID.Int64 == r.CohortID && old.SpecializationID.Int64 == r.SpecializationID {
			oldDocument, e := document(old)
			if e != nil {
				return Detail{}, e
			}
			mappings, e := db.New(tx).ListCurriculumMappings(ctx, old.ID)
			if e != nil {
				return Detail{}, e
			}
			for _, mapping := range mappings {
				index := int(mapping.ItemIndex)
				if index >= 0 && index < len(oldDocument.Items) {
					retainedMappings[mappingItemKey(oldDocument.Items[index])] = mapping
				}
			}
		}
		if old.Kind == "PLAN" && old.BaseID.Int64 == r.BaseID {
			oldDocument, e := document(old)
			if e != nil {
				return Detail{}, e
			}
			decisions, e := db.New(tx).ListCurriculumPlanMappings(ctx, old.ID)
			if e != nil {
				return Detail{}, e
			}
			for _, decision := range decisions {
				index := int(decision.ItemIndex)
				if index >= 0 && index < len(oldDocument.Items) {
					key := mappingItemKey(oldDocument.Items[index])
					retainedPlanMappings[key] = append(retainedPlanMappings[key], decision)
				}
			}
		}
		previousItems, e := db.New(tx).ListCurriculumItems(ctx, old.ID)
		if e != nil {
			return Detail{}, e
		}
		for _, item := range previousItems {
			if item.CourseID.Valid {
				credits, _ := item.Credits.Float64Value()
				key := courseLinkKey(int(item.Semester.Int32), item.CourseCode, item.CourseName, credits.Float64, item.BlockCode.String, item.Track.String)
				linkedCourses[key] = item.CourseID.Int64
			}
		}
		before = versionView(old)
		if old.Revision != r.ExpectedRevision || old.Status != "DRAFT" {
			return Detail{}, conflict()
		}
		versionID = old.ID
		_, err = tx.Exec(ctx, "UPDATE curriculum_versions SET name=$2,revision=revision+1,major_id=$3,cohort_id=$4,specialization_id=$5,framework_id=$6,base_id=$7,document=$8,academic_term_id=$9,updated_at=now() WHERE id=$1", versionID, p.Document.Name, id(r.MajorID), id(r.CohortID), id(r.SpecializationID), id(r.FrameworkID), id(r.BaseID), data, id(r.AcademicTermID))
		if err != nil {
			return Detail{}, err
		}
		if _, err = tx.Exec(ctx, "DELETE FROM curriculum_plan_mappings WHERE version_id=$1", versionID); err != nil {
			return Detail{}, err
		}
		if _, err = tx.Exec(ctx, "DELETE FROM curriculum_mappings WHERE version_id=$1", versionID); err != nil {
			return Detail{}, err
		}
		if _, err = tx.Exec(ctx, "DELETE FROM curriculum_issue_resolutions WHERE version_id=$1", versionID); err != nil {
			return Detail{}, err
		}
		if _, err = tx.Exec(ctx, "DELETE FROM curriculum_items WHERE version_id=$1", versionID); err != nil {
			return Detail{}, err
		}
	} else {
		err = tx.QueryRow(ctx, "INSERT INTO curriculum_versions(kind,code,name,version,major_id,cohort_id,specialization_id,framework_id,base_id,document,academic_term_id) SELECT $1,$2,$3,COALESCE(max(version),0)+1,$4,$5,$6,$7,$8,$9,$10 FROM curriculum_versions WHERE kind=$1 AND code=$2 RETURNING id", p.Document.Kind, p.Document.Code, p.Document.Name, id(r.MajorID), id(r.CohortID), id(r.SpecializationID), id(r.FrameworkID), id(r.BaseID), data, id(r.AcademicTermID)).Scan(&versionID)
		if err != nil {
			return Detail{}, err
		}
	}
	if p.Document.Kind == "FRAMEWORK" {
		catalog, e := db.New(tx).ListStandardCourses(ctx)
		if e != nil {
			return Detail{}, e
		}
		for _, item := range p.Document.Items {
			key := courseLinkKey(item.Semester, item.Code, item.Name, item.Credits, item.Block, item.Track)
			if linkedCourses[key] != 0 {
				continue
			}
			credits := item.Credits
			for _, course := range catalog {
				if sameStandardCourse(standardCourseView(course), StandardCourse{item.Code, item.Name, &credits}) {
					linkedCourses[key] = course.ID
					break
				}
			}
		}
	}
	for n, item := range p.Document.Items {
		_, err = tx.Exec(ctx, "INSERT INTO curriculum_items(version_id,position,semester,course_code,course_name,credits,requirement,block_code,track,course_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)", versionID, n, nullableSemester(item.Semester), item.Code, item.Name, item.Credits, item.Requirement, item.Block, item.Track, id(linkedCourses[courseLinkKey(item.Semester, item.Code, item.Name, item.Credits, item.Block, item.Track)]))
		if err != nil {
			return Detail{}, err
		}
	}
	for index, item := range p.Document.Items {
		if mapping, ok := retainedMappings[mappingItemKey(item)]; ok {
			_, err = tx.Exec(ctx, "INSERT INTO curriculum_mappings(version_id,item_index,framework_item_id,framework_selection_code,mapping_type,status,evidence,admin_id,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)", versionID, index, mapping.FrameworkItemID, mapping.FrameworkSelectionCode, mapping.MappingType, mapping.Status, mapping.Evidence, mapping.AdminID, mapping.CreatedAt)
			if err != nil {
				return Detail{}, err
			}
		}
	}
	for index, item := range p.Document.Items {
		for _, decision := range retainedPlanMappings[mappingItemKey(item)] {
			_, err = tx.Exec(ctx, "INSERT INTO curriculum_plan_mappings(version_id,item_index,applied_item_id,evidence,admin_id,created_at) VALUES($1,$2,$3,$4,$5,$6)", versionID, index, decision.AppliedItemID, decision.Evidence, decision.AdminID, decision.CreatedAt)
			if err != nil {
				return Detail{}, err
			}
		}
	}
	if _, err = tx.Exec(ctx, "INSERT INTO curriculum_import_keys VALUES($1,$2,$3)", r.Key, payloadHash, versionID); err != nil {
		return Detail{}, err
	}
	result, err := detail(ctx, db.New(tx), versionID)
	if err != nil {
		return result, err
	}
	if err = audit(ctx, tx, versionID, "import", before, result, actor, requestID); err != nil {
		return result, err
	}
	return result, nil
}
func nullableSemester(v int) any {
	if v == 0 {
		return nil
	}
	return v
}

func courseLinkKey(semester int, code, name string, credits float64, block, track string) string {
	return fmt.Sprintf("%d:%s:%s:%g:%s:%s", semester, code, name, credits, block, track)
}

// Mapping decisions follow unchanged rows even when other rows are inserted or removed.
func mappingItemKey(item Item) string {
	item.Index = 0
	item.Origin = ""
	item.SelectionGroup = ""
	item.RegistrationRule = ""
	item.RegistrationNote = ""
	data, _ := json.Marshal(item)
	return string(data)
}
