package httpapi

import (
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	"github.com/jackc/pgx/v5/pgconn"
)

func registerCurriculumRoutes(mux *http.ServeMux, options AuthOptions) {
	s := options.CurriculumService
	if s == nil || options.Service == nil {
		return
	}
	api := http.NewServeMux()
	api.HandleFunc("GET /courses", func(w http.ResponseWriter, r *http.Request) {
		result, err := s.Courses(r.Context(), false)
		writeCurriculum(w, r, result, err)
	})
	api.HandleFunc("GET /course-items", func(w http.ResponseWriter, r *http.Request) {
		result, err := s.Courses(r.Context(), true)
		writeCurriculum(w, r, result, err)
	})
	api.HandleFunc("POST /courses", func(w http.ResponseWriter, r *http.Request) {
		var body curriculum.CourseRequest
		if !readCurriculum(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := s.SaveCourse(r.Context(), body, actor.AdminID, requestIDFrom(r.Context()))
		writeCurriculum(w, r, result, err)
	})

	for _, action := range []string{"preview", "confirm"} {
		api.HandleFunc("POST /courses/imports/"+action, func(w http.ResponseWriter, r *http.Request) {
			var body curriculum.CourseImportRequest
			if !readCurriculum(w, r, &body) {
				return
			}
			actor, _ := auth.ActorFromContext(r.Context())
			result, err := s.ImportCourses(r.Context(), body, action == "confirm", actor.AdminID, requestIDFrom(r.Context()))
			writeCurriculum(w, r, result, err)
		})
	}

	api.HandleFunc("GET /plans/overview", func(w http.ResponseWriter, r *http.Request) {
		majorID, e := strconv.ParseInt(r.URL.Query().Get("major_id"), 10, 64)
		cohortID, ce := strconv.ParseInt(r.URL.Query().Get("cohort_id"), 10, 64)
		var specializationID int64
		var se error
		if value := r.URL.Query().Get("specialization_id"); value != "" {
			specializationID, se = strconv.ParseInt(value, 10, 64)
		}
		if e != nil || ce != nil || se != nil || majorID <= 0 || cohortID <= 0 || specializationID < 0 {
			writeError(w, r, 400, "invalid_id", "Chọn ngành, khóa và chuyên ngành.", nil)
			return
		}
		result, err := s.PlanOverview(r.Context(), majorID, cohortID, specializationID)
		writeCurriculum(w, r, result, err)
	})
	api.HandleFunc("GET /plans/summary", func(w http.ResponseWriter, r *http.Request) {
		var cohortID int64
		if value := r.URL.Query().Get("cohort_id"); value != "" {
			var e error
			if cohortID, e = strconv.ParseInt(value, 10, 64); e != nil || cohortID <= 0 {
				writeError(w, r, 400, "invalid_id", "Khóa không hợp lệ.", nil)
				return
			}
		}
		result, err := s.PlanSummary(r.Context(), cohortID)
		writeCurriculum(w, r, result, err)
	})
	for _, action := range []string{"preview", "commit"} {
		api.HandleFunc("POST /plans/imports/"+action, func(w http.ResponseWriter, r *http.Request) {
			var body curriculum.PlanImportRequest
			if !readCurriculum(w, r, &body) {
				return
			}
			if action == "preview" {
				result, err := s.PreviewPlanImport(r.Context(), body)
				writeCurriculum(w, r, result, err)
			} else {
				actor, _ := auth.ActorFromContext(r.Context())
				result, err := s.CommitPlanImport(r.Context(), body, actor.AdminID, requestIDFrom(r.Context()))
				writeCurriculum(w, r, result, err)
			}
		})
		api.HandleFunc("POST /plans/clones/"+action, func(w http.ResponseWriter, r *http.Request) {
			var body curriculum.PlanCloneRequest
			if !readCurriculum(w, r, &body) {
				return
			}
			if action == "preview" {
				result, err := s.PreviewPlanClone(r.Context(), body)
				writeCurriculum(w, r, result, err)
			} else {
				actor, _ := auth.ActorFromContext(r.Context())
				result, err := s.CommitPlanClone(r.Context(), body, actor.AdminID, requestIDFrom(r.Context()))
				writeCurriculum(w, r, result, err)
			}
		})
	}
	api.HandleFunc("GET /versions", func(w http.ResponseWriter, r *http.Request) {
		kind := r.URL.Query().Get("kind")
		if kind != "" && kind != "FRAMEWORK" && kind != "APPLIED" && kind != "PLAN" {
			writeError(w, r, 400, "invalid_kind", "Loại chương trình không hợp lệ.", nil)
			return
		}
		page, e := queryInt32(r, "page", 1)
		size, se := queryInt32(r, "page_size", 20)
		if e != nil || se != nil || page < 1 || page > 1000000 || size < 1 || size > 100 {
			writeError(w, r, 400, "invalid_page", "Phân trang không hợp lệ.", nil)
			return
		}
		result, err := s.List(r.Context(), r.URL.Query().Get("kind"), page, size)
		writeCurriculum(w, r, result, err)
	})
	for _, action := range []string{"preview", "commit"} {
		api.HandleFunc("POST /imports/"+action, func(w http.ResponseWriter, r *http.Request) {
			var body curriculum.Request
			if !readCurriculum(w, r, &body) {
				return
			}
			if action == "preview" {
				result, err := s.Preview(r.Context(), body)
				writeCurriculum(w, r, result, err)
			} else {
				actor, _ := auth.ActorFromContext(r.Context())
				result, err := s.Commit(r.Context(), body, actor.AdminID, requestIDFrom(r.Context()))
				writeCurriculum(w, r, result, err)
			}
		})
	}
	api.HandleFunc("GET /versions/{id}", func(w http.ResponseWriter, r *http.Request) {
		versionID, err := pathID(r)
		if err != nil {
			writeCurriculum(w, r, nil, &curriculum.Error{Status: 400, Code: "invalid_id", Message: "ID không hợp lệ."})
			return
		}
		result, err := s.Get(r.Context(), versionID)
		writeCurriculum(w, r, result, err)
	})
	api.HandleFunc("POST /versions/{id}/actions", func(w http.ResponseWriter, r *http.Request) {
		versionID, err := pathID(r)
		if err != nil {
			writeError(w, r, 400, "invalid_id", "ID không hợp lệ.", nil)
			return
		}
		var body curriculum.Mutation
		if !readCurriculum(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := s.Mutate(r.Context(), versionID, body, actor.AdminID, requestIDFrom(r.Context()))
		writeCurriculum(w, r, result, err)
	})
	for _, view := range []string{"items", "history", "suggestions", "coverage", "export", "diff"} {
		api.HandleFunc("GET /versions/{id}/"+view, func(w http.ResponseWriter, r *http.Request) {
			versionID, err := pathID(r)
			if err != nil {
				writeError(w, r, 400, "invalid_id", "ID không hợp lệ.", nil)
				return
			}
			switch view {
			case "items":
				result, err := s.Items(r.Context(), versionID)
				writeCurriculum(w, r, result, err)
			case "history":
				result, err := s.History(r.Context(), versionID)
				writeCurriculum(w, r, result, err)
			case "suggestions":
				result, err := s.Suggestions(r.Context(), versionID)
				writeCurriculum(w, r, result, err)
			case "coverage":
				result, err := s.Coverage(r.Context(), versionID)
				writeCurriculum(w, r, result, err)
			case "diff":
				otherID, err := strconv.ParseInt(r.URL.Query().Get("other_id"), 10, 64)
				if err != nil || otherID <= 0 {
					writeError(w, r, 400, "invalid_id", "Chọn phiên bản đối chiếu.", nil)
					return
				}
				a, err := s.Get(r.Context(), versionID)
				if err != nil {
					writeCurriculum(w, r, nil, err)
					return
				}
				b, err := s.Get(r.Context(), otherID)
				if err != nil {
					writeCurriculum(w, r, nil, err)
					return
				}
				writeCurriculum(w, r, curriculum.Diff(a.Document, b.Document), nil)
			case "export":
				result, err := s.Get(r.Context(), versionID)
				if err != nil {
					writeCurriculum(w, r, nil, err)
					return
				}
				if r.URL.Query().Get("format") == "csv" {
					w.Header().Set("Content-Type", "text/csv; charset=utf-8")
					w.Header().Set("Content-Disposition", `attachment; filename="curriculum.csv"`)
					out := csv.NewWriter(w)
					_ = out.Write([]string{"semester", "code", "name", "credits", "requirement", "origin"})
					for _, item := range result.Document.Items {
						_ = out.Write([]string{strconv.Itoa(item.Semester), safeCSV(item.Code), safeCSV(item.Name), fmt.Sprint(item.Credits), item.Requirement, item.Origin})
					}
					out.Flush()
				} else {
					w.Header().Set("Content-Disposition", `attachment; filename="curriculum.json"`)
					writeCurriculum(w, r, result.Document, nil)
				}
			}
		})
	}
	mux.Handle("/curriculum/", requireAuth(options.Service, http.StripPrefix("/curriculum", api)))
}
func safeCSV(v string) string {
	trimmed := strings.TrimLeft(v, " \t\r\n")
	if len(trimmed) > 0 && strings.ContainsRune("=+-@", rune(trimmed[0])) || strings.HasPrefix(v, "\t") || strings.HasPrefix(v, "\r") {
		return "'" + v
	}
	return v
}

func readCurriculum(w http.ResponseWriter, r *http.Request, v any) bool {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<20))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(v); err != nil {
		writeError(w, r, 400, "invalid_payload", "JSON không hợp lệ hoặc vượt 32 MiB.", nil)
		return false
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		writeError(w, r, 400, "invalid_payload", "Chỉ chấp nhận một đối tượng JSON.", nil)
		return false
	}
	return true
}
func writeCurriculum(w http.ResponseWriter, r *http.Request, result any, err error) {
	if err != nil {
		var pgerr *pgconn.PgError
		if errors.As(err, &pgerr) && (pgerr.Code == "40001" || pgerr.Code == "23505") {
			writeError(w, r, 409, "revision_conflict", "Dữ liệu bị trùng hoặc đã thay đổi; vui lòng tải lại.", nil)
			return
		}
		var e *curriculum.Error
		if errors.As(err, &e) {
			writeError(w, r, e.Status, e.Code, e.Message, nil)
		} else {
			writeError(w, r, 503, "service_unavailable", "Không thể xử lý dữ liệu chương trình. Vui lòng thử lại.", nil)
		}
		return
	}
	writeJSON(w, 200, result)
}
