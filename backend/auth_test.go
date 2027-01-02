package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAdminLoginRateLimit(t *testing.T) {
	tests := []struct {
		name        string
		trustProxy  bool
		remote      string
		otherRemote string
		forwarded   string
	}{
		{"option désactivée", false, "10.0.0.2:4000", "10.0.0.3:4000", ""},
		{"pair public", true, "192.0.2.2:4000", "192.0.2.3:4000", ""},
		{"proxy privé autorisé", true, "10.0.0.2:4000", "10.0.0.2:4000", "192.0.2.4"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			a, handler := newHTTPTestApp(t)
			a.cfg.TrustedProxy = tt.trustProxy
			login := func(remote, spoofed, forwarded, json string, status int) {
				t.Helper()
				r := httptest.NewRequest(http.MethodPost, "/api/login", strings.NewReader(json))
				r.RemoteAddr = remote
				r.Header.Add("X-Forwarded-For", spoofed)
				if forwarded != "" {
					r.Header.Add("X-Forwarded-For", "192.0.2.99, "+forwarded)
				}
				runTestRequest(t, handler, r, status)
			}
			const wrong = `{"password":"incorrect"}`
			const valid = `{"password":"Mot-de-passe-Test-2026"}`
			for i := 0; i < 15; i++ {
				login(tt.remote, "198.51.100.10", tt.forwarded, wrong, 401)
			}
			login(tt.remote, "198.51.100.11", tt.forwarded, valid, 429)

			otherForwarded := tt.forwarded
			if otherForwarded != "" {
				otherForwarded = "192.0.2.5"
			}
			login(tt.otherRemote, "198.51.100.10", otherForwarded, wrong, 401)
			login(tt.otherRemote, "198.51.100.10", otherForwarded, valid, 200)
			if rows := list(a.db, "SELECT bucket FROM login_attempts"); len(rows) != 1 {
				t.Fatalf("Une seule IP doit conserver son compteur après la connexion, trouvé %d", len(rows))
			}
			login(tt.remote, "198.51.100.12", tt.forwarded, valid, 429)
		})
	}
}

func TestPasswordAndHash(t *testing.T) {
	hash := hashPassword("Mot-de-passe-Test-2026")
	if !verifyPassword("Mot-de-passe-Test-2026", hash) || verifyPassword("faux", hash) || verifyPassword("x", "invalid") {
		t.Fatal("vérification incorrecte")
	}
}

func TestInitialPasswordAndPersistence(t *testing.T) {
	data := t.TempDir()
	db := initDB(Config{DataDir: data})
	h := str(one(db, "SELECT value FROM settings WHERE key='admin_hash'")["value"])
	if h != "" {
		t.Fatal("un mot de passe existe avant l'initialisation")
	}
	db.Close()
	db = initDB(Config{DataDir: data, AdminPassword: "Mot-de-passe-Initial-Perso-2026"})
	if str(one(db, "SELECT value FROM settings WHERE key='admin_hash'")["value"]) != "" {
		t.Fatal("la configuration a modifié une base existante")
	}
	changed := hashPassword("Mot-de-passe-Personnalise-2026")
	run(db, "UPDATE settings SET value=? WHERE key='admin_hash'", changed)
	db.Close()
	db = initDB(Config{DataDir: data})
	defer db.Close()
	current := str(one(db, "SELECT value FROM settings WHERE key='admin_hash'")["value"])
	if current != changed {
		t.Fatal("le mot de passe personnalisé a été réinitialisé")
	}
	custom := initDB(Config{DataDir: t.TempDir(), AdminPassword: "Mot-de-passe-Initial-Perso-2026"})
	defer custom.Close()
	override := str(one(custom, "SELECT value FROM settings WHERE key='admin_hash'")["value"])
	if !verifyPassword("Mot-de-passe-Initial-Perso-2026", override) {
		t.Fatal("surcharge ADMIN_PASSWORD incorrecte")
	}
}
