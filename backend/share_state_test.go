package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestShareStatesAndLinkReactivation(t *testing.T) {
	cfg := Config{DataDir: t.TempDir(), PublicURL: "https://studio.example"}
	db := initDB(cfg)
	defer db.Close()
	a := &App{cfg: cfg, db: db}
	project := insert(db, "INSERT INTO projects(name,email,created_at,access_enabled) VALUES(?,?,?,0)", "Projet", "client@example.com", now())

	state := func() string {
		return str(one(db, "SELECT "+projectShareStateSQL+" AS state FROM projects p WHERE p.id=?", project)["state"])
	}
	reusable := func() int64 {
		return num(one(db, "SELECT "+projectShareReusableSQL+" AS reusable FROM projects p WHERE p.id=?", project)["reusable"])
	}
	location := func(link string) string {
		token := strings.TrimPrefix(link, cfg.PublicURL+"/r/")
		r := httptest.NewRequest(http.MethodGet, link, nil)
		r.SetPathValue("token", token)
		w := httptest.NewRecorder()
		a.redeemClientLink(w, r)
		return w.Header().Get("Location")
	}

	if state() != "never" || reusable() != 0 {
		t.Fatal("un projet sans lien doit être jamais partagé")
	}
	first := a.shareClientLink(db, project, cfg.PublicURL)
	run(db, "UPDATE projects SET access_enabled=1,share_started=1 WHERE id=?", project)
	if state() != "active" || location(str(first["link"])) != "/projet" {
		t.Fatal("le premier partage doit activer le projet")
	}

	revokeClientAccess(db, project)
	if state() != "cut" || reusable() != 1 || location(str(first["link"])) != "/projet?access=invalid" {
		t.Fatal("la coupure doit bloquer l’accès en conservant le lien")
	}
	run(db, "UPDATE projects SET access_enabled=1 WHERE id=?", project)
	second := a.shareClientLink(db, project, cfg.PublicURL)
	if str(second["link"]) != str(first["link"]) || location(str(second["link"])) != "/projet" {
		t.Fatal("la réactivation doit réutiliser exactement le même lien")
	}

	revokeClientAccessPermanently(db, project)
	if state() != "cut" || reusable() != 0 {
		t.Fatal("la révocation définitive doit effacer la réutilisabilité")
	}
	run(db, "UPDATE projects SET access_enabled=1 WHERE id=?", project)
	third := a.shareClientLink(db, project, cfg.PublicURL)
	if str(third["link"]) == str(first["link"]) || location(str(first["link"])) != "/projet?access=invalid" || location(str(third["link"])) != "/projet" {
		t.Fatal("la régénération doit invalider l’ancien lien et créer un nouveau lien")
	}
}
