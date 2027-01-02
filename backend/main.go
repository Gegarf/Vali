package main

import (
	"bytes"
	"context"
	"database/sql"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"io"
	"io/fs"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

// Version is set by the release build (go build -ldflags '-X main.version=1.1.1').
var version = "1.1.1"

//go:embed all:dist/web
var webFiles embed.FS

type App struct {
	cfg        Config
	db         *sql.DB
	mu         sync.Mutex
	archiveMu  sync.Mutex
	dataRoot   string
	uploadSlot chan struct{}
	downloads  map[string]preparedDownload
}
type jsonHandler func(http.ResponseWriter, *http.Request) any

// gzippedAssets indexe les ressources dont le build a généré un voisin .gz,
// avec le type de contenu de la ressource d'origine. La compression est
// faite à la construction ; le serveur ne fait que lire les octets embarqués.
func gzippedAssets(web fs.FS) map[string]string {
	out := map[string]string{}
	_ = fs.WalkDir(web, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(name, ".gz") {
			return nil
		}
		original := strings.TrimSuffix(name, ".gz")
		typ := mime.TypeByExtension(path.Ext(original))
		if typ == "" {
			if data, err := fs.ReadFile(web, original); err == nil {
				typ = http.DetectContentType(data)
			}
		}
		out[original] = typ
		return nil
	})
	return out
}

// hashedAsset reports whether the build fingerprinted the file name
// (assets/index-<hash>.js|css), making a long immutable cache safe.
func hashedAsset(name string) bool {
	base := path.Base(name)
	ext := path.Ext(base)
	if ext != ".js" && ext != ".css" || !strings.HasPrefix(base, "index-") {
		return false
	}
	return len(strings.TrimSuffix(strings.TrimPrefix(base, "index-"), ext)) >= 8
}

func ok() Row { return Row{"ok": true} }

// Call under a.mu when resolving the root for an active request.
func (a *App) rootDir() string {
	if a.dataRoot != "" {
		return a.dataRoot
	}
	return a.cfg.DataDir
}

// Work files live apart from the active data so cleanups never interrupt a
// transfer in progress.
func workDir(root string) string {
	dir := filepath.Join(root, ".work")
	must(os.MkdirAll(dir, 0700))
	return dir
}

// Read JSON request bodies before taking any application lock.
func bufferJSON(w http.ResponseWriter, r *http.Request) {
	const limit = 1 << 20
	if r.ContentLength > limit {
		fail(413, "Corps de la requête trop volumineux.")
	}
	controller := http.NewResponseController(w)
	_ = controller.SetReadDeadline(time.Now().Add(5 * time.Second))
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		w.Header().Set("Connection", "close")
		var size *http.MaxBytesError
		var timeout net.Error
		if errors.As(err, &size) {
			fail(413, "Corps de la requête trop volumineux.")
		}
		if errors.As(err, &timeout) && timeout.Timeout() {
			fail(408, "Délai de lecture de la requête dépassé.")
		}
		bad("Données invalides.")
	}
	_ = controller.SetReadDeadline(time.Time{})
	r.Body = io.NopCloser(bytes.NewReader(raw))
}
func body(r *http.Request) Row {
	dec := json.NewDecoder(r.Body)
	v := Row{}
	if err := dec.Decode(&v); err != nil || v == nil {
		bad("Données invalides.")
	}
	var extra any
	if dec.Decode(&extra) != io.EOF {
		bad("Données invalides.")
	}
	return v
}
func pathID(r *http.Request) int64 {
	n, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || n < 1 || n > 9007199254740991 {
		bad("Identifiant invalide.")
	}
	return n
}
func respond(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Print("Erreur réponse JSON")
	}
}
func (a *App) previewFrameAllowed(r *http.Request) bool {
	if r.URL.Path != "/projet" || !r.URL.Query().Has("preview") {
		return false
	}
	id, err := strconv.ParseInt(r.URL.Query().Get("preview"), 10, 64)
	if err != nil || id <= 0 {
		return false
	}
	cookie, err := r.Cookie("vali_session")
	if err != nil || len(cookie.Value) != 64 {
		return false
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	row := first(a.db, `SELECT p.access_enabled FROM sessions s JOIN projects p ON p.id=?
 WHERE s.token_hash=? AND s.expires>? AND s.role='admin'`, id, digest(cookie.Value), unix())
	return row != nil && num(row["access_enabled"]) == 1
}

func (a *App) recoverHTTP(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if e := recover(); e != nil {
				if a, ok := e.(apiError); ok {
					respond(w, a.Status, Row{"error": a.Message})
				} else {
					log.Printf("Erreur interne: %v", e)
					respond(w, 500, Row{"error": "Erreur interne du serveur."})
				}
			}
		}()
		frameOptions, frameAncestors := "DENY", "'none'"
		if a.previewFrameAllowed(r) {
			frameOptions, frameAncestors = "SAMEORIGIN", "'self'"
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", frameOptions)
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-ancestors "+frameAncestors+"; base-uri 'self'; form-action 'self'")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Cache-Control", "private, no-store")
		}
		next.ServeHTTP(w, r)
	})
}
func (a *App) route(m *http.ServeMux, pattern string, h jsonHandler) {
	m.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
		// Serializes short DB operations; upload parsing and file streaming use separate handlers.
		result := func() any {
			a.mu.Lock()
			defer a.mu.Unlock()
			return h(w, r)
		}()
		respond(w, 200, result)
	})
}
func (a *App) handler() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		err := func() error {
			a.mu.Lock()
			defer a.mu.Unlock()
			return a.db.PingContext(r.Context())
		}()
		if err != nil {
			http.Error(w, "indisponible", 503)
			return
		}
		w.Header().Set("X-Vali-Version", version)
		w.Header().Set("Content-Type", "text/plain")
		fmt.Fprint(w, "ok")
	})
	a.route(m, "POST /api/login", a.login)
	a.route(m, "GET /api/setup", func(w http.ResponseWriter, r *http.Request) any {
		return Row{"required": a.setupRequired()}
	})
	a.route(m, "POST /api/setup", a.setupAdmin)
	a.route(m, "POST /api/logout", a.logout)
	a.route(m, "GET /api/session", func(w http.ResponseWriter, r *http.Request) any { return a.auth(r, false).public() })
	a.registerProjects(m)
	a.registerDocuments(m)
	a.registerSettings(m)
	m.HandleFunc("GET /api/downloads/{token}", a.downloadPreparedExport)
	web, err := fs.Sub(webFiles, "dist/web")
	must(err)
	index, err := fs.ReadFile(web, "index.html")
	must(err)
	indexTemplate, err := template.New("index").Parse(string(index))
	must(err)
	serveIndex := func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		identity := func() struct{ Name, Studio string } {
			a.mu.Lock()
			defer a.mu.Unlock()
			return struct{ Name, Studio string }{portalName(a.db), studioName(a.db)}
		}()
		_ = indexTemplate.Execute(w, identity)
	}
	m.HandleFunc("GET /{$}", serveIndex)
	m.HandleFunc("GET /projet", serveIndex)
	m.HandleFunc("GET /projets/{id}", serveIndex)
	m.HandleFunc("GET /documents/{id}", serveIndex)
	m.HandleFunc("GET /r/{token}", a.redeemClientLink)
	compressed := gzippedAssets(web)
	assets := http.FileServer(http.FS(web))
	m.HandleFunc("GET /assets/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/") {
			http.NotFound(w, r)
			return
		}
		name := strings.TrimPrefix(r.URL.Path, "/")
		f, err := web.Open(name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		stat, err := f.Stat()
		f.Close()
		if err != nil || stat.IsDir() {
			http.NotFound(w, r)
			return
		}
		// Les fichiers empreintés par le build sont immuables ; les autres
		// (logo, polices, vendor) restent revalidés toutes les heures.
		if hashedAsset(name) {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "public, max-age=3600")
		}
		w.Header().Add("Vary", "Accept-Encoding")
		if r.Method == http.MethodGet && r.Header.Get("Range") == "" &&
			strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			if typ, ok := compressed[name]; ok {
				gz, err := web.Open(name + ".gz")
				if err == nil {
					defer gz.Close()
					stat, _ := gz.Stat()
					w.Header().Set("Content-Type", typ)
					w.Header().Set("Content-Encoding", "gzip")
					w.Header().Set("Content-Length", strconv.FormatInt(stat.Size(), 10))
					_, _ = io.Copy(w, gz)
					return
				}
			}
		}
		assets.ServeHTTP(w, r)
	})
	return a.recoverHTTP(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, pattern := m.Handler(r)
		if pattern != "" && pattern != "POST /api/phases/{id}/documents" &&
			(r.Method == http.MethodPost || r.Method == http.MethodPatch || r.Method == http.MethodDelete) {
			bufferJSON(w, r)
		}
		m.ServeHTTP(w, r)
	}))
}
func main() {
	defer func() {
		if e := recover(); e != nil {
			log.Printf("Erreur: %v", e)
			os.Exit(1)
		}
	}()
	syscall.Umask(0077)
	if len(os.Args) > 1 && os.Args[1] == "--version" {
		fmt.Println(version)
		return
	}
	c := readConfig()
	if len(os.Args) > 1 {
		panic("Commande inconnue.")
	}
	root := c.DataDir
	c.DataDir = activeDataDir(root)
	db := initDB(c)
	a := &App{cfg: c, db: db, dataRoot: root, uploadSlot: make(chan struct{}, 1)}
	cleanupData(root, c.DataDir)
	must(os.RemoveAll(filepath.Join(root, ".work")))
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	var workers sync.WaitGroup
	workers.Go(func() { a.mailWorker(ctx) })
	workers.Go(func() { a.fileDeletionWorker(ctx) })
	workersDone := make(chan struct{})
	go func() {
		workers.Wait()
		close(workersDone)
	}()
	srv := &http.Server{Addr: net.JoinHostPort(c.Host, c.Port), Handler: a.handler(), ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 8 * time.Minute, WriteTimeout: 8 * time.Minute, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32768}
	serveDone := make(chan error, 1)
	go func() {
		log.Printf("Vali %s, écoute %s", version, srv.Addr)
		serveDone <- srv.ListenAndServe()
	}()
	var serveErr error
	select {
	case <-ctx.Done():
	case serveErr = <-serveDone:
	}
	stop()
	// Leave time for process exit before Compose's 30-second stop deadline.
	shutdown, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	shutdownErr := srv.Shutdown(shutdown)
	if shutdownErr != nil {
		_ = srv.Close()
		log.Print("Délai d’arrêt HTTP dépassé")
	}
	select {
	case <-workersDone:
		if shutdownErr == nil {
			_ = a.db.Close()
		}
	case <-shutdown.Done():
		log.Print("Délai d’arrêt des tâches de fond dépassé")
	}
	if serveErr != nil && !errors.Is(serveErr, http.ErrServerClosed) {
		panic(serveErr)
	}
}
