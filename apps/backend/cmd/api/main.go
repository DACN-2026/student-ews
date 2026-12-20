package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/access"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/activityapi"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/catalog"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/config"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/googleauth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/httpapi"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(logger); err != nil {
		logger.Error("application stopped", slog.String("error", err.Error()))
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	pool, err := database.NewPool(context.Background(), cfg)
	if err != nil {
		return err
	}
	defer pool.Close()

	authService, err := auth.NewService(pool)
	if err != nil {
		return err
	}
	bootstrapCtx, bootstrapCancel := context.WithTimeout(context.Background(), 10*time.Second)
	if err := authService.Bootstrap(bootstrapCtx, cfg.AdminUsername, cfg.AdminPassword); err != nil {
		bootstrapCancel()
		return err
	}
	bootstrapCancel()
	cfg.AdminPassword = ""
	var googleClient *googleauth.Client
	if cfg.GoogleClientID != "" {
		googleClient = googleauth.NewClient(cfg.GoogleClientID, cfg.GoogleClientSecret, cfg.AppOrigin+"/api/v1/auth/google/callback")
	}

	activities := activityapi.New(cfg.ActivityAPIURL, cfg.ActivityAPIKey)
	server := &http.Server{
		Addr: ":" + strconv.Itoa(int(cfg.APIPort)),
		Handler: httpapi.New(pool, logger, httpapi.AuthOptions{
			Service:                authService,
			CatalogService:         catalog.NewService(pool),
			CurriculumService:      curriculum.NewService(pool),
			StudentService:         students.NewService(pool).WithActivities(activities),
			AcademicWarningService: academicwarning.NewService(pool).WithActivities(activities),
			AccessService:          access.NewService(pool),
			GoogleClient:           googleClient,
			Origin:                 cfg.AppOrigin,
			SessionCookieSecure:    cfg.SessionCookieSecure,
		}),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			logger.Error("HTTP server shutdown failed", slog.String("error", err.Error()))
		}
	}()

	logger.Info("HTTP server listening", slog.String("address", server.Addr))
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
