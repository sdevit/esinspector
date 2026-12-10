package main

import (
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/sdevit/esinspector/internal/httpapi"
	"github.com/sdevit/esinspector/internal/store"
)

var version = "dev"

func main() {
	addr := flag.String("listen", env("ESINSPECTOR_LISTEN", "127.0.0.1:8080"), "HTTP listen address (default is localhost for safety)")
	dbPath := flag.String("db", env("ESINSPECTOR_DB", defaultDB()), "SQLite database path")
	flag.Parse()
	st, err := store.Open(*dbPath)
	if err != nil {
		log.Fatal(err)
	}
	defer st.Close()
	api := httpapi.New(st)
	mux := http.NewServeMux()
	mux.Handle("/api/", api.Handler())
	mux.Handle("/", staticHandler())
	srv := &http.Server{Addr: *addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second}
	go func() {
		log.Printf("ESInspector %s listening on http://%s (database: %s)", version, *addr, *dbPath)
		if e := srv.ListenAndServe(); e != nil && e != http.ErrServerClosed {
			log.Fatal(e)
		}
	}()
	ch := make(chan os.Signal, 1)
	signal.Notify(ch, syscall.SIGINT, syscall.SIGTERM)
	<-ch
	_ = srv.Close()
}
func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
func defaultDB() string {
	home, e := os.UserHomeDir()
	if e != nil {
		return "./data/esinspector.db"
	}
	return filepath.Join(home, ".esinspector", "data.db")
}
