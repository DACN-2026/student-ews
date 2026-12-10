package curriculum

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

var planTrackLabels = map[string]string{"COMMON": "Phần chung", "SOFTWARE": "Phần mềm", "NETWORK": "Mạng máy tính"}

// Specialization catalog codes for the specialized plan parts.
var planTrackSpecializations = map[string]string{"SOFTWARE": "PM", "NETWORK": "MMT"}

// SplitPlanSource turns a teaching-plan file into one document per term and part.
// Parts outside planTrackLabels are not managed and are only counted.
func SplitPlanSource(raw []byte) ([]Document, int, error) {
	var src struct {
		Records   []json.RawMessage `json:"records"`
		Summaries []json.RawMessage `json:"semester_summaries"`
	}
	if err := json.Unmarshal(raw, &src); err != nil || len(src.Records) == 0 {
		return nil, 0, fmt.Errorf("Tệp kế hoạch cần có records và semester_summaries.")
	}
	type planKey struct {
		semester int
		track    string
	}
	plans := map[planKey]*Document{}
	order := []planKey{}
	skipped := 0
	for _, r := range src.Summaries {
		var head struct {
			Cohort   string      `json:"cohort"`
			Term     string      `json:"term_code"`
			Groups   []Selection `json:"selection_groups"`
			Semester int         `json:"semester"`
			Year     string      `json:"academic_year"`
			Track    string      `json:"specialization"`
		}
		if err := json.Unmarshal(r, &head); err != nil {
			return nil, 0, err
		}
		label, managed := planTrackLabels[head.Track]
		if !managed {
			continue
		}
		if head.Term == "" || head.Year == "" {
			return nil, 0, fmt.Errorf("HK%d: thiếu năm học hoặc mã học kỳ.", head.Semester)
		}
		var summary SemesterSummary
		if err := json.Unmarshal(r, &summary); err != nil {
			return nil, 0, err
		}
		key := planKey{head.Semester, head.Track}
		if plans[key] != nil {
			return nil, 0, fmt.Errorf("HK%d: trùng bảng kế hoạch của phần %s.", head.Semester, label)
		}
		groups := head.Groups
		if groups == nil {
			groups = []Selection{}
		}
		plans[key] = &Document{Schema: "curriculum.v1", Kind: "PLAN", PlanTrack: head.Track, CohortCode: head.Cohort, Semester: head.Semester, AcademicYear: head.Year, TermCode: head.Term,
			Strategy: "SINGLE_SOURCE", Replacement: []int{}, Blocks: []Block{}, Selections: groups, Summaries: []SemesterSummary{summary}, Items: []Item{}}
		planIdentity(plans[key])
		order = append(order, key)
	}
	for _, r := range src.Records {
		var row struct {
			Item
			Track    string  `json:"specialization"`
			Cohort   string  `json:"cohort"`
			Elective float64 `json:"elective_credits"`
		}
		if err := json.Unmarshal(r, &row); err != nil {
			return nil, 0, err
		}
		if _, managed := planTrackLabels[row.Track]; !managed {
			skipped++
			continue
		}
		plan := plans[planKey{row.Semester, row.Track}]
		if plan == nil {
			return nil, 0, fmt.Errorf("HK%d: học phần %s không có bảng tổng hợp của phần %s.", row.Semester, row.Code, row.Track)
		}
		if plan.CohortCode != row.Cohort {
			return nil, 0, fmt.Errorf("File kế hoạch chứa nhiều khóa khác nhau.")
		}
		item := row.Item
		item.Index = len(plan.Items)
		item.Origin = "DIRECT"
		item.Track = row.Track
		item.Requirement = "REQUIRED"
		if row.Elective > 0 {
			item.Requirement = "ELECTIVE"
		}
		plan.Items = append(plan.Items, item)
	}
	if len(order) == 0 {
		return nil, skipped, fmt.Errorf("Tệp không có bảng kế hoạch thuộc phạm vi quản lý.")
	}
	result := make([]Document, 0, len(order))
	for _, key := range order {
		plan := plans[key]
		normalizeItems(plan)
		normalizePlan(plan)
		result = append(result, *plan)
	}
	return result, skipped, nil
}

// planIdentity names the plan of one term and part: `<cohort>-<year>-<term>-<part>`.
func planIdentity(d *Document) {
	d.Code = fmt.Sprintf("%s-%s-%s-%s", d.CohortCode, d.AcademicYear, d.TermCode, d.PlanTrack)
	d.Name = fmt.Sprintf("Kế hoạch %s HK%d (%s %s) — %s", d.CohortCode, d.Semester, d.TermCode, d.AcademicYear, planTrackLabels[d.PlanTrack])
}

type PlanImportRequest struct {
	SourceText     string `json:"source_text"`
	CommonBaseID   int64  `json:"common_base_id"`
	SoftwareBaseID int64  `json:"software_base_id"`
	NetworkBaseID  int64  `json:"network_base_id"`
	// SelectedCodes are the plans of the file to save; the others are only previewed (SPEC 19).
	SelectedCodes []string `json:"selected_codes"`
	Token         string   `json:"preview_token,omitempty"`
	Key           string   `json:"idempotency_key,omitempty"`
}
type PlanImportPlan struct {
	Code         string  `json:"code"`
	Name         string  `json:"name"`
	Semester     int     `json:"semester"`
	AcademicYear string  `json:"academic_year"`
	TermCode     string  `json:"term_code"`
	Track        string  `json:"plan_track"`
	BaseID       int64   `json:"base_id"`
	Rows         int     `json:"rows"`
	Action       string  `json:"action"`
	VersionID    int64   `json:"version_id,omitempty"`
	Totals       Totals  `json:"totals"`
	Issues       []Issue `json:"issues"`
	CanImport    bool    `json:"can_import"`
	Selected     bool    `json:"selected"`
}
type PlanImportResult struct {
	Plans       []PlanImportPlan `json:"plans"`
	SkippedRows int              `json:"skipped_rows"`
	Token       string           `json:"preview_token"`
	CanCommit   bool             `json:"can_commit"`
	Confirmed   bool             `json:"confirmed"`
}
type preparedPlan struct {
	request Request
	token   string
}

func newPlanRow(d Document, baseID int64) PlanImportPlan {
	return PlanImportPlan{Code: d.Code, Name: d.Name, Semester: d.Semester, AcademicYear: d.AcademicYear, TermCode: d.TermCode, Track: d.PlanTrack, BaseID: baseID, Rows: len(d.Items), Totals: Summarize(d), Issues: []Issue{}}
}
func blockPlan(plan *PlanImportPlan, key, message string) {
	plan.Issues = append(plan.Issues, issue(key, "BLOCKER", message, -1))
	plan.Action = "BLOCKED"
	plan.CanImport = false
}

// preparePlan previews one plan linked to the applied curriculum baseID. A plan that cannot be saved
// comes back BLOCKED with its reason and no prepared write.
func preparePlan(ctx context.Context, tx pgx.Tx, d Document, baseID int64) (PlanImportPlan, *preparedPlan, error) {
	q := db.New(tx)
	plan := newPlanRow(d, baseID)
	if baseID <= 0 {
		blockPlan(&plan, "plan-base", "Chọn CTĐT áp dụng cho "+planTrackLabels[d.PlanTrack]+".")
		return plan, nil, nil
	}
	var termID int64
	err := tx.QueryRow(ctx, "SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE y.code=$1 AND t.code=$2", d.AcademicYear, d.TermCode).Scan(&termID)
	if errors.Is(err, pgx.ErrNoRows) {
		blockPlan(&plan, "plan-term", fmt.Sprintf("Danh mục chưa có học kỳ %s năm học %s.", d.TermCode, d.AcademicYear))
		return plan, nil, nil
	}
	if err != nil {
		return plan, nil, err
	}
	raw, err := json.Marshal(d)
	if err != nil {
		return plan, nil, err
	}
	request := Request{Kind: "PLAN", Track: d.PlanTrack, Raw: raw, BaseID: baseID, AcademicTermID: termID}
	if err = validateReferences(ctx, tx, &request); err != nil {
		var known *Error
		if errors.As(err, &known) {
			blockPlan(&plan, "plan-scope", known.Message)
			return plan, nil, nil
		}
		return plan, nil, err
	}
	p, err := preview(ctx, q, request)
	if err != nil {
		return plan, nil, err
	}
	plan.Totals = p.Totals
	plan.Issues = p.Issues
	plan.CanImport = p.CanCommit
	plan.Action = "CREATE"
	var latestID int64
	var latestRevision int32
	var latestStatus string
	var latestRaw []byte
	err = tx.QueryRow(ctx, "SELECT id,revision,status,document FROM curriculum_versions WHERE kind='PLAN' AND code=$1 ORDER BY version DESC LIMIT 1", d.Code).Scan(&latestID, &latestRevision, &latestStatus, &latestRaw)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return plan, nil, err
	}
	if err == nil {
		var latest Document
		if err = json.Unmarshal(latestRaw, &latest); err != nil {
			return plan, nil, err
		}
		before, _ := json.Marshal(latest)
		after, _ := json.Marshal(p.Document)
		switch {
		case string(before) == string(after):
			plan.Action = "UNCHANGED"
			plan.VersionID = latestID
		case latestStatus == "DRAFT":
			plan.Action = "UPDATE"
			plan.VersionID = latestID
			request.TargetID = latestID
			request.ExpectedRevision = latestRevision
			if p, err = preview(ctx, q, request); err != nil {
				return plan, nil, err
			}
		case latestStatus == "IN_REVIEW" || latestStatus == "APPROVED":
			blockPlan(&plan, "plan-locked", "Kế hoạch đang trong quy trình duyệt; trả về nháp trước khi nhập lại.")
			return plan, nil, nil
		default:
			plan.Action = "NEW_VERSION"
		}
	}
	return plan, &preparedPlan{request: request, token: p.Token}, nil
}

// planBatch collects the prepared plans of one batch and the token that pins them.
type planBatch struct {
	result   PlanImportResult
	prepared []preparedPlan
	stamps   []any
}

func (b *planBatch) add(plan PlanImportPlan, p *preparedPlan) {
	b.stamps = append(b.stamps, plan.Code, plan.Action)
	if p != nil {
		b.stamps = append(b.stamps, p.token)
		if plan.Selected && plan.Action != "UNCHANGED" {
			b.prepared = append(b.prepared, *p)
		}
	}
	b.result.Plans = append(b.result.Plans, plan)
}
func (b *planBatch) finish() (PlanImportResult, []preparedPlan) {
	encoded, _ := json.Marshal(b.stamps)
	b.result.Token = hash(encoded)
	b.result.CanCommit = selectionError(b.result.Plans) == nil
	return b.result, b.prepared
}

// selectionError explains why the selected plans cannot all be saved.
func selectionError(plans []PlanImportPlan) error {
	selected := 0
	problems := []string{}
	for _, plan := range plans {
		if !plan.Selected {
			continue
		}
		selected++
		if plan.Action != "BLOCKED" && plan.CanImport {
			continue
		}
		reasons := []string{}
		for _, problem := range plan.Issues {
			if problem.Severity == "BLOCKER" {
				reasons = append(reasons, problem.Message)
			}
		}
		problems = append(problems, plan.Code+": "+strings.Join(reasons, " "))
	}
	if selected == 0 {
		return invalid("Chọn ít nhất một kế hoạch để lưu.")
	}
	if len(problems) > 0 {
		return invalid("Không lưu được kế hoạch đã chọn; không có kế hoạch nào được ghi. " + strings.Join(problems, "; "))
	}
	return nil
}

func planImport(ctx context.Context, tx pgx.Tx, r PlanImportRequest) (PlanImportResult, []preparedPlan, error) {
	if len(r.SourceText) == 0 || len(r.SourceText) > 10<<20 {
		return PlanImportResult{}, nil, invalid("Tệp phải có nội dung và không vượt 10 MiB.")
	}
	documents, skipped, err := SplitPlanSource([]byte(r.SourceText))
	if err != nil {
		return PlanImportResult{}, nil, invalid(err.Error())
	}
	selected := map[string]bool{}
	for _, code := range r.SelectedCodes {
		selected[code] = true
	}
	bases := map[string]int64{"COMMON": r.CommonBaseID, "SOFTWARE": r.SoftwareBaseID, "NETWORK": r.NetworkBaseID}
	batch := planBatch{result: PlanImportResult{Plans: []PlanImportPlan{}, SkippedRows: skipped}}
	for _, d := range documents {
		plan, p, err := preparePlan(ctx, tx, d, bases[d.PlanTrack])
		if err != nil {
			return batch.result, nil, err
		}
		plan.Selected = selected[plan.Code]
		delete(selected, plan.Code)
		batch.add(plan, p)
	}
	if len(selected) > 0 {
		unknown := make([]string, 0, len(selected))
		for code := range selected {
			unknown = append(unknown, code)
		}
		sort.Strings(unknown)
		return batch.result, nil, invalid("Kế hoạch đã chọn không có trong tệp: " + strings.Join(unknown, ", ") + ".")
	}
	result, prepared := batch.finish()
	return result, prepared, nil
}

func (s *Service) PreviewPlanImport(ctx context.Context, r PlanImportRequest) (PlanImportResult, error) {
	return s.previewPlans(ctx, func(tx pgx.Tx) (PlanImportResult, []preparedPlan, error) { return planImport(ctx, tx, r) })
}

// CommitPlanImport writes the selected plans in one transaction; each plan keeps its own version and audit.
func (s *Service) CommitPlanImport(ctx context.Context, r PlanImportRequest, actor int16, requestID string) (PlanImportResult, error) {
	payload := r
	payload.Token = ""
	payload.Key = ""
	return s.commitPlans(ctx, r.Key, r.Token, payload, func(tx pgx.Tx) (PlanImportResult, []preparedPlan, error) { return planImport(ctx, tx, r) }, actor, requestID)
}

// PlanCloneRequest copies plans of other curricula into the applied curriculum TargetID (SPEC 19).
type PlanCloneRequest struct {
	TargetID  int64   `json:"target_id"`
	SourceIDs []int64 `json:"source_ids"`
	Token     string  `json:"preview_token,omitempty"`
	Key       string  `json:"idempotency_key,omitempty"`
}

// appliedPlanTrack is the plan part of an applied curriculum: COMMON without a specialization.
func appliedPlanTrack(ctx context.Context, tx pgx.Tx, v db.CurriculumVersion) (string, error) {
	if !v.SpecializationID.Valid {
		return "COMMON", nil
	}
	var code string
	if err := tx.QueryRow(ctx, "SELECT code FROM specializations WHERE id=$1", v.SpecializationID.Int64).Scan(&code); err != nil {
		return "", err
	}
	for track, specialization := range planTrackSpecializations {
		if specialization == code {
			return track, nil
		}
	}
	return "", invalid("Chuyên ngành " + code + " chưa có phần kế hoạch học kỳ.")
}

// clonePlanDocument turns a plan into an independent plan of another part; it keeps the term and its rows.
func clonePlanDocument(d Document, source db.CurriculumVersion, track string) Document {
	d.PlanTrack = track
	planIdentity(&d)
	for n := range d.Items {
		if d.Items[n].Track != "" {
			d.Items[n].Track = track
		}
	}
	for n := range d.Summaries {
		d.Summaries[n].Track = track
	}
	d.BaseRevision = 0
	d.ClonedFrom = &PlanSource{ID: source.ID, Code: source.Code, Version: source.Version, Revision: source.Revision}
	return d
}

func planClone(ctx context.Context, tx pgx.Tx, r PlanCloneRequest) (PlanImportResult, []preparedPlan, error) {
	q := db.New(tx)
	target, _, err := load(ctx, q, r.TargetID)
	if err != nil {
		return PlanImportResult{}, nil, err
	}
	if target.Kind != "APPLIED" || target.Status != "PUBLISHED" {
		return PlanImportResult{}, nil, invalid("Chỉ chép kế hoạch vào CTĐT áp dụng đã công bố.")
	}
	track, err := appliedPlanTrack(ctx, tx, target)
	if err != nil {
		return PlanImportResult{}, nil, err
	}
	if len(r.SourceIDs) == 0 || len(r.SourceIDs) > 50 {
		return PlanImportResult{}, nil, invalid("Chọn từ 1 đến 50 kế hoạch để chép.")
	}
	batch := planBatch{result: PlanImportResult{Plans: []PlanImportPlan{}}}
	sources := map[int64]bool{}
	terms := map[int64]bool{}
	for _, sourceID := range r.SourceIDs {
		if sources[sourceID] {
			return batch.result, nil, invalid("Kế hoạch được chép bị trùng.")
		}
		sources[sourceID] = true
		source, d, err := load(ctx, q, sourceID)
		if err != nil {
			return batch.result, nil, err
		}
		label := fmt.Sprintf("%s v%d", source.Code, source.Version)
		switch {
		case source.Kind != "PLAN" || source.Status == "ARCHIVED" || !source.AcademicTermID.Valid:
			return batch.result, nil, invalid(label + ": chỉ chép kế hoạch học kỳ chưa lưu trữ.")
		case source.MajorID != target.MajorID || source.CohortID != target.CohortID:
			return batch.result, nil, invalid(label + ": kế hoạch khác ngành hoặc khóa của CTĐT đích.")
		case source.SpecializationID == target.SpecializationID:
			return batch.result, nil, invalid(label + ": kế hoạch đã thuộc phạm vi CTĐT đích.")
		case terms[source.AcademicTermID.Int64]:
			return batch.result, nil, invalid("Hai kế hoạch được chép cùng học kỳ thực tế.")
		}
		terms[source.AcademicTermID.Int64] = true
		d = clonePlanDocument(d, source, track)
		var existing string
		err = tx.QueryRow(ctx, "SELECT code||' v'||version FROM curriculum_versions WHERE kind='PLAN' AND status<>'ARCHIVED' AND academic_term_id=$1 AND major_id=$2 AND cohort_id=$3 AND specialization_id IS NOT DISTINCT FROM $4 ORDER BY version DESC LIMIT 1", source.AcademicTermID, target.MajorID, target.CohortID, target.SpecializationID).Scan(&existing)
		if err == nil {
			plan := newPlanRow(d, target.ID)
			plan.Selected = true
			blockPlan(&plan, "plan-exists", fmt.Sprintf("%s đã có kế hoạch %s của học kỳ %s %s.", target.Code, existing, d.TermCode, d.AcademicYear))
			batch.add(plan, nil)
			continue
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return batch.result, nil, err
		}
		plan, p, err := preparePlan(ctx, tx, d, target.ID)
		if err != nil {
			return batch.result, nil, err
		}
		plan.Selected = true
		batch.add(plan, p)
	}
	result, prepared := batch.finish()
	return result, prepared, nil
}

func (s *Service) PreviewPlanClone(ctx context.Context, r PlanCloneRequest) (PlanImportResult, error) {
	return s.previewPlans(ctx, func(tx pgx.Tx) (PlanImportResult, []preparedPlan, error) { return planClone(ctx, tx, r) })
}

// CommitPlanClone writes every copied plan in one transaction; each copy keeps its own version and audit.
func (s *Service) CommitPlanClone(ctx context.Context, r PlanCloneRequest, actor int16, requestID string) (PlanImportResult, error) {
	payload := r
	payload.Token = ""
	payload.Key = ""
	return s.commitPlans(ctx, r.Key, r.Token, payload, func(tx pgx.Tx) (PlanImportResult, []preparedPlan, error) { return planClone(ctx, tx, r) }, actor, requestID)
}

type planBuilder func(pgx.Tx) (PlanImportResult, []preparedPlan, error)

func (s *Service) previewPlans(ctx context.Context, build planBuilder) (PlanImportResult, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return PlanImportResult{}, err
	}
	defer tx.Rollback(ctx)
	result, _, err := build(tx)
	return result, err
}

// commitPlans writes a previewed batch of plans in one transaction, or nothing when a selected plan is blocked.
func (s *Service) commitPlans(ctx context.Context, key, token string, payload any, build planBuilder, actor int16, requestID string) (PlanImportResult, error) {
	if strings.TrimSpace(key) == "" {
		return PlanImportResult{}, invalid("Thiếu idempotency_key.")
	}
	encoded, _ := json.Marshal(payload)
	payloadHash := hash(encoded)
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		return PlanImportResult{}, err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(360,15)"); err != nil {
		return PlanImportResult{}, err
	}
	var priorHash string
	err = tx.QueryRow(ctx, "SELECT payload_hash FROM curriculum_import_keys WHERE idempotency_key LIKE $1 LIMIT 1", key+":%").Scan(&priorHash)
	replay := err == nil
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return PlanImportResult{}, err
	}
	if replay && priorHash != payloadHash {
		return PlanImportResult{}, conflict()
	}
	result, prepared, err := build(tx)
	if err != nil {
		return result, err
	}
	if replay {
		result.Confirmed = true
		return result, nil
	}
	if err = selectionError(result.Plans); err != nil {
		return result, err
	}
	if token == "" || token != result.Token {
		return result, conflict()
	}
	versions := map[string]int64{}
	for _, plan := range prepared {
		request := plan.request
		request.Key = fmt.Sprintf("%s:%d", key, len(versions))
		saved, err := commitPrepared(ctx, tx, request, plan.token, payloadHash, actor, requestID)
		if err != nil {
			return result, err
		}
		versions[saved.Document.Code] = saved.Version.ID
	}
	for n := range result.Plans {
		if id, ok := versions[result.Plans[n].Code]; ok {
			result.Plans[n].VersionID = id
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return result, err
	}
	result.Confirmed = true
	return result, nil
}
