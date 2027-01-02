package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPreviewFrameHeaders(t *testing.T) {
	a, handler := newHTTPTestApp(t)
	project := insert(a.db, "INSERT INTO projects(name,email,created_at,access_enabled) VALUES(?,?,?,1)", "Projet", "client@example.com", now())
	cookie := func(session Session) *http.Cookie {
		t.Helper()
		w := httptest.NewRecorder()
		a.issueSession(w, httptest.NewRequest(http.MethodGet, "/", nil), session, unix()+3600)
		for _, c := range w.Result().Cookies() {
			if c.Name == "vali_session" {
				return c
			}
		}
		t.Fatal("Session absente")
		return nil
	}
	admin := cookie(Session{Role: "admin"})
	client := cookie(Session{Role: "client", ProjectID: project})
	previewPath := fmt.Sprintf("/projet?preview=%d", project)

	check := func(name, path string, sessionCookie *http.Cookie, allowed bool) {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, path, nil)
		if sessionCookie != nil {
			r.AddCookie(sessionCookie)
		}
		w := runTestRequest(t, handler, r, http.StatusOK)
		expectedOptions := "DENY"
		expectedAncestors := "frame-ancestors 'none'"
		if allowed {
			expectedOptions = "SAMEORIGIN"
			expectedAncestors = "frame-ancestors 'self'"
		}
		if got := w.Header().Get("X-Frame-Options"); got != expectedOptions {
			t.Fatalf("%s: X-Frame-Options = %q, attendu %q", name, got, expectedOptions)
		}
		if got := w.Header().Get("Content-Security-Policy"); !strings.Contains(got, expectedAncestors) {
			t.Fatalf("%s: frame-ancestors absent de %q", name, got)
		}
	}

	check("aperçu administrateur", previewPath, admin, true)
	check("projet sans paramètre", "/projet", admin, false)
	check("autre route", fmt.Sprintf("/projets/%d?preview=%d", project, project), admin, false)
	check("sans session", previewPath, nil, false)
	check("session client", previewPath, client, false)
	check("projet invalide", "/projet?preview=invalid", admin, false)
	run(a.db, "UPDATE projects SET access_enabled=0 WHERE id=?", project)
	check("accès coupé", previewPath, admin, false)
}
