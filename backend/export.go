package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode"
)

func exportName(name string, id int64) string {
	name = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune(`<>:"/\|?*`, r) {
			return '_'
		}
		return r
	}, name)
	runes := []rune(strings.Trim(name, " ."))
	if len(runes) > 60 {
		runes = runes[:60]
	}
	if len(runes) == 0 {
		return fmt.Sprintf("%d", id)
	}
	return fmt.Sprintf("%s [%d]", string(runes), id)
}

func (a *App) exportProject(w http.ResponseWriter, r *http.Request) {
	file, projectName := a.prepareProjectExport(r, pathID(r))
	a.serveExport(w, r, file, projectName+".zip", "application/zip")
}

func (a *App) prepareProjectExport(r *http.Request, p int64) (*os.File, string) {
	// Keep immutable originals available by linking them before the active
	// generation can change or the project can be deleted.
	var snapshot string
	defer func() { _ = os.RemoveAll(snapshot) }()
	var manifest Row
	var documents []Row
	var projectName string
	phaseNames := map[int64]string{}
	documentNames := map[int64]string{}
	func() {
		a.mu.Lock()
		defer a.mu.Unlock()
		s := a.admin(r, false)
		projectAccess(a.db, s, p)
		var err error
		snapshot, err = os.MkdirTemp(workDir(a.rootDir()), "project-")
		must(err)
		project := one(a.db, "SELECT id,name,email,created_at FROM projects WHERE id=?", p)
		projectName = exportName(str(project["name"]), p)
		phases := list(a.db, "SELECT * FROM phases WHERE project_id=? ORDER BY position,id", p)
		for _, phase := range phases {
			phaseNames[num(phase["id"])] = exportName(str(phase["name"]), num(phase["id"]))
		}
		documents = list(a.db, `SELECT d.id,d.phase_id,d.name,d.storage,d.pages,d.size,d.sha256,d.created_at,`+reviewLockedSQL+` AS locked
		 FROM documents d JOIN phases f ON f.id=d.phase_id WHERE f.project_id=? ORDER BY d.id`, p)
		// Deux requêtes ensemblistes au lieu d'une paire par document : le
		// verrou global n'est pas retenu pendant D allers-retours SQL.
		commentsByDocument := map[int64][]Row{}
		for _, c := range list(a.db, `SELECT m.id,m.document_id,m.page,m.x,m.y,m.author,m.role,m.created_at,m.body,m.edited_at,
		 ROW_NUMBER() OVER(PARTITION BY m.document_id ORDER BY m.id) AS number,
		 CASE WHEN m.role=? AND (m.role='admin' OR (m.owner_hash=? AND m.author=?)) THEN 1 ELSE 0 END AS mine
		 FROM comments m JOIN documents d ON d.id=m.document_id JOIN phases f ON f.id=d.phase_id
		 WHERE f.project_id=? ORDER BY m.id`, s.Role, "", s.Name, p) {
			if num(c["page"]) == 0 {
				delete(c, "x")
				delete(c, "y")
			}
			delete(c, "mine")
			id := num(c["document_id"])
			commentsByDocument[id] = append(commentsByDocument[id], c)
		}
		decisionsByDocument := map[int64][]Row{}
		for _, decision := range list(a.db, `SELECT s.* FROM decisions s JOIN documents d ON d.id=s.document_id
		 JOIN phases f ON f.id=d.phase_id WHERE f.project_id=? ORDER BY s.id`, p) {
			id := num(decision["document_id"])
			decisionsByDocument[id] = append(decisionsByDocument[id], decision)
		}
		for _, d := range documents {
			storage := str(d["storage"])
			if !storageName.MatchString(storage) {
				panic("Nom PDF invalide")
			}
			must(os.Link(filepath.Join(a.cfg.DataDir, "pdf", storage), filepath.Join(snapshot, storage)))
			id := num(d["id"])
			documentNames[id] = exportName(str(d["name"]), id)
			comments := commentsByDocument[id]
			if comments == nil {
				comments = []Row{}
			}
			d["comments"] = comments
			decisions := decisionsByDocument[id]
			if decisions == nil {
				decisions = []Row{}
			}
			d["decisions"] = decisions
		}
		manifest = Row{"portal_name": portalName(a.db), "studio_name": studioName(a.db), "project": project, "phases": phases, "documents": documents}
	}()
	defer a.reservePDFWork()()
	file := temporaryExport(snapshot, ".project-export-*.zip")
	complete := false
	defer func() {
		if !complete {
			_ = file.Close()
		}
	}()
	z := zip.NewWriter(file)
	defer z.Close()
	for _, d := range documents {
		storage := str(d["storage"])
		path := filepath.Join(snapshot, storage)
		folder := phaseNames[num(d["phase_id"])] + "/" + documentNames[num(d["id"])]
		name := folder + "/original.pdf"
		d["file"] = name
		delete(d, "storage")
		func() {
			original, err := os.Open(path)
			must(err)
			defer original.Close()
			entry, err := z.Create(name)
			must(err)
			checksum := sha256.New()
			_, err = io.Copy(io.MultiWriter(entry, checksum), original)
			must(err)
			if hex.EncodeToString(checksum.Sum(nil)) != str(d["sha256"]) {
				fail(409, "L’empreinte d’un PDF a changé. Vérifiez le fichier original.")
			}
			comments := d["comments"].([]Row)
			decisions := d["decisions"].([]Row)
			if len(comments) == 0 && len(decisions) == 0 {
				return
			}
			name := folder + "/annote.pdf"
			entry, err = z.Create(name)
			must(err)
			_, err = original.Seek(0, io.SeekStart)
			must(err)
			createAnnotatedPDF(r.Context(), original, comments, decisions, entry)
			d["annotated_file"] = name
		}()
	}
	entry, err := z.Create("projet.json")
	must(err)
	encoder := json.NewEncoder(entry)
	encoder.SetIndent("", "  ")
	must(encoder.Encode(manifest))
	must(z.Close())
	_, err = file.Seek(0, io.SeekStart)
	must(err)
	complete = true
	return file, projectName
}
