import type {
  Created,
  Notification,
  Phase,
  Project,
  ProjectBase,
  ProjectSummary,
  ReviewAlert,
} from "./types";
import {
  $,
  api,
  btn,
  count,
  copy,
  date,
  dateOnly,
  dialog,
  empty,
  es,
  exportLink,
  field,
  filteredProjects,
  rememberProject,
  renderRecentProjects,
  reviewsByProject,
  updateProjectNavigation,
  form,
  icon,
  isAdmin,
  modal,
  pill,
  previewURL,
  projectShareState,
  projectsRoot,
  showURL,
  shell,
  state,
  toast,
} from "./core";
import { closePDF } from "./viewer";
import { artPicker, projectArt, setProjectArt } from "./art";
import {
  communicationBar,
  refreshCommunicationBar,
  updateCommunicationBar,
} from "./communication";

let reviewAlerts: ReviewAlert[] = [];

dialog.addEventListener("close", () => {
  if (dialog.open) return;
  dialog.classList.remove("preview-dialog");
  const frame = dialog.querySelector<HTMLIFrameElement>(
    "iframe.client-preview-frame",
  );
  if (frame) frame.src = "about:blank";
});

let reviewPoll = false;
const collapsedPhasesKey = "vali-collapsed-phases";
const collapsedPhases = new Set<number>();
try {
  const saved: unknown = JSON.parse(
    sessionStorage.getItem(collapsedPhasesKey) ?? "[]",
  );
  if (Array.isArray(saved)) {
    for (const id of saved) {
      if (typeof id === "number" && Number.isSafeInteger(id))
        collapsedPhases.add(id);
    }
  }
} catch {
  // The phase controls still work in memory if browser storage is unavailable.
}

async function refreshReviewAlerts() {
  const notice = $("#reviewAlerts");
  if (!isAdmin()) {
    reviewAlerts = [];
    reviewsByProject.clear();
    notice.hidden = true;
    notice.innerHTML = "";
    return;
  }
  if (reviewPoll) return;
  reviewPoll = true;
  const session = state.auth;
  try {
    const next = await api<ReviewAlert[]>("/reviews/pending");
    if (state.auth !== session || !isAdmin()) return;
    const changed =
      next.length !== reviewAlerts.length ||
      next.some(
        (alert, index) => alert.decision_id !== reviewAlerts[index].decision_id,
      );
    reviewAlerts = next;
    reviewsByProject.clear();
    for (const { project_id } of reviewAlerts)
      reviewsByProject.set(
        project_id,
        (reviewsByProject.get(project_id) ?? 0) + 1,
      );
    notice.hidden = next.length === 0;
    if (changed)
      notice.innerHTML = next.length
        ? btn(
            "review-alerts",
            count(next.length, "retour client", "retours clients"),
            "bell",
            "review-alert-button",
          )
        : "";
    if (changed && state.view === "dashboard" && $("#projectsList"))
      renderProjects();
    else if (changed) updateProjectNavigation();
  } catch {
  } finally {
    reviewPoll = false;
  }
}

function reviewAlertsModal() {
  modal(
    "Retours clients",
    '<div class="stack">' +
      reviewAlerts
        .map(
          (r) =>
            '<div class="details"><strong>' +
            es(r.project_name) +
            "</strong><p>" +
            es(r.document_name) +
            "</p><small>" +
            es(r.client_email) +
            " · " +
            date(r.submitted_at) +
            '</small><div class="row">' +
            btn(
              "open-alert-doc",
              "Ouvrir la relecture",
              "plan",
              "small",
              'data-id="' + r.document_id + '"',
            ) +
            "</div></div>",
        )
        .join("") +
      "</div>",
  );
}

let projectFilter = "all";

const projectViewKey = "vali-project-view";
let projectView = "grid";
try {
  if (localStorage.getItem(projectViewKey) === "list") projectView = "list";
} catch {
  // Le mode grille reste le défaut sans stockage local.
}

function viewToggleLabel() {
  return projectView === "list" ? "Afficher en grille" : "Afficher en liste";
}

function syncViewToggle() {
  const toggle = $(".view-toggle");
  if (!toggle) return;
  toggle.innerHTML = icon(projectView === "list" ? "grid" : "list");
  toggle.title = viewToggleLabel();
  toggle.setAttribute("aria-label", viewToggleLabel());
}

function toggleProjectView() {
  projectView = projectView === "list" ? "grid" : "list";
  try {
    localStorage.setItem(projectViewKey, projectView);
  } catch {
    // Le choix reste en mémoire sans stockage local.
  }
  renderProjects();
}

async function dashboard(category?: string) {
  if (category && state.view === "dashboard" && $("#projectsList")) {
    projectFilter = category;
    renderProjects();
    return;
  }
  const token = ++state.navigationToken;
  const projects = await api<ProjectSummary[]>("/projects");
  if (token !== state.navigationToken) return;
  closePDF();
  state.projects = projects;
  projectFilter = category || "all";
  let content =
    '<div class="page-head"><div><h1>Vos projets</h1><p>Organisez les échanges et les validations de chaque projet.</p></div>' +
    btn("new-project", "Nouveau projet", "plus", "primary") +
    '</div><div class="metrics" id="projectMetrics">' +
    dashboardMetrics() +
    '</div><div class="section-head"><h2 id="projectsHeading">Tous les projets</h2><div class="row">' +
    btn(
      "toggle-project-view",
      "",
      projectView === "list" ? "grid" : "list",
      "icon view-toggle",
      'title="' + viewToggleLabel() + '" aria-label="' + viewToggleLabel() + '"',
    ) +
    '</div></div><div id="projectsList"></div>';
  shell(content, "<strong>Projets</strong>", "dashboard");
  renderProjects();
}

function dashboardMetrics() {
  const projects = state.projects;
  return (
    [
      ["Projets", projects.length, "folder"],
      [
        "Documents partagés",
        projects.reduce((total, p) => total + p.documents, 0),
        "plan",
      ],
      [
        "Remarques",
        projects.reduce((total, p) => total + p.comments, 0),
        "message",
      ],
    ] as const
  )
    .map(
      ([label, total, symbol]) =>
        '<div class="metric"><div class="row">' +
        icon(symbol) +
        "<small>" +
        label +
        '</small></div><div class="num">' +
        total +
        "</div></div>",
    )
    .join("");
}

async function refreshProjectView() {
  if (dialog.open || $(".phase.dragging")) return;
  const session = state.auth;
  const view = state.view;
  if (view === "dashboard") {
    const previous = state.projects;
    const projects = await api<ProjectSummary[]>("/projects");
    if (
      state.auth !== session ||
      state.view !== view ||
      state.projects !== previous ||
      dialog.open
    )
      return;
    if (JSON.stringify(projects) === JSON.stringify(previous)) return;
    state.projects = projects;
    $("#projectMetrics").innerHTML = dashboardMetrics();
    renderProjects();
  } else if (view === "project" && state.project) {
    const previous = state.project;
    const project = await api<Project>("/projects/" + previous.id);
    if (
      state.auth !== session ||
      state.view !== view ||
      state.project !== previous ||
      dialog.open ||
      $(".phase.dragging")
    )
      return;
    if (JSON.stringify(project) === JSON.stringify(previous)) return;
    state.project = project;
    // La barre de communication a déjà été rafraîchie par le cycle
    // de refresh() qui appelle refreshProjectView.
    renderProject(false);
  }
}

function renderProjects() {
  const filter = projectFilter;
  updateProjectNavigation(filter);
  renderRecentProjects();
  syncViewToggle();
  const projects = filteredProjects(filter);
  $("#projectsList").innerHTML = projects.length
    ? projectView === "list"
      ? projectRowsHTML(projects)
      : projectCardsHTML(projects)
    : empty(
        filter !== "all" ? "Aucun résultat" : "Votre premier projet",
        filter !== "all"
          ? "Aucun projet ne correspond à ce filtre."
          : "Créez un projet pour préparer ses phases et partager vos premiers PDF.",
        filter !== "all"
          ? ""
          : btn("new-project", "Créer un projet", "plus", "primary"),
      );
}

function pendingBadge(p: ProjectSummary) {
  const pending = reviewsByProject.get(p.id) ?? 0;
  return pending
    ? '<span class="review-project-badge">' +
        icon("bell") +
        count(pending, "retour client", "retours clients") +
        "</span>"
    : "";
}

function projectCardsHTML(projects: ProjectSummary[]) {
  return (
    '<div class="cards">' +
    projects
      .map(
        (p) =>
          '<button class="proj" data-action="open-project" data-id="' +
          p.id +
          '"><div class="proj-visual">' +
          projectArt(p.id, "grid") +
          '<div class="geometry"></div></div><div class="proj-body"><div class="spread"><h3>' +
          es(p.name) +
          "</h3>" +
          pendingBadge(p) +
          '</div><div class="proj-stats"><span>' +
          count(p.phases, "phase") +
          "</span><span>" +
          count(p.documents, "PDF", "PDF") +
          "</span><span>" +
          count(p.comments, "remarque") +
          "</span>" +
          accessBadge(p) +
          "</div></div></button>",
      )
      .join("") +
    "</div>"
  );
}

function projectRowsHTML(projects: ProjectSummary[]) {
  return (
    '<div class="proj-rows">' +
    projects
      .map(
        (p) =>
          '<button class="proj-row" data-action="open-project" data-id="' +
          p.id +
          '"><span class="proj-row-main">' +
          projectArt(p.id, "row") +
          '<span class="proj-row-name"><strong>' +
          es(p.name) +
          "</strong>" +
          pendingBadge(p) +
          '</span></span><span class="proj-row-info">' +
          count(p.phases, "phase") +
          " · " +
          count(p.documents, "PDF", "PDF") +
          " · " +
          count(p.comments, "remarque") +
          '</span><span class="proj-row-access">' +
          accessBadge(p) +
          "</span></button>",
      )
      .join("") +
    "</div>"
  );
}

function previewClient(id: number) {
  modal(
    "Aperçu client",
    '<div class="preview-frame"><iframe class="client-preview-frame" src="/projet?preview=' +
      id +
      '" title="Aperçu client du projet"></iframe></div>' +
      '<div class="dialog-foot">' +
      btn("close-dialog", "Fermer l’aperçu", "close") +
      "</div>",
  );
  dialog.classList.add("preview-dialog");
}

async function openProject(id: number) {
  const token = ++state.navigationToken;
  const project = await api<Project>("/projects/" + id);
  if (token !== state.navigationToken) return;
  closePDF();
  state.project = project;
  if (isAdmin()) rememberProject(id);
  showURL(isAdmin() ? "/projets/" + id : previewURL("/projet"));
  renderProject();
}

function renderProject(refreshBar = true) {
  const p = state.project!,
    admin = isAdmin(),
    phases = p.phases;
  const docs = phases.reduce((total, f) => total + f.documents.length, 0);
  let content =
    '<div class="page-head"><div class="row proj-head-main">' +
    projectArt(p.id, "head") +
    "<div><div class=\"eyebrow\">Projet</div><h1>" +
    es(p.name) +
    "</h1><p>" +
    (admin ? "" : es(p.email) + " · ") +
    count(docs, "document") +
    '</p></div></div><div class="row">' +
    (admin
      ? accessBadge(state.project!, true) +
        accessButton() +
        (p.access_enabled
          ? btn(
              "preview-client",
              "Aperçu client",
              "eye",
              "",
              'data-id="' + p.id + '"',
            )
          : "") +
        btn("project-edit", "Paramètres", "settings")
      : "") +
    '</div></div>' +
    (admin ? communicationBar(p) : "") +
    '<div class="section-head"><h2>' +
    (admin ? "Phases du projet" : "Documents partagés") +
    '</h2><div class="row">' +
    (admin ? btn("new-phase", "Ajouter une phase", "plus", "primary") : "") +
    '</div></div><div class="phase-grid">' +
    (phases.length
      ? phases.map(phaseHTML).join("")
      : empty(
          admin ? "Aucune phase pour le moment" : "Aucun document partagé",
          admin
            ? "Ajoutez une phase pour organiser vos documents."
            : "Les nouveaux documents à relire apparaîtront ici.",
          "",
          "folder",
        )) +
    "</div>";
  shell(
    content,
    projectsRoot() +
      icon("chevron") +
      "<strong>" +
      es(p.name) +
      "</strong>",
    "project",
  );
  if (admin && refreshBar) void refreshCommunicationBar(p.id);
  for (const { id } of phases) {
    const toggle = $("#phase-toggle-" + id);
    const documents = $("#phase-documents-" + id);
    const header = toggle.closest<HTMLElement>(".phase-head")!;
    header.onclick = (event) => {
      if ((event.target as Element).closest("[data-action]")) return;
      const collapsed = !documents.hidden;
      documents.hidden = collapsed;
      toggle.setAttribute("aria-expanded", String(!collapsed));
      if (collapsed) collapsedPhases.add(id);
      else collapsedPhases.delete(id);
      try {
        sessionStorage.setItem(
          collapsedPhasesKey,
          JSON.stringify([...collapsedPhases]),
        );
      } catch {
        // Keep the new state in memory.
      }
    };
  }
  if (admin) {
    for (const phase of document.querySelectorAll<HTMLElement>(
      ".phase[data-phase-id]",
    )) {
      phase.ondragover = (event) => {
        if (!event.dataTransfer?.types.includes("Files")) return;
        event.preventDefault();
        phase.classList.add("dragging");
      };
      phase.ondragleave = (event) => {
        if (!phase.contains(event.relatedTarget as Node))
          phase.classList.remove("dragging");
      };
      phase.ondrop = (event) => {
        event.preventDefault();
        phase.classList.remove("dragging");
        if (event.dataTransfer?.files.length)
          uploadModal(Number(phase.dataset.phaseId), event.dataTransfer.files);
      };
    }
  }
}

function phaseHTML(f: Phase) {
  const collapsed = collapsedPhases.has(f.id);
  const awaitingClient = f.documents.filter((doc) => !doc.locked).length;
  return (
    '<section class="phase" data-phase-id="' +
    f.id +
    '"><div class="phase-head"><div class="phase-summary"><div class="phase-num">' +
    String(f.position).padStart(2, "0") +
    '</div><div class="phase-title"><h3 id="phase-name-' +
    f.id +
    '">' +
    es(f.name) +
    "</h3><small>" +
    count(f.documents.length, "document") +
    (awaitingClient
      ? " · <strong>" + awaitingClient + " à valider</strong>"
      : "") +
    '</small></div><button type="button" class="phase-toggle" id="phase-toggle-' +
    f.id +
    '" aria-labelledby="phase-name-' +
    f.id +
    '" aria-controls="phase-documents-' +
    f.id +
    '" aria-expanded="' +
    !collapsed +
    '">' +
    icon("chevron") +
    "</button></div>" +
    (isAdmin()
      ? btn(
          "upload",
          "Ajouter un PDF",
          "upload",
          "small",
          'data-id="' + f.id + '"',
        ) +
        btn(
          "phase-edit",
          "",
          "edit",
          "icon",
          'data-id="' +
            f.id +
            '" title="Paramètres de phase" aria-label="Modifier la phase"',
        )
      : "") +
    '</div><div id="phase-documents-' +
    f.id +
    '"' +
    (collapsed ? " hidden" : "") +
    ">" +
    (f.documents.length
      ? '<div class="doc-list">' +
        f.documents
          .map(
            (d) =>
              '<div class="doc-row" role="button" tabindex="0" data-action="open-doc" data-id="' +
              d.id +
              '"><div class="doc-icon">' +
              icon("plan") +
              '</div><div class="doc-info"><strong>' +
              es(d.name) +
              "</strong><small>" +
              count(d.pages, "page") +
              " · " +
              dateOnly(d.created_at) +
              " · " +
              count(d.comments, "remarque") +
              "</small>" +
              (isAdmin() && d.last_email_status === "failed"
                ? '<small class="mail-failure">Dernier e-mail en échec</small>'
                : isAdmin() && d.email_sent
                  ? '<small class="mail-sent">E-mail envoyé</small>'
                  : "") +
              "</div>" +
              '<div class="doc-status">' +
              pill(d.status) +
              "</div>" +
              (isAdmin()
                ? btn(
                    "doc-edit",
                    "",
                    "edit",
                    "icon",
                    'data-id="' +
                      d.id +
                      '" title="Modifier le document" aria-label="Modifier le document"',
                  )
                : "") +
              "</div>",
          )
          .join("") +
        "</div>"
      : '<div style="padding:14px 18px;color:var(--muted);font-size:12px">Aucun document partagé.</div>') +
    "</div></section>"
  );
}

async function newProject() {
  modal(
    "Créer un projet",
    form(
      field(
        "name",
        "Nom du projet",
        "",
        'required maxlength="160" placeholder="Ex. Appartement Wilson"',
      ) + field("email", "E-mail du client", "", 'required type="email"'),
      "Créer le projet",
    ),
    async (f) => {
      let v: Record<string, unknown> = Object.fromEntries(f);
      let r = await api<Created>("/projects", "POST", v);
      dialog.close();
      await openProject(r.id);
    },
  );
}

function accessBadge(
  project: ProjectBase & { access_enabled?: number },
  interactive = false,
) {
  const shareState = projectShareState(project);
  const label =
    shareState === "never"
      ? "Pas encore partagé"
      : shareState === "active"
        ? "Accès actif"
        : "Accès coupé";
  const style =
    shareState === "never" ? "never" : shareState === "active" ? "enabled" : "disabled";
  const tag = interactive
    ? 'button type="button" data-action="client-access" aria-haspopup="dialog"'
    : "span";
  return `<${tag} class="pill access-badge ${style}"><i class="dot"></i>
    ${label}${interactive ? icon("chevron") + "</button>" : "</span>"}`;
}

function accessButton() {
  const shareState = projectShareState(state.project!);
  if (shareState === "active")
    return btn(
      "copy-link",
      "Copier le lien",
      "copy",
      "primary",
      'aria-live="polite"',
    );
  return btn(
    "share",
    shareState === "never" ? "Partager au client" : "Rétablir l’accès",
    "link",
    "primary",
    shareState === "never"
      ? 'title="Communiquer le lien de partage au client"'
      : 'title="Rétablir l’accès client"',
  );
}

function accessModal(link?: string) {
  const project = state.project!;
  const shareState = projectShareState(project);
  let details: string;
  if (shareState === "active" && link) {
    details = `<p>Ce lien privé reste réutilisable après une coupure, sauf régénération.</p>
       <input aria-label="Lien client" class="linkbox" id="shareUrl" readonly value="${es(link)}">
       ${accessButton()}
       <div class="rule"></div>
       ${btn("regenerate-link", "Régénérer le lien", "refresh")}
       <small>En cas de lien diffusé par erreur</small>
       ${btn("revoke-access", "Couper l’accès", "lock", "danger")}`;
  } else if (shareState === "never") {
    details = `<p>Le lien de partage a été créé automatiquement. Communiquez-le au client pour passer en accès actif.</p>
       ${accessButton()}`;
  } else if (shareState === "cut") {
    const reusable = Boolean(project.share_reusable);
    details = `<p>Le client ne peut plus accéder à ce projet.</p>
       <p>${reusable ? "Rétablir l’accès réutilisera exactement le même lien." : "Rétablir l’accès créera un nouveau lien à transmettre au client."}</p>
       ${accessButton()}${btn("regenerate-link", "Régénérer le lien", "refresh")}`;
  } else {
    details = `<p>Le lien de partage est actif.</p>${btn("client-access", "Ouvrir le lien", "link", "primary")}`;
  }
  modal(
    "Accès client",
    `<div class="stack client-access">${accessBadge(state.project!)}${details}</div>`,
  );
}

async function shareProject(button: HTMLButtonElement) {
  const project = state.project!;
  const action = button.dataset.action;
  if (action === "client-access" && projectShareState(project) !== "active") {
    accessModal();
    return;
  }
  button.disabled = true;
  try {
    let link: string;
    if (button.closest("dialog") && action === "copy-link") {
      link = ($("#shareUrl") as HTMLInputElement).value;
    } else {
      const path = "/projects/" + project.id;
      // /share-link also reactivates access. Check for revocation in another tab first.
      if (action !== "share") {
        const current = await api<Project>(path);
        if (!button.isConnected || dialog.open) return;
        if (projectShareState(current) !== "active") {
          state.project = current;
          renderProject();
          accessModal();
          return;
        }
      }
      const result = await api<{ link: string }>(
        path + "/share-link",
        "POST",
        {},
      );
      if (!button.isConnected || state.project !== project) return;
      link = result.link;
      if (action === "share") {
        dialog.close();
        await openProject(project.id);
        if (
          state.view === "project" &&
          state.project?.id === project.id &&
          projectShareState(state.project) === "active"
        )
          accessModal(link);
        return;
      }
    }
    if (action === "client-access") {
      if (!dialog.open) accessModal(link);
    } else if (await copy(link)) {
      button.innerHTML = icon("check") + "<span>Lien copié</span>";
      setTimeout(() => {
        button.innerHTML = icon("copy") + "<span>Copier le lien</span>";
      }, 2000);
    }
  } finally {
    button.disabled = false;
  }
}

function projectEdit() {
  let p = state.project!;
  modal(
    "Paramètres du projet",
    form(
      field("name", "Nom du projet", p.name, "required") +
        field("email", "E-mail du client", p.email, 'required type="email"') +
        artPicker(p.id) +
        '<div class="rule"></div>' +
        exportLink("/projects/" + p.id + "/export", "Exporter le projet") +
        btn("delete-project", "Supprimer le projet", "trash", "danger"),
    ),
    async (f) => {
      const v = Object.fromEntries(f);
      const art = String(f.get("art") ?? "");
      delete v.art;
      if (
        String(v.email).trim() !== p.email &&
        !confirm(
          "Changer l’adresse e-mail révoquera le lien et les sessions du client et supprimera les envois non effectués. Confirmer le changement ?",
        )
      ) {
        const submit =
          dialog.querySelector<HTMLButtonElement>('[type="submit"]');
        if (submit) submit.disabled = false;
        return;
      }
      await api("/projects/" + p.id, "PATCH", v);
      setProjectArt(p.id, art === "" ? null : Number(art));
      dialog.close();
      await openProject(p.id);
      toast("Projet mis à jour.");
    },
  );
}

function manageClientAccess(regenerate: boolean) {
  const p = state.project!;
  const title = regenerate ? "Régénérer le lien ?" : "Couper l’accès client ?";
  modal(
    title,
    form(
      '<div class="access-warning"><div class="access-warning-icon">' +
        icon(regenerate ? "refresh" : "lock") +
        "</div><div><strong>" +
        es(p.name) +
        "</strong><p>" +
        es(p.email) +
        '</p></div></div><div class="warning"><strong>' +
        (regenerate
          ? "Tous les liens et sessions du client seront immédiatement invalidés."
          : "L’accès client et les sessions seront immédiatement désactivés.") +
        '</strong><p>' +
        (regenerate
          ? "L’ancien lien deviendra définitivement inutilisable. Vous devrez communiquer le nouveau lien au client."
          : Boolean(p.share_reusable)
            ? "Le client ne pourra plus accéder à ce projet. Le même lien sera réutilisé lors du rétablissement."
            : "Le client ne pourra plus accéder à ce projet. Un nouveau lien sera créé lors du rétablissement.") +
        "</p></div>",
      regenerate ? "Régénérer le lien" : "Couper l’accès",
    ),
    async () => {
      const result = await api<{ link: string }>(
        "/projects/" +
          p.id +
          (regenerate ? "/regenerate-link" : "/revoke-access"),
        "POST",
        {},
      );
      dialog.close();
      await openProject(p.id);
      if (state.view !== "project" || state.project?.id !== p.id) return;
      if (regenerate) accessModal(result.link);
      else toast("Accès coupé.");
    },
  );
  const submit = dialog.querySelector<HTMLButtonElement>('[type="submit"]')!;
  submit.classList.add("warning-submit");
}

async function phaseModal(id?: number) {
  const p = state.project!;
  const templates = await api<string[]>("/phase-templates");
  const phase = p.phases.find((f) => f.id === id);
  if (phase) {
    modal(
      "Modifier la phase",
      form(
        field(
          "name",
          "Nom de la phase",
          phase.name,
          'required maxlength="160"',
        ) +
          field(
            "position",
            "Ordre d’affichage",
            phase.position,
            'required type="number" min="1" max="9999"',
          ) +
          btn(
            "delete-phase",
            "Supprimer la phase",
            "trash",
            "danger",
            'data-id="' + phase.id + '"',
          ),
      ),
      async (data) => {
        await api("/phases/" + phase.id, "PATCH", {
          name: data.get("name"),
          position: Number(data.get("position")),
        });
        dialog.close();
        await openProject(p.id);
        toast("Phase enregistrée.");
      },
    );
    return;
  }
  const available = templates.filter(
    (name) => !p.phases.some((f) => f.name === name),
  );
  modal(
    "Ajouter une phase",
    form(
      '<label>Phase<select name="template">' +
        available
          .map(
            (name) =>
              '<option value="' + es(name) + '">' + es(name) + "</option>",
          )
          .join("") +
        '<option value="">Autre phase</option></select></label>' +
        '<div id="customPhase" hidden>' +
        field("custom_name", "Nom de la phase", "", 'maxlength="160"') +
        "</div>",
      "Ajouter",
    ),
    async (data) => {
      await api("/projects/" + p.id + "/phases", "POST", {
        name: data.get("template") || data.get("custom_name"),
      });
      dialog.close();
      await openProject(p.id);
      toast("Phase enregistrée.");
    },
  );
  const select = dialog.querySelector<HTMLSelectElement>(
    'select[name="template"]',
  )!;
  const custom = dialog.querySelector<HTMLInputElement>(
    'input[name="custom_name"]',
  )!;
  const update = () => {
    const other = select.value === "";
    $("#customPhase").hidden = !other;
    custom.required = other;
    custom.disabled = !other;
  };
  select.onchange = update;
  update();
}

function uploadModal(id: number, dropped?: FileList) {
  const phase = state.project!.phases.find((f) => f.id === id);
  modal(
    "Ajouter un document",
    form(
      '<p class="muted">Phase : ' +
        es(phase?.name) +
        "</p>" +
        field("title", "Titre du document", "", 'required maxlength="180"') +
        '<label class="upload-zone">Déposer ou sélectionner un PDF<input type="file" name="file" accept="application/pdf,.pdf" required></label><small>50 Mo maximum.</small><progress id="uploadProgress" max="100" value="0" hidden></progress>',
      "Téléverser le PDF",
    ),
    async (data) => {
      const file = data.get("file");
      if (!(file instanceof File) || !file.size || file.size > 50 * 1024 * 1024)
        throw Error("Sélectionnez un PDF de 50 Mo maximum.");
      const progress = $("#uploadProgress") as HTMLProgressElement;
      const buttons = dialog.querySelectorAll<HTMLButtonElement>("button");
      const preventClose = (event: Event) => event.preventDefault();
      buttons.forEach((b) => (b.disabled = true));
      dialog.addEventListener("cancel", preventClose);
      progress.hidden = false;
      try {
        await uploadPDF(
          "/phases/" + id + "/documents",
          data,
          (percent) => (progress.value = percent),
        );
        dialog.close();
        await openProject(state.project!.id);
        toast("PDF ajouté.");
      } finally {
        buttons.forEach((b) => (b.disabled = false));
        dialog.removeEventListener("cancel", preventClose);
      }
    },
  );
  const input = dialog.querySelector<HTMLInputElement>("input[type=file]")!;
  const zone = dialog.querySelector<HTMLElement>(".upload-zone")!;
  function select(files: FileList) {
    if (files.length !== 1) {
      toast("Sélectionnez un seul PDF.", "error");
      return;
    }
    input.files = files;
  }
  if (dropped) select(dropped);
  zone.ondragover = (event) => event.preventDefault();
  zone.ondrop = (event) => {
    event.preventDefault();
    if (event.dataTransfer?.files.length) select(event.dataTransfer.files);
  };
}

function uploadPDF(
  url: string,
  payload: FormData,
  progress: (percent: number) => void,
): Promise<Created> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api" + url);
    request.setRequestHeader("X-CSRF-Token", state.auth!.csrf);
    request.responseType = "json";
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) progress((event.loaded * 100) / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300)
        resolve(request.response);
      else
        reject(
          Object.assign(
            new Error(request.response?.error || "Téléversement impossible."),
            { status: request.status },
          ),
        );
    };
    request.onerror = () => reject(Error("Téléversement interrompu."));
    request.send(payload);
  });
}

function notificationHTML(notifications: Notification[]) {
  return notifications.length
    ? '<div class="stack">' +
        notifications
          .map(
            (x) =>
              '<div class="details"><div class="spread"><strong>' +
              es(x.document_name) +
              "</strong>" +
              pill(x.status) +
              "</div><p>" +
              (x.kind === "reminder" ? "Relance" : "Nouveau document") +
              " · " +
              es(x.email) +
              "</p><small>" +
              date(x.created_at) +
              " · " +
              count(x.attempts, "tentative") +
              "</small>" +
              (x.last_error
                ? '<p class="muted">' + es(x.last_error) + "</p>"
                : "") +
              "</div>",
          )
          .join("") +
        "</div>"
    : '<p class="muted">Aucun e-mail pour ce projet.</p>';
}

async function projectMailModal() {
  const project = state.project!;
  const notifications = await api<Notification[]>(
    "/projects/" + project.id + "/notifications",
  );
  if (state.project?.id !== project.id || state.view !== "project") return;
  modal(
    "Historique des e-mails",
    '<div id="notificationHistory">' +
      notificationHTML(notifications) +
      "</div>",
  );
}

async function refreshProjectMail() {
  const panel = $("#notificationHistory");
  if (!dialog.open || !panel || !state.project) return;
  const notifications = await api<Notification[]>(
    "/projects/" + state.project.id + "/notifications",
  );
  if (!dialog.open || panel !== $("#notificationHistory")) return;
  updateCommunicationBar(state.project.id, notifications);
  const html = notificationHTML(notifications);
  if (panel.innerHTML !== html) panel.innerHTML = html;
}

function purgeModal(scope: "project" | "phase" | "document", phaseID?: number) {
  const p = state.project!,
    d = state.doc;
  const project = scope === "project",
    phase = scope === "phase" ? p.phases.find((f) => f.id === phaseID)! : null;
  const id = project ? p.id : phase ? phase.id : d!.id;
  const title = project
    ? "Supprimer le projet"
    : phase
      ? "Supprimer la phase"
      : "Supprimer le document";
  const empty = phase !== null && phase.documents.length === 0;
  modal(
    title,
    form(
      '<div class="warning"><strong>' +
        es(project ? p.name : phase ? phase.name : d!.name) +
        "</strong><p>" +
        (project
          ? "Tous les PDF, relectures et l’accès client de ce projet seront supprimés."
          : phase
            ? empty
              ? "Cette phase sera supprimée du projet."
              : "La phase, tous ses PDF, commentaires et validations seront supprimés."
            : "Le PDF, ses remarques et ses validations seront supprimés.") +
        " Cette opération est définitive.</p></div>" +
        (empty
          ? ""
          : "<p>Conservez les PDF annotés sur votre ordinateur avant de supprimer les données.</p>" +
            exportLink(
              "/projects/" + p.id + "/export",
              "Télécharger le dossier ZIP avec les PDF annotés",
            ) +
            (scope === "document"
              ? exportLink(
                  "/documents/" + id + "/annotated",
                  "Télécharger le PDF annoté actuel",
                )
              : "") +
            "<small>Les sauvegardes techniques antérieures suivent leur durée de conservation.</small>" +
            field(
              "confirmation",
              "Saisissez SUPPRIMER pour confirmer",
              "",
              'required pattern="SUPPRIMER" autocomplete="off"',
            )),
      "Supprimer définitivement",
    ),
    async (data) => {
      const result = await api<{ ok: boolean; pending_files: number }>(
        (project ? "/projects/" : phase ? "/phases/" : "/documents/") + id,
        "DELETE",
        {
          confirmation: empty ? "SUPPRIMER" : data.get("confirmation"),
          ...(empty ? { empty_only: true } : {}),
        },
      );
      dialog.close();
      closePDF();
      if (project) await dashboard();
      else await openProject(p.id);
      toast(
        result.pending_files
          ? "Données supprimées. Le nettoyage des fichiers restants est en cours."
          : "Suppression effectuée.",
      );
    },
  );
}

export {
  dashboard,
  manageClientAccess,
  newProject,
  openProject,
  phaseModal,
  projectEdit,
  projectMailModal,
  purgeModal,
  previewClient,
  refreshReviewAlerts,
  refreshProjectView,
  refreshProjectMail,
  renderProject,
  reviewAlertsModal,
  shareProject,
  toggleProjectView,
  uploadModal,
};
