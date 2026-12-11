package curriculum

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// An action on a version that does not exist is a missing record, not an outage.
func TestPostgresMutateUnknownVersionIsNotFound(t *testing.T) {
	dsn := os.Getenv("CURRICULUM_TEST_DSN")
	if dsn == "" {
		t.Skip("set CURRICULUM_TEST_DSN to academic360_test with search_path=curriculum_verify")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	_, err = NewService(pool).Mutate(ctx, 999999999, Mutation{}, 1, "unknown-version")
	var refused *Error
	if !errors.As(err, &refused) || refused.Status != 404 {
		t.Fatalf("got %v, want not found", err)
	}
}
