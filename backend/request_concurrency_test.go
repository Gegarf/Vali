package main

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type blockedRequestBody struct {
	io.Reader
	started chan struct{}
	release chan struct{}
}

func (b *blockedRequestBody) Read(p []byte) (int, error) {
	select {
	case <-b.started:
	default:
		close(b.started)
	}
	<-b.release
	return b.Reader.Read(p)
}

type blockedResponse struct {
	*httptest.ResponseRecorder
	started chan struct{}
	release chan struct{}
}

func (w *blockedResponse) Write(p []byte) (int, error) {
	select {
	case <-w.started:
	default:
		close(w.started)
	}
	<-w.release
	return w.ResponseRecorder.Write(p)
}

func newHTTPTestApp(t *testing.T) (*App, http.Handler) {
	t.Helper()
	root := t.TempDir()
	cfg := Config{DataDir: root, AdminPassword: "Mot-de-passe-Test-2026"}
	a := &App{cfg: cfg, db: initDB(cfg), dataRoot: root}
	t.Cleanup(func() { a.db.Close() })
	return a, a.handler()
}

func awaitTestSignal(t *testing.T, signal <-chan struct{}) {
	t.Helper()
	select {
	case <-signal:
	case <-time.After(3 * time.Second):
		t.Fatal("Délai dépassé")
	}
}

func runTestRequest(t *testing.T, h http.Handler, r *http.Request, status int) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	done := make(chan struct{})
	go func() {
		defer close(done)
		h.ServeHTTP(w, r)
	}()
	awaitTestSignal(t, done)
	if w.Code != status {
		t.Fatalf("%s %s = %d, attendu %d : %s", r.Method, r.URL, w.Code, status, w.Body)
	}
	return w
}

func TestJSONBodyDoesNotHoldApplicationLocks(t *testing.T) {
	_, h := newHTTPTestApp(t)
	for _, path := range []string{"/api/login", "/api/settings/smtp/test"} {
		t.Run(path, func(t *testing.T) {
			b := &blockedRequestBody{strings.NewReader("{}"), make(chan struct{}), make(chan struct{})}
			r := httptest.NewRequest(http.MethodPost, path, b)
			done := make(chan struct{})
			defer awaitTestSignal(t, done)
			defer close(b.release)
			go func() {
				defer close(done)
				h.ServeHTTP(httptest.NewRecorder(), r)
			}()
			awaitTestSignal(t, b.started)
			runTestRequest(t, h, httptest.NewRequest(http.MethodGet, "/api/setup", nil), 200)
		})
	}
	// A chunked request can exceed the limit even without a Content-Length.
	r := httptest.NewRequest(http.MethodPost, "/api/login", strings.NewReader(strings.Repeat(" ", (1<<20)+1)))
	r.ContentLength = -1
	runTestRequest(t, h, r, 413)
}

func TestLastMailFailureIsAdminOnly(t *testing.T) {
	a, h := newHTTPTestApp(t)
	project := insert(a.db, "INSERT INTO projects(name,email,created_at) VALUES(?,?,?)", "Projet", "client@example.com", now())
	phase := insert(a.db, "INSERT INTO phases(project_id,name,position) VALUES(?,?,1)", project, "Étude")
	doc := insert(a.db, "INSERT INTO documents(phase_id,name,storage,pages,size,sha256,created_at) VALUES(?,?,?,?,?,?,?)", phase, "Plan", "test.pdf", 1, 1, digest("pdf"), now())
	addNotification := func(status string) {
		run(a.db, "INSERT INTO notifications(project_id,document_id,email,kind,status,created_at) VALUES(?,?,?,'document',?,?)", project, doc, "client@example.com", status, now())
	}
	addNotification("sent")
	addNotification("failed")
	cookie := func(s Session) *http.Cookie {
		w := httptest.NewRecorder()
		a.issueSession(w, httptest.NewRequest(http.MethodGet, "/", nil), s, unix()+3600)
		for _, c := range w.Result().Cookies() {
			if c.Name == "vali_session" {
				return c
			}
		}
		t.Fatal("Session absente")
		return nil
	}
	admin := cookie(Session{Role: "admin"})
	client := cookie(Session{Role: "client", ProjectID: project, Name: "client@example.com"})
	path := fmt.Sprintf("/api/projects/%d", project)
	get := func(path string, cookie *http.Cookie) string {
		r := httptest.NewRequest(http.MethodGet, path, nil)
		r.AddCookie(cookie)
		return runTestRequest(t, h, r, 200).Body.String()
	}
	if !strings.Contains(get(path, admin), `"last_email_status":"failed"`) {
		t.Fatal("Dernier échec d’envoi absent pour l’administration.")
	}
	for _, response := range []string{get(path, client), get(fmt.Sprintf("%s?preview=%d", path, project), admin)} {
		if strings.Contains(response, "last_email_status") || strings.Contains(response, "email_sent") {
			t.Fatal("Statut d’envoi visible dans l’espace client.")
		}
	}
	addNotification("pending")
	if strings.Contains(get(path, admin), "last_email_status") {
		t.Fatal("Un échec ancien est encore affiché après un nouvel envoi.")
	}
}
