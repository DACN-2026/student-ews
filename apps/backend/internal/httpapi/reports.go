package httpapi

import (
	"bytes"
	"errors"
	"mime"
	"net/http"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/docx"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/xlsx"
)

func registerReportRoutes(routes *http.ServeMux, service *students.Service) {
	params := func(r *http.Request) (students.StatisticsParams, error) {
		query := r.URL.Query()
		params := students.StatisticsParams{ProgramCode: query.Get("program_code")}
		var err error
		for _, field := range []struct {
			name  string
			value *int64
		}{{"academic_term_id", &params.AcademicTermID}, {"cohort_id", &params.CohortID}, {"student_class_id", &params.StudentClassID}, {"specialization_id", &params.SpecializationID}} {
			if *field.value, err = optionalQueryID(query.Get(field.name)); err != nil {
				return params, err
			}
		}
		return params, nil
	}
	routes.HandleFunc("GET /reports/programs", func(w http.ResponseWriter, r *http.Request) {
		result, err := service.StatisticsPrograms(r.Context())
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"items": result})
	})
	routes.HandleFunc("GET /reports/statistics", func(w http.ResponseWriter, r *http.Request) {
		params, err := params(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		result, err := service.StatisticsReport(r.Context(), params)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	curriculumParams := func(r *http.Request) (students.CurriculumStatisticsParams, error) {
		scope, err := params(r)
		params := students.CurriculumStatisticsParams{StatisticsParams: scope, FrameworkCode: strings.TrimSpace(r.URL.Query().Get("framework_code")), Scope: r.URL.Query().Get("scope")}
		if params.Scope != "" && params.Scope != "COMMON" && params.Scope != "TRACK" {
			return params, students.ErrInvalid
		}
		return params, err
	}
	routes.HandleFunc("GET /reports/curriculum", func(w http.ResponseWriter, r *http.Request) {
		params, err := curriculumParams(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		result, err := service.CurriculumStatistics(r.Context(), params)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /reports/curriculum/students", func(w http.ResponseWriter, r *http.Request) {
		params, err := curriculumParams(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		result, err := service.CurriculumStatisticsStudents(r.Context(), params, r.URL.Query().Get("metric"))
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /reports/statistics/students", func(w http.ResponseWriter, r *http.Request) {
		params, err := params(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		result, err := service.StatisticsStudents(r.Context(), params, r.URL.Query().Get("metric"))
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	// Exports use the parameters of their report (SPEC 16).
	routes.HandleFunc("GET /reports/statistics/export", func(w http.ResponseWriter, r *http.Request) {
		params, err := params(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		export, err := service.StatisticsExport(r.Context(), params)
		writeExport(w, r, service, export, err)
	})
	routes.HandleFunc("GET /reports/statistics/students/export", func(w http.ResponseWriter, r *http.Request) {
		params, err := params(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		export, err := service.StatisticsStudentsExport(r.Context(), params, r.URL.Query().Get("metric"))
		writeExport(w, r, service, export, err)
	})
	routes.HandleFunc("GET /reports/curriculum/export", func(w http.ResponseWriter, r *http.Request) {
		params, err := curriculumParams(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		export, err := service.CurriculumExport(r.Context(), params)
		writeExport(w, r, service, export, err)
	})
	routes.HandleFunc("GET /reports/curriculum/students/export", func(w http.ResponseWriter, r *http.Request) {
		params, err := curriculumParams(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		export, err := service.CurriculumStudentsExport(r.Context(), params, r.URL.Query().Get("metric"))
		writeExport(w, r, service, export, err)
	})
}

// writeExport logs the export, then sends the workbook or document; a file is never sent without
// its log entry.
func writeExport(w http.ResponseWriter, r *http.Request, service *students.Service, export students.ReportExport, err error) {
	if err != nil {
		writeReportError(w, r, err)
		return
	}
	var body bytes.Buffer
	contentType := "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	if export.Document != nil {
		contentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
		err = docx.Write(&body, export.Document)
	} else {
		err = xlsx.Write(&body, export.Sheets)
	}
	if err != nil {
		writeReportError(w, r, err)
		return
	}
	if err := service.RecordExport(r.Context(), export, requestIDFrom(r.Context())); err != nil {
		writeReportError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": export.FileName}))
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(body.Bytes())
}

func writeReportError(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, students.ErrInvalid) {
		message := "Tham số báo cáo không hợp lệ."
		if err.Error() != students.ErrInvalid.Error() {
			message = strings.TrimPrefix(err.Error(), students.ErrInvalid.Error()+": ")
		}
		writeError(w, r, 400, "validation_error", message, nil)
		return
	}
	writeError(w, r, 503, "service_unavailable", "Không thể lập báo cáo lúc này.", nil)
}
