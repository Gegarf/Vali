package main

import (
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	Host, Port, PublicURL, DataDir, AdminPassword string
	SecureCookie, TrustedProxy                    bool
}

func env(k, def string) string {
	if v, ok := os.LookupEnv(k); ok {
		return v
	}
	return def
}
func readConfig() Config {
	_ = godotenv.Load()
	data, err := filepath.Abs(env("DATA_DIR", "data"))
	must(err)
	portValue := env("PORT", "8088")
	publicURL := env("PUBLIC_URL", "http://localhost:"+portValue)
	c := Config{
		Host: env("HOST", "127.0.0.1"), Port: portValue, PublicURL: strings.TrimRight(publicURL, "/"),
		DataDir: data, AdminPassword: env("ADMIN_PASSWORD", ""), SecureCookie: env("SECURE_COOKIE", "0") == "1",
		TrustedProxy: env("TRUSTED_PROXY", "false") == "true",
	}
	port, err := strconv.Atoi(c.Port)
	if err != nil || port < 1 || port > 65535 {
		panic(fmt.Errorf("PORT invalide"))
	}
	if publicURL == "" {
		return c
	}
	u, err := url.Parse(c.PublicURL)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		panic(fmt.Errorf("PUBLIC_URL invalide"))
	}
	if u.Scheme == "https" {
		c.SecureCookie = true
	}
	return c
}

func (c Config) requestURL(r *http.Request) string {
	if c.PublicURL != "" {
		return c.PublicURL
	}
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	}
	return (&url.URL{Scheme: scheme, Host: r.Host}).String()
}

// The active directory pointer is replaced atomically only after an entire
// archive has been extracted and validated. Installations that imported data
// before the transfer feature was removed keep resolving their generation.
var generationName = regexp.MustCompile(`^import-[0-9]+$`)

func activeDataDir(root string) string {
	name, err := os.ReadFile(filepath.Join(root, "active-data"))
	if os.IsNotExist(err) {
		return root
	}
	must(err)
	if !generationName.Match(name) {
		panic("Dossier de données actif invalide")
	}
	dir := filepath.Join(root, string(name))
	if _, err := os.Stat(filepath.Join(dir, databaseName)); err != nil {
		panic("Base active absente")
	}
	return dir
}

func cleanupData(root, active string) {
	entries, err := os.ReadDir(root)
	must(err)
	for _, entry := range entries {
		name := entry.Name()
		path := filepath.Join(root, name)
		if path == active {
			continue
		}
		if generationName.MatchString(name) || strings.HasPrefix(name, ".archive-") ||
			(active != root && (name == databaseName || name == databaseName+"-wal" || name == databaseName+"-shm" || name == "pdf" || name == "smtp.json" || name == "share.key")) {
			if err := os.RemoveAll(path); err != nil {
				log.Print("Nettoyage des anciennes données en attente")
			}
		}
	}
}
