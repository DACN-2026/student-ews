SHELL := /bin/bash
TOOLS_DIR := $(CURDIR)/.tools/bin
SQLC_VERSION := v1.31.1
GOOSE_VERSION := v3.24.3

.PHONY: tools frontend-install frontend backend dev db-status db-up db-generate sqlc-check openapi-check frontend-check backend-check test build check

tools:
	mkdir -p "$(TOOLS_DIR)"
	GOBIN="$(TOOLS_DIR)" go install github.com/sqlc-dev/sqlc/cmd/sqlc@$(SQLC_VERSION)
	GOBIN="$(TOOLS_DIR)" go install github.com/pressly/goose/v3/cmd/goose@$(GOOSE_VERSION)

frontend-install:
	cd apps/frontend && pnpm install --frozen-lockfile

frontend:
	cd apps/frontend && pnpm dev

backend:
	cd apps/backend && direnv exec . go run ./cmd/api

dev:
	@set -e; \
		(cd apps/backend && exec direnv exec . go run ./cmd/api) & backend_pid=$$!; \
		(cd apps/frontend && exec pnpm dev) & frontend_pid=$$!; \
		trap 'kill $$backend_pid $$frontend_pid 2>/dev/null || true; wait $$backend_pid $$frontend_pid 2>/dev/null || true' EXIT INT TERM; \
		wait -n $$backend_pid $$frontend_pid

db-status:
	cd apps/backend && direnv exec . bash -c 'GOOSE_DBSTRING="$$(python3 ../../scripts/database_url.py)" "$(TOOLS_DIR)/goose" -dir ../db/migrations postgres status'

db-up:
	cd apps/backend && direnv exec . bash -c 'GOOSE_DBSTRING="$$(python3 ../../scripts/database_url.py)" "$(TOOLS_DIR)/goose" -dir ../db/migrations postgres up'

db-generate:
	"$(TOOLS_DIR)/sqlc" generate -f apps/db/sqlc.yaml

sqlc-check:
	"$(TOOLS_DIR)/sqlc" diff -f apps/db/sqlc.yaml

openapi-check:
	cd apps/frontend && pnpm exec redocly lint ../backend/api/openapi.yaml

frontend-check:
	cd apps/frontend && pnpm lint && pnpm typecheck && pnpm test && pnpm build

backend-check:
	cd apps/backend && test -z "$$(gofmt -l .)" && go vet ./... && go test ./... && go build ./...

test:
	cd apps/frontend && pnpm test
	cd apps/backend && go test ./...

build:
	cd apps/frontend && pnpm build
	cd apps/backend && go build ./...

check: sqlc-check openapi-check frontend-check backend-check
