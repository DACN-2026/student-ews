package database

import (
	"context"
	"testing"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/config"
	dbgen "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

func TestCurrentDatabase(t *testing.T) {
	cfg, err := config.Load()
	if err != nil {
		t.Skip("set database environment to run the PostgreSQL integration check")
	}
	if cfg.DBName != "academic360_test" {
		t.Skip("PostgreSQL integration check only runs against academic360_test")
	}

	pool, err := NewPool(context.Background(), cfg)
	if err != nil {
		t.Fatalf("create test database pool: %v", err)
	}
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	queries := dbgen.New(pool)
	databaseName, err := queries.CurrentDatabase(ctx)
	if err != nil {
		t.Fatalf("read current database: %v", err)
	}
	if databaseName != "academic360_test" {
		t.Fatalf("connected to %q, want academic360_test", databaseName)
	}
}
