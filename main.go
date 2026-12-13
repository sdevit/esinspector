package main

import (
	"context"
	"flag"
	"log"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/sdevit/esinspector/internal/httpapi"
	"github.com/sdevit/esinspector/internal/infrastructure/metrics/embedded"
	"github.com/sdevit/esinspector/internal/infrastructure/persistence/sqlite"
	"github.com/sdevit/esinspector/internal/platform/config"
	platformhttp "github.com/sdevit/esinspector/internal/platform/httpclient"
	"github.com/sdevit/esinspector/internal/platform/httpserver"
)

var version = "dev"

func main() {
	addr := flag.String("listen", config.Env("INSPECTOR_LISTEN", "ESINSPECTOR_LISTEN", "127.0.0.1:8080"), "HTTP listen address (default is localhost for safety)")
	dbPath := flag.String("db", config.Env("INSPECTOR_DB", "ESINSPECTOR_DB", defaultDB()), "SQLite database path")
	metricsPath := flag.String("metrics-dir", config.Env("INSPECTOR_METRICS_DIR", "ESINSPECTOR_METRICS_DIR", ""), "embedded performance metrics directory (default: alongside SQLite database)")
	metricsRetention := flag.String("metrics-retention", config.Env("INSPECTOR_METRICS_RETENTION", "ESINSPECTOR_METRICS_RETENTION", "60m"), "performance history retention (5m to 6h)")
	flag.Parse()
	st, err := sqlite.Open(*dbPath)
	if err != nil {
		log.Fatal(err)
	}
	defer st.Close()
	proxyURL, err := st.GetAppSetting("proxy_url")
	if err != nil {
		log.Fatalf("load application settings: %v", err)
	}
	if err := platformhttp.SetGlobalProxy(proxyURL); err != nil {
		log.Fatalf("load global proxy: %v", err)
	}
	if *metricsPath == "" {
		base := filepath.Dir(*dbPath)
		if *dbPath == ":memory:" {
			base = "./data"
		}
		*metricsPath = filepath.Join(base, "performance-metrics")
	}
	retention, err := time.ParseDuration(*metricsRetention)
	if err != nil {
		log.Fatalf("invalid performance metrics retention %q: %v", *metricsRetention, err)
	}
	metricsStore, err := embedded.Open(*metricsPath, retention)
	if err != nil {
		log.Fatalf("open performance metrics storage: %v", err)
	}
	defer func() {
		if closeErr := metricsStore.Close(); closeErr != nil {
			log.Printf("close performance metrics storage: %v", closeErr)
		}
	}()
	api := httpapi.New(st, st, st, metricsStore)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	api.Start(ctx)
	app := httpserver.New(api.Handler(), staticHandler())
	listenErr := make(chan error, 1)
	go func() {
		log.Printf("Inspector %s listening on http://%s (database: %s, performance metrics: %s, retention: %s)", version, *addr, *dbPath, *metricsPath, metricsStore.PerformanceRetention())
		listenErr <- app.Listen(*addr)
	}()
	ch := make(chan os.Signal, 1)
	signal.Notify(ch, syscall.SIGINT, syscall.SIGTERM)
	defer signal.Stop(ch)
	select {
	case sig := <-ch:
		log.Printf("received %s, shutting down", sig)
	case listenErr := <-listenErr:
		if listenErr != nil {
			log.Printf("HTTP server stopped: %v", listenErr)
		}
	}
	cancel()
	api.Wait()
	if err := app.Shutdown(); err != nil {
		log.Printf("HTTP server shutdown: %v", err)
	}
}
func defaultDB() string {
	home, e := os.UserHomeDir()
	if e != nil {
		return "./data/esinspector.db"
	}
	return filepath.Join(home, ".esinspector", "data.db")
}
