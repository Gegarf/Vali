package main

import (
	"mime"
	"net/http"
	"os"
	"time"
)

type preparedDownload struct {
	file        *os.File
	name        string
	contentType string
	session     string
}

func (d preparedDownload) serve(w http.ResponseWriter, r *http.Request) {
	info, err := d.file.Stat()
	must(err)
	w.Header().Set("Content-Type", d.contentType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": d.name}))
	http.ServeContent(w, r, d.name, info.ModTime(), d.file)
}

// Keep the already generated file open for a single native download.
// The browser's preparation request receives only JSON, even for large files.
func (a *App) serveExport(w http.ResponseWriter, r *http.Request, file *os.File, name, contentType string) {
	retained := false
	defer func() {
		if !retained {
			_ = file.Close()
		}
	}()
	d := preparedDownload{file: file, name: name, contentType: contentType}
	if r.URL.Query().Get("prepare") != "1" {
		d.serve(w, r)
		return
	}

	token := randomHex(32)
	func() {
		a.mu.Lock()
		defer a.mu.Unlock()
		d.session = a.auth(r, false).TokenHash
		if err := r.Context().Err(); err != nil {
			return
		}
		if a.downloads == nil {
			a.downloads = make(map[string]preparedDownload)
		}
		a.downloads[token] = d
		retained = true
	}()
	if !retained {
		return
	}
	time.AfterFunc(2*time.Minute, func() {
		a.mu.Lock()
		defer a.mu.Unlock()
		if pending, ok := a.downloads[token]; ok {
			delete(a.downloads, token)
			_ = pending.file.Close()
		}
	})
	respond(w, http.StatusOK, Row{"url": "/api/downloads/" + token})
}

func (a *App) downloadPreparedExport(w http.ResponseWriter, r *http.Request) {
	// A same-origin frame can display a transfer error without navigating away
	// from the review. The attachment itself goes to the browser's download manager.
	w.Header().Set("X-Frame-Options", "SAMEORIGIN")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'self'")
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		fail(http.StatusMethodNotAllowed, "Méthode non autorisée.")
	}
	d := func() preparedDownload {
		a.mu.Lock()
		defer a.mu.Unlock()
		s := a.auth(r, false)
		token := r.PathValue("token")
		d, ok := a.downloads[token]
		if !ok || d.session != s.TokenHash {
			fail(http.StatusNotFound, "Téléchargement indisponible ou expiré.")
		}
		delete(a.downloads, token)
		return d
	}()
	defer d.file.Close()
	d.serve(w, r)
}
