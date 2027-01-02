package main

import (
	"fmt"
	"net/http"
)

var defaultPhases = []string{"Esquisse", "Avant-projet", "Projet", "Administratif", "Consultation des entreprises", "Chantier", "Réception"}

const projectShareStateSQL = `CASE
 WHEN p.share_started=0 AND p.access_enabled=1 THEN 'never'
 WHEN p.access_enabled=1 THEN 'active'
 WHEN p.share_started=1 OR p.share_nonce<>'' OR EXISTS(SELECT 1 FROM client_links l WHERE l.project_id=p.id) THEN 'cut'
 ELSE 'never' END`
const projectShareReusableSQL = `CASE WHEN p.share_nonce<>'' THEN 1 ELSE 0 END`

const projectSummarySQL = `SELECT p.id,p.name,p.email,p.created_at,p.access_enabled,p.art,
` + projectShareStateSQL + ` AS share_state,
 (SELECT COUNT(*) FROM documents d JOIN phases f ON d.phase_id=f.id WHERE f.project_id=p.id AND p.access_enabled=1 AND NOT ` + reviewLockedSQL + `) AS awaiting_client,
(SELECT COUNT(*) FROM phases f WHERE f.project_id=p.id) AS phases,
(SELECT COUNT(*) FROM documents d JOIN phases f ON d.phase_id=f.id WHERE f.project_id=p.id) AS documents,
(SELECT COUNT(*) FROM comments m JOIN documents d ON m.document_id=d.id JOIN phases f ON f.id=d.phase_id WHERE f.project_id=p.id) AS comments
FROM projects p ORDER BY p.created_at DESC`
const docSummarySQL = `SELECT d.id,d.phase_id,d.name,d.pages,d.size,d.created_at,` + reviewLockedSQL + ` AS locked,
(SELECT COUNT(*) FROM comments m WHERE m.document_id=d.id) AS comments,
EXISTS(SELECT 1 FROM notifications n WHERE n.document_id=d.id AND n.status='sent') AS email_sent,
(SELECT n.status FROM notifications n WHERE n.document_id=d.id ORDER BY n.id DESC LIMIT 1) AS last_email_status,
` + reviewStatusSQL + ` AS status FROM documents d`

// Variante client : les colonnes d'e-mail sont retirées de la réponse, autant
// ne pas exécuter leurs sous-requêtes pour rien.
const docSummaryClientSQL = `SELECT d.id,d.phase_id,d.name,d.pages,d.size,d.created_at,` + reviewLockedSQL + ` AS locked,
(SELECT COUNT(*) FROM comments m WHERE m.document_id=d.id) AS comments,
` + reviewStatusSQL + ` AS status FROM documents d`

// adminProject authentifie l'administrateur et vérifie l'accès au projet.
func (a *App) adminProject(r *http.Request) (Session, int64) {
	s, p := a.admin(r, true), pathID(r)
	projectAccess(a.db, s, p)
	return s, p
}

func (a *App) registerProjects(m *http.ServeMux) {
	a.route(m, "GET /api/reviews/pending", func(w http.ResponseWriter, r *http.Request) any {
		a.admin(r, false)
		return list(a.db, `SELECT s.id AS decision_id,d.id AS document_id,p.id AS project_id,p.name AS project_name,d.name AS document_name,
		 s.author AS client_email,s.created_at AS submitted_at FROM documents d JOIN phases f ON f.id=d.phase_id
		 JOIN projects p ON p.id=f.project_id JOIN decisions s ON s.id=(SELECT MAX(id) FROM decisions WHERE document_id=d.id)
		 WHERE s.status='submitted' ORDER BY s.id DESC`)
	})
	a.route(m, "GET /api/projects", func(w http.ResponseWriter, r *http.Request) any {
		a.admin(r, false)
		return list(a.db, projectSummarySQL)
	})
	a.route(m, "GET /api/phase-templates", func(w http.ResponseWriter, r *http.Request) any {
		a.admin(r, false)
		return defaultPhases
	})
	a.route(m, "POST /api/projects", a.createProject)
	a.route(m, "GET /api/projects/{id}", a.getProject)
	m.HandleFunc("GET /api/projects/{id}/export", a.exportProject)
	m.HandleFunc("DELETE /api/projects/{id}", a.purgeProject)
	a.route(m, "PATCH /api/projects/{id}", a.patchProject)
	a.route(m, "POST /api/projects/{id}/regenerate-link", func(w http.ResponseWriter, r *http.Request) any {
		s, p := a.adminProject(r)
		return transact(a.db, func(q Store) any {
			revokeClientAccessPermanently(q, p)
			run(q, "UPDATE projects SET access_enabled=1,share_started=1 WHERE id=?", p)
			audit(q, p, s.Name, "Lien client régénéré", "Anciens liens et sessions révoqués")
			return a.shareClientLink(q, p, a.cfg.requestURL(r))
		})
	})
	a.route(m, "POST /api/projects/{id}/revoke-access", func(w http.ResponseWriter, r *http.Request) any {
		s, p := a.adminProject(r)
		return transact(a.db, func(q Store) any {
			revokeClientAccess(q, p)
			audit(q, p, s.Name, "Accès client coupé", "Accès et sessions désactivés ; liens conservés")
			return ok()
		})
	})
	a.route(m, "POST /api/projects/{id}/share-link", func(w http.ResponseWriter, r *http.Request) any {
		s, p := a.adminProject(r)
		return transact(a.db, func(q Store) any {
			project := one(q, "SELECT access_enabled,share_nonce,share_started FROM projects WHERE id=?", p)
			if num(project["share_started"]) == 0 || num(project["access_enabled"]) == 0 {
				run(q, "UPDATE projects SET access_enabled=1,share_started=1 WHERE id=?", p)
				if num(project["share_started"]) == 0 {
					audit(q, p, s.Name, "Projet partagé", "Premier partage du lien client")
				} else if str(project["share_nonce"]) == "" {
					audit(q, p, s.Name, "Lien client créé", "Nouveau lien de partage")
				} else {
					audit(q, p, s.Name, "Accès client rétabli", "Lien existant réutilisé")
				}
			}
			return a.shareClientLink(q, p, a.cfg.requestURL(r))
		})
	})
	a.route(m, "POST /api/projects/{id}/phases", a.createPhase)
	a.route(m, "PATCH /api/phases/{id}", a.patchPhase)
	m.HandleFunc("DELETE /api/phases/{id}", a.purgePhase)
}
func (a *App) createProject(w http.ResponseWriter, r *http.Request) any {
	s, b := a.admin(r, true), body(r)
	if portalName(a.db) == "" || studioName(a.db) == "" {
		fail(409, "Configurez d’abord l’identité du portail.")
	}
	name, mail := clean(b["name"], 160), email(b["email"])
	return transact(a.db, func(q Store) any {
		p := insert(q, "INSERT INTO projects(name,email,created_at,access_enabled,share_started) VALUES(?,?,?,1,1)", name, mail, now())
		audit(q, p, s.Name, "Création du projet", name)
		result := a.shareClientLink(q, p, a.cfg.requestURL(r))
		result["id"] = p
		result["share_state"] = "active"
		return result
	})
}
func (a *App) getProject(w http.ResponseWriter, r *http.Request) any {
	s, p := a.readSession(r), pathID(r)
	projectAccess(a.db, s, p)
	project := one(a.db, "SELECT p.id,p.name,p.email,p.created_at,p.access_enabled,p.art,"+projectShareStateSQL+" AS share_state,"+projectShareReusableSQL+" AS share_reusable FROM projects p WHERE p.id=?", p)
	if s.Role != "admin" {
		delete(project, "access_enabled")
		delete(project, "share_state")
		delete(project, "share_reusable")
		delete(project, "art")
	}
	phases := list(a.db, "SELECT id,name,position FROM phases WHERE project_id=? ORDER BY position,id", p)
	summarySQL := docSummarySQL
	if s.Role != "admin" {
		summarySQL = docSummaryClientSQL
	}
	documents := list(a.db, summarySQL+" JOIN phases f ON f.id=d.phase_id WHERE f.project_id=? ORDER BY d.created_at DESC,d.id DESC", p)
	byPhase := make(map[int64][]Row, len(phases))
	for _, doc := range documents {
		phaseID := num(doc["phase_id"])
		delete(doc, "phase_id")
		if s.Role == "admin" && doc["last_email_status"] != "failed" {
			delete(doc, "last_email_status")
		}
		byPhase[phaseID] = append(byPhase[phaseID], doc)
	}
	visible := make([]Row, 0, len(phases))
	for _, f := range phases {
		docs := byPhase[num(f["id"])]
		if docs == nil {
			docs = []Row{}
		}
		f["documents"] = docs
		if s.Role == "admin" || len(docs) > 0 {
			visible = append(visible, f)
		}
	}
	project["phases"] = visible
	return project
}
func (a *App) patchProject(w http.ResponseWriter, r *http.Request) any {
	s, p := a.adminProject(r)
	b := body(r)
	return transact(a.db, func(q Store) any {
		if v, ok := b["name"]; ok {
			run(q, "UPDATE projects SET name=? WHERE id=?", clean(v, 160), p)
		}
		if v, ok := b["email"]; ok {
			address := email(v)
			changed, err := run(q, "UPDATE projects SET email=? WHERE id=? AND email<>?", address, p, address).RowsAffected()
			must(err)
			if changed != 0 {
				revokeClientAccessPermanently(q, p)
			}
		}
		if v, ok := b["art"]; ok {
			if v == nil {
				run(q, "UPDATE projects SET art=NULL WHERE id=?", p)
			} else if f, ok := v.(float64); !ok || f != float64(int64(f)) || f < 0 || f > 15 {
				fail(400, "Illustration invalide.")
			} else {
				run(q, "UPDATE projects SET art=? WHERE id=?", int64(f), p)
			}
		}
		audit(q, p, s.Name, "Paramètres du projet", "Modifiés par l’administration")
		return ok()
	})
}
func (a *App) createPhase(w http.ResponseWriter, r *http.Request) any {
	s, p := a.adminProject(r)
	b := body(r)
	name := clean(b["name"], 160)
	return transact(a.db, func(q Store) any {
		if first(q, "SELECT 1 FROM phases WHERE project_id=? AND name=?", p, name) != nil {
			fail(409, "Cette phase est déjà présente dans le projet.")
		}
		position := num(one(q, "SELECT COALESCE(MAX(position),0) AS position FROM phases WHERE project_id=?", p)["position"]) + 1
		if position > 9999 {
			fail(409, "Aucun ordre d’affichage disponible.")
		}
		f := insert(q, "INSERT INTO phases(project_id,name,position) VALUES(?,?,?)", p, name, position)
		audit(q, p, s.Name, "Ajout d’une phase", name)
		return Row{"id": f}
	})
}
func (a *App) patchPhase(w http.ResponseWriter, r *http.Request) any {
	s, f, b := a.admin(r, true), pathID(r), body(r)
	phase := one(a.db, "SELECT project_id FROM phases WHERE id=?", f)
	p := phase["project_id"]
	return transact(a.db, func(q Store) any {
		if v, ok := b["name"]; ok {
			name := clean(v, 160)
			if first(q, "SELECT 1 FROM phases WHERE project_id=? AND name=? AND id<>?", p, name, f) != nil {
				fail(409, "Cette phase est déjà présente dans le projet.")
			}
			run(q, "UPDATE phases SET name=? WHERE id=?", name, f)
		}
		if v, ok := b["position"]; ok {
			run(q, "UPDATE phases SET position=? WHERE id=?", integer(v, 1, 9999), f)
		}
		audit(q, p, s.Name, "Phase modifiée", fmt.Sprintf("Phase %d", f))
		return ok()
	})
}
