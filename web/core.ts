import type { ProjectBase, ProjectSummary, ShareState, State } from "./types";
import { projectArt } from "./art";

function $(s: "#dialog"): HTMLDialogElement;

function $(s: "#loginForm"): HTMLFormElement;

function $(
  s: "#pageInput" | "#commentBody",
): HTMLInputElement;

function $(s: string): HTMLElement;

function $(s: string): HTMLElement {
  return document.querySelector<HTMLElement>(s)!;
}

const app = $("#app"),
  dialog = $("#dialog");

let portalName =
  document.querySelector<HTMLMetaElement>('meta[name="portal-name"]')
    ?.content || "";

let studioName =
  document.querySelector<HTMLMetaElement>('meta[name="studio-name"]')
    ?.content || "";
function setStudioName(name: string) {
  studioName = name;
  if (state.auth?.role === "admin") state.auth.name = name;
}

function setPortalName(name: string) {
  portalName = name;
}

const state: State = {
  auth: null,
  projects: [],
  project: null,
  doc: null,
  pdf: null,
  page: 1,
  zoom: 1,
  filter: "all",
  selected: null,
  draft: null,
  view: "dashboard",
  navigationToken: 0,
  renderToken: 0,
};

let sessionEnded = () => {};
function setSessionEnded(handler: () => void) {
  sessionEnded = handler;
}
function endSession(returnHome = false) {
  if (returnHome && isAdmin()) history.replaceState(history.state, "", "/");
  if (dialog.open) dialog.close();
  dialog.replaceChildren();
  state.auth = null;
  state.projects = [];
  state.project = null;
  sessionEnded();
}

let previewSearch: string | null = null;
let previewID = 0;
function previewProject() {
  // Mémoïsé sur location.search : lu par isAdmin() à chaque rendu.
  if (location.search !== previewSearch) {
    previewSearch = location.search;
    previewID = Number(new URLSearchParams(previewSearch).get("preview")) || 0;
  }
  return previewID;
}

function previewing() {
  return clientPage() && previewProject() > 0 && state.auth?.role === "admin";
}

function previewURL(url: string) {
  return previewing()
    ? url + (url.includes("?") ? "&" : "?") + "preview=" + previewProject()
    : url;
}

const htmlEntities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const es = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => htmlEntities[c]);

const paths = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/>',
  folder:
    '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list: '<path d="M4 6h2m3 0h11M4 12h2m3 0h11M4 18h2m3 0h11"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  settings:
    '<path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  logout:
    '<path d="M10 17l5-5-5-5m5 5H3m10-9h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>',
  plan: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M15 4v8h6M3 12h6v8"/>',
  message:
    '<path d="M21 11a8 8 0 0 1-8 8H5l-3 3v-8a8 8 0 0 1 8-11h3a8 8 0 0 1 8 8Z"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  link: '<path d="m10 13 4-4M7 16l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m4 10a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-2 2" transform="translate(2 0) scale(.85)"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  edit: '<path d="M4 20h4l12-12-4-4L4 16zM13 7l4 4"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  download: '<path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  refresh:
    '<path d="M20 6v6h-6M4 18v-6h6M4 12A8 8 0 0 1 18 6l2 6M20 12A8 8 0 0 1 6 18l-2-6"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
};

function icon(n: string, className = "") {
  return (
    '<span class="icon' +
    (className ? " " + className : "") +
    '" aria-hidden="true"><svg viewBox="0 0 24 24">' +
    ((paths as Record<string, string>)[n] || "") +
    "</svg></span>"
  );
}

function btn(action: string, label: string, ic = "", cls = "", extra = "") {
  return (
    '<button type="button" class="btn ' +
    cls +
    '" data-action="' +
    action +
    '" ' +
    extra +
    ">" +
    (ic ? icon(ic) : "") +
    (label ? "<span>" + es(label) + "</span>" : "") +
    "</button>"
  );
}

function projectsRoot() {
  return isAdmin()
    ? '<button type="button" data-action="dashboard">Projets</button>'
    : '<span class="crumb-root">Projets</span>';
}

function brand(home = false, hideLogo = false) {
  return (
    (home
      ? '<a class="brand" href="' +
        (isAdmin() ? "/" : previewURL("/projet")) +
        '" data-action="' +
        (isAdmin() ? "dashboard" : "client-home") +
        '" title="Retour à l’accueil" aria-label="Retour à l’accueil">'
      : '<div class="brand">') +
    (hideLogo || (home && isAdmin())
      ? ""
      : '<img src="/logo" class="studio-logo" alt="' +
        es(studioName || "Vali") +
        '">') +
    (portalName
      ? '<span class="brand-name">' +
        es(portalName) +
        '<span class="brand-sub">Espace de validation</span></span>'
      : "") +
    (home ? "</a>" : "</div>")
  );
}

const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "short",
  timeStyle: "short",
});
const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatDate(value: string, formatter: Intl.DateTimeFormat) {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? "Date inconnue" : formatter.format(timestamp);
}

function date(s: string | undefined) {
  return s ? formatDate(s, dateTimeFormat) : "—";
}

function dateOnly(s: string) {
  return formatDate(s, dateFormat);
}

function count(n: number, s: string, p = s + "s") {
  return n + " " + (n === 1 ? s : p);
}

function initials(s: string) {
  const value = String(s ?? "").trim();
  const source = value.includes("@") ? value.split("@")[0] : value;
  return source
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function userAvatar(name: string) {
  const value = initials(name);
  return `<span class="avatar">${value ? es(value) : icon("user")}</span>`;
}

function pill(status: string) {
  const admin = isAdmin();
  const adminSubmission = status === "submitted" && admin;
  let labels: Record<string, string> = {
    review: admin ? "Attente retour client" : "À valider",
    submitted: admin ? "Retour client" : "Validé par le client",
    acknowledged: "Terminé",
    sent: "Envoyé",
    pending: "En attente",
    failed: "Échec",
    cancelled: "Annulé",
  };
  return (
    '<span class="pill ' +
    es(status) +
    (adminSubmission ? " submitted-admin" : "") +
    '"><i class="dot"></i>' +
    es(labels[status] || status) +
    "</span>"
  );
}

let timer: ReturnType<typeof setTimeout>;
const toastBox = $("#toast");
const toastMessage = $("#toastMessage");

function hideToast() {
  clearTimeout(timer);
  toastBox.classList.remove("show");
  toastMessage.textContent = "";
}

toastBox.addEventListener("click", () => {
  if (toastBox.classList.contains("dismissible")) hideToast();
});

function toast(text: string, kind: "confirmation" | "error" = "confirmation") {
  const isError = kind === "error";
  const container = dialog.open ? dialog : document.body;
  if (toastBox.parentElement !== container) container.append(toastBox);
  toastBox.classList.toggle("dismissible", isError);
  toastBox.classList.add("show");
  toastMessage.textContent = text;
  clearTimeout(timer);
  const duration = isError ? Math.max(8000, 4000 + text.length * 50) : 4000;
  timer = setTimeout(hideToast, duration);
}

async function api<T = { ok: boolean }>(
  url: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  if (previewing() && method !== "GET") throw Error("Aperçu en lecture seule.");
  let opts: RequestInit & { headers: Record<string, string> } = {
    method,
    credentials: "same-origin",
    headers: {},
  };
  if (state.auth?.csrf) opts.headers["X-CSRF-Token"] = state.auth!.csrf;
  if (data instanceof FormData) {
    opts.body = data;
  } else if (data !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(data);
  }
  let res = await fetch(previewURL("/api" + url), opts);
  let value;
  try {
    value = await res.json();
  } catch {
    value = { error: "Réponse inattendue du serveur (" + res.status + ")." };
  }
  if (!res.ok)
    throw Object.assign(new Error(value.error || "Une erreur est survenue."), {
      status: res.status,
    });
  return value;
}

function isAdmin() {
  return state.auth?.role === "admin" && !previewing();
}

// Statut HTTP porté par les erreurs levée par api().
function httpStatus(e: unknown): number | undefined {
  return (e as { status?: number }).status;
}

function projectShareState(
  project: ProjectBase & { access_enabled?: number },
): ShareState {
  return project.share_state ?? (project.access_enabled ? "active" : "cut");
}

function clientPage() {
  return location.pathname === "/projet";
}

async function copy(txt: string) {
  let copied = false;
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(txt);
      copied = true;
    } catch {
      // The browser may refuse clipboard access even in a secure context.
    }
  } else {
    const input = document.createElement("textarea");
    const focused = document.activeElement;
    input.value = txt;
    input.style.position = "fixed";
    input.style.opacity = "0";
    (dialog.open ? dialog : document.body).append(input);
    try {
      input.select();
      copied = document.execCommand("copy");
    } catch {
      // Some browsers disallow the command.
    } finally {
      input.remove();
      if (focused instanceof HTMLElement)
        focused.focus({ preventScroll: true });
    }
  }
  if (copied) toast("Copié dans le presse-papiers.");
  else window.prompt("Copiez ce texte :", txt);
  return copied;
}

const pendingExports = new Set<string>();
const preparingExport = "Préparation du téléchargement…";

function exportLink(path: string, label: string, style = "") {
  const href = previewURL("/api" + path);
  const busy = pendingExports.has(href);
  return (
    '<a class="btn ' +
    style +
    '" href="' +
    es(href) +
    '" data-action="download-export" data-label="' +
    es(label) +
    '"' +
    (busy ? ' aria-busy="true" aria-disabled="true"' : "") +
    ">" +
    icon("download") +
    "<span>" +
    es(busy ? preparingExport : label) +
    "</span></a>"
  );
}

async function downloadExport(link: HTMLAnchorElement) {
  const href = link.getAttribute("href")!;
  if (pendingExports.has(href)) return;
  const update = (busy: boolean) => {
    for (const el of document.querySelectorAll<HTMLAnchorElement>(
      '[data-action="download-export"]',
    )) {
      if (el.getAttribute("href") !== href) continue;
      if (busy) {
        el.setAttribute("aria-busy", "true");
        el.setAttribute("aria-disabled", "true");
      } else {
        el.removeAttribute("aria-busy");
        el.removeAttribute("aria-disabled");
      }
      el.querySelector("span:last-child")!.textContent = busy
        ? preparingExport
        : el.dataset.label!;
    }
  };
  pendingExports.add(href);
  update(true);
  try {
    const path = new URL(link.href).pathname.slice("/api".length);
    const { url } = await api<{ url: string }>(path + "?prepare=1");
    const transfer = document.createElement("iframe");
    transfer.hidden = true;
    transfer.sandbox.add("allow-same-origin", "allow-downloads");
    transfer.src = url;
    const cleanup = setTimeout(() => transfer.remove(), 10 * 60 * 1000);
    transfer.onload = () => {
      const body = transfer.contentDocument?.body?.textContent?.trim();
      if (!body) return;
      clearTimeout(cleanup);
      transfer.remove();
      try {
        toast(
          JSON.parse(body).error || "Téléchargement indisponible.",
          "error",
        );
      } catch {
        toast("Téléchargement indisponible.", "error");
      }
    };
    document.body.append(transfer);
  } finally {
    pendingExports.delete(href);
    update(false);
  }
}

let historyPosition = Number(history.state?.valiPosition) || 0;
history.replaceState({ valiPosition: historyPosition }, "");

function showURL(url: string) {
  if (location.pathname + location.search !== url) {
    history.pushState({ valiPosition: ++historyPosition }, "", url);
  } else {
    historyPosition = Number(history.state?.valiPosition) || 0;
  }
}

function historyPositionChanged() {
  return historyPosition !== history.state?.valiPosition;
}

function restoreHistoryPosition() {
  const offset = historyPosition - (Number(history.state?.valiPosition) || 0);
  if (offset) history.go(offset);
  return offset !== 0;
}

function setPageTitle(name = "") {
  document.title =
    [name, portalName, studioName].filter(Boolean).join(" — ") || "Vali";
}

// Répercute une identité enregistrée sans quitter la page courante.
function applyIdentity(portal: string, studio: string) {
  setPortalName(portal);
  setStudioName(studio);
  for (const el of document.querySelectorAll(".brand-name"))
    el.innerHTML =
      es(portal) + '<span class="brand-sub">Espace de validation</span>';
  for (const img of document.querySelectorAll<HTMLImageElement>("img.studio-logo"))
    img.alt = studio || "Vali";
  setPageTitle(
    state.view === "project"
      ? state.project?.name || ""
      : state.view === "viewer"
        ? state.doc?.name || ""
        : "",
  );
}

const projectFilters = [
  ["all", "Mes projets", "folder"],
  ["studio", "Retour client", "message"],
  ["client", "En attente", "clock"],
] as const;
const reviewsByProject = new Map<number, number>();

function filteredProjects(filter: string) {
  return state.projects.filter((p) => {
    switch (filter) {
      case "studio":
        return reviewsByProject.has(p.id);
      case "client":
        return p.awaiting_client > 0;
      default:
        return true;
    }
  });
}

const recentProjectsKey = "vali-recent-projects";
let recentProjects: number[] = [];
try {
  const saved: unknown = JSON.parse(
    localStorage.getItem(recentProjectsKey) ?? "[]",
  );
  if (Array.isArray(saved))
    recentProjects = [
      ...new Set(saved.filter((id) => Number.isSafeInteger(id) && id > 0)),
    ].slice(0, 5);
} catch {
  // Keep the list in memory when storage is unavailable.
}

function saveRecentProjects(ids: number[]) {
  recentProjects = ids;
  try {
    localStorage.setItem(recentProjectsKey, JSON.stringify(ids));
  } catch {
    // Browsing without persistent storage is supported.
  }
}

function rememberProject(id: number) {
  saveRecentProjects(
    [id, ...recentProjects.filter((other) => other !== id)].slice(0, 5),
  );
}

function renderRecentProjects() {
  const recent = $("#recentProjects");
  if (!recent) return;
  const projects = recentProjects.flatMap((id) =>
    state.projects.filter((p) => p.id === id),
  );
  if (projects.length !== recentProjects.length)
    saveRecentProjects(projects.map((p) => p.id));
  // Affichage alphabétique : la récence ne pilote que l'appartenance à la
  // liste, pour qu'ouvrir un projet ne le fasse pas remonter dans la liste.
  const html = [...projects]
    .sort((a, b) => a.name.localeCompare(b.name, "fr"))
    .map((p) => {
      const current =
        (state.view === "project" || state.view === "viewer") &&
        state.project?.id === p.id;
      return `<button class="nav-btn${current ? " active" : ""}" data-action="open-project" data-id="${p.id}" title="${es(p.name)}" ${current ? 'aria-current="page"' : ""}>${projectArt(p.id, "quick")}<span>${es(p.name)}</span></button>`;
    })
    .join("");
  const list = $("#recentList");
  const template = document.createElement("template");
  template.innerHTML = html;
  if (list.innerHTML !== template.innerHTML)
    list.replaceChildren(template.content);
  if (!projects.length) list.textContent = "Aucun projet récent";
}

const desktop = matchMedia("(width > 820px)");

function syncSidebar() {
  const sidebar = $("#studioSidebar");
  if (!sidebar) return;
  sidebar.popover = !desktop.matches ? "auto" : null;
  $(".studio-sandwich")?.setAttribute(
    "aria-expanded",
    String(sidebar.matches(":popover-open")),
  );
}

desktop.addEventListener("change", syncSidebar);

function bindSidebar() {
  if (!isAdmin()) return;
  syncSidebar();
  $("#studioSidebar").addEventListener("click", (event) => {
    if ((event.target as Element).closest("[data-action]"))
      $("#studioSidebar:popover-open")?.hidePopover();
  });
  $("#studioSidebar").addEventListener("toggle", () => {
    $(".studio-sandwich")?.setAttribute(
      "aria-expanded",
      String($("#studioSidebar").matches(":popover-open")),
    );
  });
  if (state.view !== "dashboard") void refreshNavigation().catch(() => {});
}

function accountActions() {
  const admin = isAdmin();
  const preview = previewing();
  const logoutAction = preview ? "leave-preview" : "logout";
  const logoutLabel = preview ? "Quitter l’aperçu" : "Se déconnecter";
  const separator = '<div class="user-menu-separator" role="separator"></div>';
  const primary = admin
    ? btn("identity", "Paramètres du portail", "settings") +
      btn("admin-password", "Mot de passe", "lock") +
      btn("email", "E-mail", "mail") +
      separator +
      btn("about", "À propos de Vali", "info") +
      separator
    : btn("client-home", preview ? "Retour au projet" : "Mon projet", "folder") +
      separator;
  return primary + btn(logoutAction, logoutLabel, "logout", "danger");
}

function studioSidebar() {
  const documents =
    state.view === "viewer" && state.doc && state.project
      ? '<section class="sidebar-documents">' + documentsNavigation() + "</section>"
      : "";
  return `<aside class="sidebar" id="studioSidebar" aria-label="Menu du studio">
    <div class="side-label">PROJETS</div>
    ${projectNavigation()}
    ${documents}
    <div class="studio-mobile-actions">${accountActions()}</div>
  </aside>`;
}

function documentsNavigation() {
  const phases = state.project!.phases;
  return phases
    .map(
      (f) =>
        '<div class="viewer-group"><div class="viewer-group-title">' +
        String(f.position).padStart(2, "0") +
        " · " +
        es(f.name) +
        "</div>" +
        f.documents
          .map(
            (d) =>
              '<button class="viewer-doc ' +
              (d.id === state.doc!.id ? "current" : "") +
              '" data-action="open-doc" data-id="' +
              d.id +
              '" title="' +
              es(d.name) +
              '">' +
              icon("plan") +
              "<span>" +
              es(d.name) +
              "</span></button>",
          )
          .join("") +
        "</div>",
    )
    .join("");
}

function projectNavigation() {
  return (
    '<nav id="projectNav" aria-label="Projets">' +
    projectFilters
      .map(
        ([key, label, symbol]) =>
          `<button class="nav-btn" data-action="dashboard" data-category="${key}" aria-label="${label}" title="${label}">
        ${icon(symbol)}<span class="nav-label">${label}</span><small></small>
      </button>`,
      )
      .join("") +
    '<section id="recentProjects"><div class="side-label">ACCÈS RAPIDE</div><div id="recentList"></div></section></nav>'
  );
}

function updateProjectNavigation(filter = "") {
  for (const [key, label] of projectFilters) {
    const button = $('button[data-category="' + key + '"]');
    if (!button) continue;
    button.classList.toggle("active", key === filter);
    if (key === filter) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
    const total = filteredProjects(key).length;
    button.querySelector("small")!.textContent = String(total);
    if (key === filter)
      $("#projectsHeading").textContent =
        key === "all" ? "Tous les projets" : label;
  }
}

async function refreshNavigation() {
  const nav = $("#projectNav");
  if (!nav || state.view === "dashboard") return;
  const token = state.navigationToken;
  const projects = await api<ProjectSummary[]>("/projects");
  // Une navigation pendant la requête rend la réponse obsolète.
  if (token !== state.navigationToken || !nav.isConnected) return;
  state.projects = projects;
  updateProjectNavigation();
  renderRecentProjects();
}

function userMenu() {
  const admin = isAdmin();
  const preview = previewing();
  const name =
    (preview
      ? state.project?.email || state.auth?.name
      : state.auth?.name) || "";
  const displayName = name || (admin ? "Administrateur" : "Accès client");
  const secondary = admin
    ? "Administrateur"
    : studioName || (preview ? "Aperçu client" : "Accès client");
  return `<div class="user-menu">
    <button class="user-toggle" aria-label="${admin ? "Menu administrateur" : "Menu client"}" aria-controls="userActions" aria-expanded="false">
      ${userAvatar(name)}${icon("chevron")}
    </button>
    <div id="userActions" hidden>
      <div class="user-identity">${userAvatar(name)}<div class="user-identity-text"><strong>${es(displayName)}</strong><small>${es(secondary)}</small></div></div>
      <div class="user-menu-separator" role="separator"></div>
      ${accountActions()}
    </div>
  </div>`;
}

function shell(content: string, crumb = "", view = "dashboard") {
  state.view = view;
  if (view === "dashboard") showURL("/");
  const reader = view === "viewer";
  if (!reader) setPageTitle(view === "project" ? state.project!.name : "");
  const admin = isAdmin();
  const sidebar = admin ? studioSidebar() : "";
  // Conserver le défilement de la barre à travers la reconstruction du DOM.
  const previous = $("#studioSidebar");
  const sidebarScroll = previous ? previous.scrollTop : 0;
  app.innerHTML =
    `<div class="shell studio-shell${reader ? " studio-viewer" : ""}${admin ? "" : " client-shell"}">` +
    sidebar +
    '<div class="content"><header class="topbar"' +
    (reader ? ' id="viewerHead"' : "") +
    '><div class="topbar-leading">' +
    (admin
      ? '<button type="button" class="btn icon studio-sandwich" popovertarget="studioSidebar" aria-controls="studioSidebar" aria-expanded="false" aria-label="Menu du studio" title="Menu du studio">' +
        icon("menu") +
        "</button>"
      : "") +
    brand(true, true) +
    '<div class="crumb">' +
    crumb +
    "</div></div>" +
    userMenu() +
    "</header>" +
    (reader ? content : '<div class="mainpad">' + content + "</div>") +
    "</div></div>";
  const restored = $("#studioSidebar");
  if (restored) restored.scrollTop = sidebarScroll;
  bindSidebar();
}

function empty(title: string, body: string, button = "", ic = "folder") {
  return (
    '<div class="empty"><div class="empty-icon">' +
    icon(ic) +
    "</div><h3>" +
    es(title) +
    "</h3><p>" +
    es(body) +
    "</p>" +
    button +
    "</div>"
  );
}

let dialogSnapshot: string | null = null;

function formSnapshot(): string | null {
  const f = dialog.querySelector("form");
  if (!f) return null;
  return JSON.stringify(
    [...new FormData(f).entries()].map(([key, value]) => [
      key,
      value instanceof File ? value.name + ":" + value.size : value,
    ]),
  );
}

function confirmDialogClose() {
  const current = formSnapshot();
  if (current === null || current === dialogSnapshot) return true;
  return confirm("Abandonner les modifications non enregistrées ?");
}

// Fermeture demandée par l’utilisateur : croix, Annuler, Échap, clic extérieur.
function closeDialog() {
  if (!dialog.open || !confirmDialogClose()) return;
  dialog.close();
}

dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeDialog();
});
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) closeDialog();
});

function modal(
  title: string,
  body: string,
  handler?: (data: FormData, form: HTMLFormElement) => Promise<void>,
) {
  if (dialog.open && !confirmDialogClose()) return;
  if (dialog.open) dialog.close();
  dialog.classList.remove("preview-dialog");
  dialog.innerHTML =
    '<div class="dialog-head"><h2>' +
    es(title) +
    "</h2>" +
    btn("close-dialog", "", "close", "icon", 'aria-label="Fermer"') +
    '</div><div class="dialog-body">' +
    body +
    "</div>";
  dialog.showModal();
  dialogSnapshot = formSnapshot();
  let f = dialog.querySelector("form");
  if (f && handler)
    f.onsubmit = async (e) => {
      e.preventDefault();
      let submit = f.querySelector<HTMLButtonElement>("[type=submit]");
      if (submit) submit.disabled = true;
      // La soumission valide les valeurs actuelles : enchaîner sur une autre
      // fenêtre ne doit pas demander de confirmation.
      dialogSnapshot = formSnapshot();
      try {
        await handler(new FormData(f), f);
      } catch (e) {
        if (httpStatus(e) === 401) {
          endSession();
          toast("Votre session a expiré. Reconnectez-vous.", "error");
          return;
        }
        let error = f.querySelector(".error");
        if (error) error.textContent = (e as Error).message;
        else toast((e as Error).message, "error");
        if (submit) submit.disabled = false;
      }
    };
}

function form(fields: string, label = "Enregistrer") {
  return (
    '<form class="form">' +
    fields +
    '<div class="error"></div><div class="dialog-foot">' +
    btn("close-dialog", "Annuler") +
    '<button class="btn primary" type="submit">' +
    es(label) +
    "</button></div></form>"
  );
}

function field(name: string, label: string, value: unknown = "", attrs = "") {
  return (
    "<label>" +
    es(label) +
    '<input name="' +
    name +
    '" value="' +
    es(value) +
    '" ' +
    attrs +
    "></label>"
  );
}

function textarea(
  name: string,
  label: string,
  value: unknown = "",
  maxLength = 4000,
) {
  return (
    "<label>" +
    es(label) +
    '<textarea name="' +
    name +
    '" maxlength="' +
    maxLength +
    '">' +
    es(value) +
    "</textarea></label>"
  );
}

export {
  $,
  api,
  app,
  applyIdentity,
  brand,
  btn,
  clientPage,
  copy,
  closeDialog,
  exportLink,
  downloadExport,
  count,
  date,
  dateOnly,
  dialog,
  endSession,
  empty,
  es,
  field,
  form,
  icon,
  isAdmin,
  httpStatus,
  modal,
  pill,
  portalName,
  previewProject,
  previewURL,
  previewing,
  projectShareState,
  projectsRoot,
  setPortalName,
  setStudioName,
  studioName,
  setSessionEnded,
  shell,
  state,
  textarea,
  historyPositionChanged,
  restoreHistoryPosition,
  setPageTitle,
  showURL,
  toast,
  rememberProject,
  renderRecentProjects,
  filteredProjects,
  reviewsByProject,
  updateProjectNavigation,
  refreshNavigation,
  documentsNavigation,
};
