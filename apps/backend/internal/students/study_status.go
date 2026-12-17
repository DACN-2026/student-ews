package students

import (
	"context"
	"encoding/json"
	"errors"
	"maps"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

// studyStatuses is the status code and name each kind of status decision leaves a student in.
var studyStatuses = map[int32][2]string{
	3: {"2", "Nghỉ học tạm thời"},
	4: {"1", "Còn học"},
	5: {"4", "Buộc thôi học"},
	7: {"3", "Thôi học"},
}

// syncStudyStatus sets a student's status from the latest status decision, as the source profile
// carries none. StudyStatusSource marks a status set here, so that it is removed again when the
// decisions behind it are cancelled; a status from an imported profile is otherwise left alone.
func syncStudyStatus(ctx context.Context, q *db.Queries, studentID, request string, actor int16) error {
	before, err := q.GetStudent(ctx, studentID)
	if err != nil {
		return err
	}
	current := map[string]any{}
	if err = json.Unmarshal(before.DetailData, &current); err != nil {
		return err
	}
	next := maps.Clone(current)
	kind, err := q.LatestStatusDecisionKind(ctx, before.ID)
	switch {
	case err == nil:
		next["StudyStatusID"], next["StudyStatusName"] = studyStatuses[kind][0], studyStatuses[kind][1]
		next["StudyStatusSource"] = "decision"
	case !errors.Is(err, pgx.ErrNoRows):
		return err
	case current["StudyStatusSource"] == "decision":
		delete(next, "StudyStatusID")
		delete(next, "StudyStatusName")
		delete(next, "StudyStatusSource")
	}
	if maps.Equal(current, next) {
		return nil
	}
	data, err := json.Marshal(next)
	if err != nil {
		return err
	}
	after, err := q.SetStudentDetail(ctx, db.SetStudentDetailParams{ID: before.ID, DetailData: data})
	if err != nil {
		return err
	}
	return audit(ctx, q, &before, after, "status_from_decision", request, actor)
}
