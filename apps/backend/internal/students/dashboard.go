package students

import (
	"context"
	"errors"
	"math"
	"sync"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// DashboardParams selects the snapshot term (current term when 0), how many terms the trends cover
// and the class and study program filters (SPEC 14 §4.2).
type DashboardParams struct {
	AcademicTermID int64
	Terms          int
	StudentClassID int64
	ProgramCode    string
}

func (p DashboardParams) statistics(termID int64) StatisticsParams {
	return StatisticsParams{AcademicTermID: termID, StudentClassID: p.StudentClassID, ProgramCode: p.ProgramCode}
}

const (
	DashboardDefaultTerms = 6
	DashboardMaxTerms     = 12
)

// DashboardCurriculum counts the SPEC 11 framework statuses of active students at the term (SPEC 14 §4.4).
type DashboardCurriculum struct {
	Active    int                `json:"active"`
	Evaluated int                `json:"evaluated"`
	Completed int                `json:"completed"`
	Statuses  []StatisticsBucket `json:"statuses"`
}

func curriculumSummary(entries []curriculumEntry) DashboardCurriculum {
	counts := map[string]int{}
	for _, e := range entries {
		counts[e.item.Status]++
	}
	result := DashboardCurriculum{Active: len(entries), Completed: counts[CurriculumCompleted], Statuses: []StatisticsBucket{}}
	for _, status := range progressStatuses {
		result.Statuses = append(result.Statuses, StatisticsBucket{Key: status.Key, Label: status.Label, Metric: "progress:" + status.Key, Students: counts[status.Key]})
		if isEvaluatedStatus(status.Key) {
			result.Evaluated += counts[status.Key]
		}
	}
	return result
}

// DashboardPlan counts the SPEC 10 registration statuses of a population (SPEC 14 §4.5). Checked
// students have imported registrations and still study; Short ones did not register or miss
// something of the term plan.
type DashboardPlan struct {
	TermHasData bool           `json:"term_has_data"`
	Checked     int            `json:"checked"`
	Short       int            `json:"short"`
	Counts      map[string]int `json:"counts"`
}

func newDashboardPlan() DashboardPlan { return DashboardPlan{Counts: map[string]int{}} }

func (p *DashboardPlan) add(status string, n int) {
	p.Counts[status] += n
	switch status {
	case ProgressNotRegistered, ProgressNeedsAttention:
		p.Short += n
		p.Checked += n
	case ProgressUndetermined, ProgressOnTrack, ProgressNotRequired:
		p.Checked += n
	}
}

// DashboardRegistrationReasons count the students with registrations missing part of the term plan,
// or with courses outside it; a student counts under every reason (SPEC 14 §4.7).
type DashboardRegistrationReasons struct {
	MissingMandatory int `json:"missing_mandatory"`
	ShortGroups      int `json:"short_groups"`
	OutstandingDebts int `json:"outstanding_debts"`
	OutOfPlan        int `json:"out_of_plan"`
}

type DashboardClassPlan struct {
	StudentClassID int64  `json:"student_class_id"`
	ClassCode      string `json:"class_code"`
	DashboardPlan
}

// DashboardTrendPoint is one term of the trends; counts are distinct active students (SPEC 14 §4.6).
type DashboardTrendPoint struct {
	AcademicTermID int64  `json:"academic_term_id"`
	AcademicYearID int64  `json:"academic_year_id"`
	YearStudy      string `json:"year_study"`
	TermCode       string `json:"term_code"`
	Students       int    `json:"students"`
	// ScoresFinalized is false while the term's scores are not finalized: results and GPAs stay empty.
	ScoresFinalized       bool     `json:"scores_finalized"`
	WithTermResult        int      `json:"with_term_result"`
	AverageTermGPA4       *float64 `json:"average_term_gpa_4"`
	AverageCumulativeGPA4 *float64 `json:"average_cumulative_gpa_4"`
	WithConductScore      int      `json:"with_conduct_score"`
	AverageConductScore   *float64 `json:"average_conduct_score"`
	WarningRun            bool     `json:"warning_run"`
	// WarningScoresFinalized is false when the term's run is an early screening (SPEC 09 §5).
	WarningScoresFinalized bool `json:"warning_scores_finalized"`
	// WarningLevels counts the students at each warning level 0–4.
	WarningLevels []int `json:"warning_levels"`
	Flagged       int   `json:"flagged"`
}

// Dashboard is the faculty overview of a term with the trends of the terms before it (SPEC 14).
type Dashboard struct {
	AcademicYearID int64            `json:"academic_year_id"`
	Snapshot       StatisticsReport `json:"snapshot"`
	// ResultTerm is the term whose results feed the GPAs, bands and conduct: the snapshot term once
	// finalized, else the latest finalized main term before it; nil when there is none (SPEC 14 §4.1).
	ResultTerm *TermRef          `json:"result_term"`
	Results    *StatisticsReport `json:"results"`
	// WarningTerm is the snapshot term once it has a warning run, an early screening included; nil
	// when it has none (SPEC 14 §4.8). Warnings is its report on the same filters.
	WarningTerm *TermRef              `json:"warning_term"`
	Warnings    *StatisticsReport     `json:"warnings"`
	Trends      []DashboardTrendPoint `json:"trends"`
}

// DashboardProgress checks the active students of the scope against the term plan (SPEC 10). It is
// the slow part of the dashboard and is served on its own (SPEC 14 §4.7).
type DashboardProgress struct {
	AcademicTermID int64                        `json:"academic_term_id"`
	Plan           DashboardPlan                `json:"plan"`
	Reasons        DashboardRegistrationReasons `json:"reasons"`
}

func (s *Service) resolveDashboardTerm(ctx context.Context, termID int64) (int64, error) {
	if termID > 0 {
		return termID, nil
	}
	id, err := s.q.CurrentAcademicTermID(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, invalid("Chưa có học kỳ hiện tại; chọn học kỳ.")
	}
	return id, err
}

// statisticsOf builds the report of a scope and keeps its classified students.
func (s *Service) statisticsOf(ctx context.Context, params StatisticsParams) (StatisticsReport, []statisticsEntry, map[string]string, error) {
	report, entries, courses, names, err := s.loadStatistics(ctx, params)
	if err != nil {
		return report, nil, nil, err
	}
	buildStatistics(&report, entries, courses, names)
	return report, entries, names, nil
}

// summerTermError rejects the summer term HK03: the dashboard covers the main terms only (SPEC 14 §2).
func summerTermError(report StatisticsReport) error {
	if report.TermCode == summerTermCode {
		return invalid("Trang Tổng quan chỉ thống kê học kỳ chính (HK01, HK02); chọn học kỳ khác.")
	}
	return nil
}

// dashboardParallelism bounds the checks run at once, below the default pool size.
const dashboardParallelism = 2

// classPlans runs the SPEC 10 check of every class of the population at the term, in class order.
func (s *Service) classPlans(ctx context.Context, termID int64, classes []ClassStatistics) ([]DashboardClassPlan, map[int64][]StudentRegistrationProgress, error) {
	checked := []ClassStatistics{}
	for _, class := range classes {
		if class.StudentClassID != 0 && class.Active > 0 {
			checked = append(checked, class)
		}
	}
	reports := make([]RegistrationProgressReport, len(checked))
	errs := make([]error, len(checked))
	slots := make(chan struct{}, dashboardParallelism)
	var wg sync.WaitGroup
	for i, class := range checked {
		wg.Add(1)
		slots <- struct{}{}
		go func() {
			defer func() { <-slots; wg.Done() }()
			reports[i], errs[i] = s.RegistrationProgress(ctx, RegistrationProgressParams{StudentClassID: class.StudentClassID, AcademicTermID: termID})
		}()
	}
	wg.Wait()
	if err := errors.Join(errs...); err != nil {
		return nil, nil, err
	}
	result := []DashboardClassPlan{}
	items := map[int64][]StudentRegistrationProgress{}
	for i, class := range checked {
		row := DashboardClassPlan{StudentClassID: class.StudentClassID, ClassCode: class.ClassCode, DashboardPlan: newDashboardPlan()}
		row.TermHasData = reports[i].TermHasData
		for status, n := range reports[i].Counts {
			row.add(status, n)
		}
		result = append(result, row)
		items[class.StudentClassID] = reports[i].Items
	}
	return result, items, nil
}

// Dashboard builds the term snapshot from the statistics report, the report of its result term and
// the trends, all on the same filters (SPEC 14).
func (s *Service) Dashboard(ctx context.Context, params DashboardParams) (Dashboard, error) {
	result := Dashboard{Trends: []DashboardTrendPoint{}}
	if params.Terms == 0 {
		params.Terms = DashboardDefaultTerms
	}
	if params.Terms < 1 || params.Terms > DashboardMaxTerms {
		return result, invalid("Số học kỳ xu hướng phải từ 1 đến 12.")
	}
	var err error
	if params.AcademicTermID, err = s.resolveDashboardTerm(ctx, params.AcademicTermID); err != nil {
		return result, err
	}
	snapshot, _, _, err := s.statisticsOf(ctx, params.statistics(params.AcademicTermID))
	if err == nil {
		err = summerTermError(snapshot)
	}
	if err != nil {
		return result, err
	}
	result.Snapshot = snapshot

	if result.Trends, err = s.trendsOf(ctx, params, snapshot.ProgramCode, auth.ScopeAccountID(ctx)); err != nil {
		return result, err
	}
	if n := len(result.Trends); n > 0 {
		result.AcademicYearID = result.Trends[n-1].AcademicYearID
	}
	if result.ResultTerm, result.WarningTerm, err = s.dashboardTerms(ctx, snapshot, result.AcademicYearID); err != nil {
		return result, err
	}

	// Reports by term, so the result and warning terms reuse a report already built.
	reports := map[int64]*StatisticsReport{params.AcademicTermID: &result.Snapshot}
	reportOf := func(term *TermRef) (*StatisticsReport, error) {
		if term == nil {
			return nil, nil
		}
		if report := reports[term.AcademicTermID]; report != nil {
			return report, nil
		}
		report, _, _, err := s.statisticsOf(ctx, params.statistics(term.AcademicTermID))
		reports[term.AcademicTermID] = &report
		return &report, err
	}
	if result.Results, err = reportOf(result.ResultTerm); err != nil {
		return result, err
	}
	result.Warnings, err = reportOf(result.WarningTerm)
	return result, err
}

// dashboardTerms picks the result term of a snapshot (itself once finalized, else the latest
// finalized main term before it) and its warning term (itself once evaluated); either is nil when
// there is none (SPEC 14 §4.1, §4.8).
func (s *Service) dashboardTerms(ctx context.Context, snapshot StatisticsReport, yearID int64) (result, warning *TermRef, err error) {
	if snapshot.ScoresFinalized {
		result = &TermRef{snapshot.AcademicTermID, yearID, snapshot.YearStudy, snapshot.TermCode}
	} else if latest, err := s.q.LatestFinalizedTermBefore(ctx, snapshot.AcademicTermID); err == nil {
		result = &TermRef{latest.ID, latest.AcademicYearID, latest.YearCode, latest.TermCode}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, nil, err
	}
	if snapshot.Warning.Run != nil {
		warning = &TermRef{snapshot.AcademicTermID, yearID, snapshot.YearStudy, snapshot.TermCode}
	}
	return result, warning, nil
}

// trendsOf reads the trend points of the class and program filters within an account scope.
func (s *Service) trendsOf(ctx context.Context, params DashboardParams, programCode string, scope pgtype.Int2) ([]DashboardTrendPoint, error) {
	trends := db.DashboardTermTrendsParams{AcademicTermID: params.AcademicTermID, TermLimit: int32(params.Terms), ScopeAccountID: scope}
	if params.StudentClassID > 0 {
		trends.StudentClassID = pgtype.Int8{Int64: params.StudentClassID, Valid: true}
	}
	if programCode != "" {
		trends.ProgramCode = pgtype.Text{String: programCode, Valid: true}
	}
	rows, err := s.q.DashboardTermTrends(ctx, trends)
	if err != nil {
		return nil, err
	}
	return buildTrendPoints(rows), nil
}

// DashboardProgress checks every class of the scope against the term plan (current term when 0) and
// counts the active students of the scope only, so the class and program filters apply (SPEC 14 §4.7).
func (s *Service) DashboardProgress(ctx context.Context, params DashboardParams) (DashboardProgress, error) {
	result := DashboardProgress{Plan: newDashboardPlan()}
	var err error
	if params.AcademicTermID, err = s.resolveDashboardTerm(ctx, params.AcademicTermID); err != nil {
		return result, err
	}
	result.AcademicTermID = params.AcademicTermID
	snapshot, entries, _, err := s.statisticsOf(ctx, params.statistics(params.AcademicTermID))
	if err == nil {
		err = summerTermError(snapshot)
	}
	if err != nil {
		return result, err
	}
	plans, items, err := s.classPlans(ctx, params.AcademicTermID, snapshot.ByClass)
	if err != nil {
		return result, err
	}
	members := map[string]bool{}
	for _, e := range entries {
		if e.active {
			members[e.profile.StudentID] = true
		}
	}
	for _, plan := range plans {
		result.Plan.TermHasData = result.Plan.TermHasData || plan.TermHasData
		for _, item := range items[plan.StudentClassID] {
			if !members[item.StudentID] {
				continue
			}
			result.Plan.add(item.Status, 1)
			result.Reasons.add(item)
		}
	}
	return result, nil
}

// add counts the reasons of a student who registered and has a plan status that is checked.
func (r *DashboardRegistrationReasons) add(item StudentRegistrationProgress) {
	switch item.Status {
	case ProgressNeedsAttention, ProgressOnTrack, ProgressUndetermined:
	default:
		return
	}
	count := func(n *int, reached bool) {
		if reached {
			*n++
		}
	}
	count(&r.MissingMandatory, len(item.MissingMandatory) > 0)
	count(&r.ShortGroups, len(item.ShortGroups) > 0)
	count(&r.OutstandingDebts, len(item.OutstandingDebts) > 0)
	count(&r.OutOfPlan, item.OutOfPlan > 0)
}

// averageOf rounds like average() so trends agree with the snapshot of the same term.
func averageOf(sum float64, count int64) *float64 {
	if count == 0 {
		return nil
	}
	result := math.Round(sum/float64(count)*100) / 100
	return &result
}

func buildTrendPoints(rows []db.DashboardTermTrendsRow) []DashboardTrendPoint {
	result := make([]DashboardTrendPoint, 0, len(rows))
	for _, r := range rows {
		levels := make([]int, len(r.WarningLevels))
		for i, n := range r.WarningLevels {
			levels[i] = int(n)
		}
		result = append(result, DashboardTrendPoint{AcademicTermID: r.AcademicTermID, AcademicYearID: r.AcademicYearID, YearStudy: r.YearCode, TermCode: r.TermCode, Students: int(r.Students), ScoresFinalized: r.ScoresFinalized, WithTermResult: int(r.WithTermResult), AverageTermGPA4: averageOf(r.TermGpaSum, r.WithTermGpa), AverageCumulativeGPA4: averageOf(r.CumulativeGpaSum, r.WithCumulativeGpa), WithConductScore: int(r.WithConductScore), AverageConductScore: averageOf(r.ConductScoreSum, r.WithConductScore), WarningRun: r.HasWarningRun, WarningScoresFinalized: r.WarningScoresFinalized, WarningLevels: levels, Flagged: int(r.Flagged)})
	}
	return result
}
