import {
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
  uploadModal,
} from "./projects";
import {
  projectCommunicationModal,
  refreshCommunicationBar,
} from "./communication";
import {
  $,
  api,
  app,
  brand,
  clientPage,
  downloadExport,
  dialog,
  endSession,
  icon,
  es,
  studioName,
  setPortalName,
  setStudioName,
  field,
  isAdmin,
  previewProject,
  refreshNavigation,
  previewURL,
  previewing,
  setSessionEnded,
  state,
  toast,
  setPageTitle,
  historyPositionChanged,
  showURL,
  restoreHistoryPosition,
} from "./core";
import type { Auth, Created, Project, Settings } from "./types";
import {
  cancelComposer,
  canWrite,
  clearComposer,
  closePDF,
  closeDocumentSidebar,
  compactComposerOnMobile,
  decisionModal,
  documentEdit,
  goPage,
  openComposer,
  openDoc,
  reloadDoc,
  renderComments,
  selectComment,
  setCommentSending,
  setZoom,
  toggleDocumentSidebar,
  unsent,
} from "./viewer";
import {
  about,
  changeAdminPassword,
  changeIdentity,
  emailTemplatesModal,
  checkVersion,
  importDataModal,
  settings,
  smtpModal,
  smtpTestModal,
} from "./settings";

function loginPage(initial = false) {
  void refreshReviewAlerts();
  state.view = "login";
  setPageTitle();
  if (clientPage()) {
    app.innerHTML =
      '<div class="login login-client">' +
      '<div class="login-left">' +
      brand() +
      '<section class="login-form"><div class="eyebrow">Votre espace projet</div><h1>Accès au projet</h1><p>Votre lien a été révoqué ou votre session est terminée. Ouvrez votre lien privé reçu par e-mail ou demandez-en un nouveau à ' +
      es(studioName || "l’administrateur du portail") +
      ".</p></section></div></div>";
    return;
  }
  app.innerHTML =
    '<div class="login">' +
    '<div class="login-left">' +
    brand() +
    '<section class="login-form"><div class="eyebrow">' +
    "Espace administration" +
    "</div><h1>" +
    (initial
      ? "Configurer le portail."
      : studioName
        ? "Bienvenue chez " + es(studioName) + "."
        : "Connexion au portail.") +
    "</h1><p>" +
    (initial
      ? "Choisissez votre mot de passe administrateur (12 caractères minimum)."
      : "Connectez-vous pour partager vos documents et recueillir les validations de vos clients.") +
    '</p><form class="form" id="loginForm">' +
    (initial
      ? '<label>Mot de passe<input name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="256"></label><label>Confirmer le mot de passe<input name="confirm_password" type="password" autocomplete="new-password" required minlength="12" maxlength="256"></label>'
      : '<label>Mot de passe<input name="password" type="password" autocomplete="current-password" required placeholder="Saisissez le mot de passe"></label>') +
    '<div class="error"></div><button class="btn primary" type="submit">' +
    (initial ? "Initialiser le portail " : "Accéder ") +
    icon("chevron") +
    "</button></form></section><small>" +
    (studioName ? "© " + es(studioName) + " · " : "") +
    'Accès réservé</small></div><aside class="login-art"><div class="geometry"></div><div class="art-block"><div class="eyebrow">Relecture de projet</div><h2>Chaque détail compte.</h2><p>Un espace dédié aux échanges autour de vos documents, de l’esquisse à la réception.</p></div></aside></div>';
  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault();
    let form = e.target as HTMLFormElement,
      b = form.querySelector("button")!;
    b.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(form));
      if (initial && data.password !== data.confirm_password)
        throw Error("Les mots de passe ne correspondent pas.");
      state.auth = await api<Auth>(initial ? "/setup" : "/login", "POST", data);
      await start();
    } catch (e) {
      if ((e as { status?: number }).status === 409) {
        await start();
        toast((e as Error).message, "error");
        return;
      }
      form.querySelector(".error")!.textContent = (e as Error).message;
      b.disabled = false;
    }
  };
}

function identitySetupPage() {
  state.view = "setup-identity";
  app.innerHTML =
    '<div class="login">' +
    '<div class="login-left">' +
    brand() +
    '<section class="login-form"><div class="eyebrow">Configuration initiale</div>' +
    "<h1>Personnalisez votre portail.</h1><p>Choisissez le nom affiché du portail et celui de votre organisation.</p>" +
    '<form class="form" id="loginForm">' +
    field(
      "portal_name",
      "Nom du portail",
      "",
      'required maxlength="80" autocomplete="off"',
    ) +
    field(
      "studio_name",
      "Nom de l’organisation",
      "",
      'required maxlength="160" autocomplete="organization"',
    ) +
    '<div class="error"></div><button class="btn primary" type="submit">Terminer la configuration ' +
    icon("chevron") +
    '</button></form></section><small>Accès réservé</small></div><aside class="login-art"><div class="geometry"></div><div class="art-block"><h2>Chaque détail compte.</h2><p>Un portail de relecture à votre image.</p></div></aside></div>';
  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const button = form.querySelector("button")!;
    button.disabled = true;
    try {
      await api(
        "/settings/identity",
        "PATCH",
        Object.fromEntries(new FormData(form)),
      );
      await start();
    } catch (e) {
      if ((e as { status?: number }).status === 401) {
        endSession();
        return;
      }
      form.querySelector(".error")!.textContent = (e as Error).message;
      button.disabled = false;
    }
  };
}

async function start() {
  const navigation = ++state.navigationToken;
  if (clientPage()) {
    if (
      (state.auth?.role !== "client" && !previewing()) ||
      new URLSearchParams(location.search).has("access")
    ) {
      state.auth = null;
      closePDF();
      loginPage();
      return;
    }
    const p = await api<Project>(
      "/projects/" + (previewing() ? previewProject() : state.auth!.project_id),
    );
    if (navigation !== state.navigationToken) return;
    const doc = Number(new URLSearchParams(location.search).get("document"));
    if (doc && p.phases.some((f) => f.documents.some((d) => d.id === doc)))
      await openDoc(doc, p);
    else {
      closePDF();
      state.project = p;
      const url = previewURL("/projet");
      if (doc) history.replaceState(history.state, "", url);
      showURL(url);
      renderProject();
    }
  } else if (isAdmin()) {
    const identity = await api<Settings>("/settings");
    if (navigation !== state.navigationToken) return;
    setPortalName(identity.portal_name);
    setStudioName(identity.studio_name);
    if (!identity.portal_name || !identity.studio_name) {
      identitySetupPage();
      return;
    }
    await openAdminView();
    void refreshReviewAlerts();
  } else {
    state.auth = null;
    const setup = await api<{ required: boolean }>("/setup");
    if (navigation === state.navigationToken) loginPage(setup.required);
  }
}

async function openAdminView() {
  const match = location.pathname.match(/^\/(projets|documents)\/([1-9]\d*)$/);
  const id = Number(match?.[2]);
  try {
    if (Number.isSafeInteger(id) && id > 0) {
      if (match?.[1] === "projets") await openProject(id);
      else await openDoc(id);
    } else if (location.pathname === "/parametres") await settings();
    else if (location.pathname === "/a-propos") await about();
    else await dashboard();
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status !== 404 && status !== 403) throw e;
    history.replaceState(history.state, "", "/");
    await dashboard();
    toast((e as Error).message, "error");
  }
}

function confirmNavigation() {
  return (
    !unsent() || confirm("Quitter et abandonner les remarques non envoyées ?")
  );
}

async function action(el: HTMLElement & { disabled?: boolean }) {
  let id = Number(el.dataset.id);
  if (
    [
      "open-doc",
      "open-project",
      "settings",
      "about",
      "open-alert-doc",
      "back-project",
      "client-home",
      "logout",
      "dashboard",
    ].includes(el.dataset.action || "") &&
    !confirmNavigation()
  )
    return;
  switch (el.dataset.action) {
    case "review-alerts":
      reviewAlertsModal();
      break;
    case "open-alert-doc":
      dialog.close();
      await openDoc(id);
      break;
    case "dashboard":
      await dashboard(el.dataset.category);
      break;
    case "about":
      await about();
      break;
    case "settings":
      await settings();
      break;
    case "client-home":
      await openProject(
        previewing() ? previewProject() : state.auth!.project_id!,
      );
      break;
    case "logout":
      await api("/logout", "POST", {});
      endSession(true);
      break;
    case "new-project":
      await newProject();
      break;
    case "open-project":
      await openProject(id);
      break;
    case "preview-client":
      previewClient(id);
      break;
    case "project-edit":
      projectEdit();
      break;
    case "delete-project":
      purgeModal("project");
      break;
    case "regenerate-link":
      manageClientAccess(true);
      break;
    case "revoke-access":
      manageClientAccess(false);
      break;
    case "leave-preview":
      if (window.parent !== window)
        window.parent.postMessage(
          { type: "vali-close-preview" },
          location.origin,
        );
      else location.href = "/";
      break;
    case "client-access":
    case "share":
    case "copy-link":
      await shareProject(el as HTMLButtonElement);
      break;
    case "download-export":
      await downloadExport(el as HTMLAnchorElement);
      break;
    case "new-phase":
      await phaseModal();
      break;
    case "phase-edit":
      await phaseModal(id);
      break;
    case "delete-phase":
      purgeModal("phase", id);
      break;
    case "upload":
      uploadModal(id);
      break;
    case "toggle-documents":
      toggleDocumentSidebar();
      break;
    case "open-doc":
      await openDoc(id);
      break;
    case "close-dialog":
      dialog.close();
      break;
    case "back-project":
      await openProject(state.project!.id);
      break;
    case "project-mail":
      await projectMailModal();
      break;
    case "communication-send":
      projectCommunicationModal("document");
      break;
    case "communication-remind":
      projectCommunicationModal("reminder");
      break;
    case "email-templates":
      await emailTemplatesModal();
      break;
    case "smtp-settings":
      await smtpModal();
      break;
    case "smtp-test":
      smtpTestModal();
      break;
    case "admin-password":
      changeAdminPassword();
      break;
    case "identity":
      changeIdentity();
      break;
    case "check-version":
      await checkVersion(true);
      break;
    case "import-data":
      importDataModal();
      break;
    case "prev-page":
      await goPage(state.page - 1);
      break;
    case "next-page":
      await goPage(state.page + 1);
      break;
    case "zoom-in":
      await setZoom(state.zoom + 0.25);
      break;
    case "zoom-out":
      await setZoom(state.zoom - 0.25);
      break;
    case "fit":
      await setZoom(1);
      break;
    case "filter":
      state.filter = el.dataset.filter || "all";
      renderComments();
      break;
    case "select-comment":
      await selectComment(id);
      break;
    case "open-composer":
      openComposer();
      break;
    case "edit-comment": {
      if (!canWrite() || state.draft) break;
      const c = state.doc!.comments.find((c) => c.id === id && c.mine);
      if (!c || (unsent() && !confirm("Abandonner le commentaire en cours ?")))
        break;
      state.draft = { editId: id, page: c.page, x: c.x, y: c.y };
      renderComments();
      $("#commentBody").value = c.body;
      $("#commentBody").focus();
      break;
    }
    case "delete-comment":
      if (confirm("Supprimer cette remarque ?")) {
        await api("/comments/" + id, "DELETE");
        if (state.selected === id) state.selected = null;
        await reloadDoc(true);
        toast("Remarque supprimée.");
      }
      break;
    case "cancel-draft":
      cancelComposer();
      break;
    case "send-comment": {
      const text = $("#commentBody").value.trim();
      if (!text) {
        toast("Écrivez votre remarque.", "error");
        break;
      }
      const pane = $("#commentPane");
      setCommentSending(true);
      try {
        const draft = state.draft;
        let commentId: number;
        if (draft?.editId) {
          await api("/comments/" + draft.editId, "PATCH", { body: text });
          commentId = draft.editId;
        } else {
          const created = await api<Created>(
            "/documents/" + state.doc!.id + "/comments",
            "POST",
            draft?.page
              ? { page: draft.page, x: draft.x, y: draft.y, body: text }
              : { body: text },
          );
          commentId = created.id;
        }
        if (!pane.isConnected) break;
        clearComposer();
        state.filter = "all";
        if (compactComposerOnMobile()) renderComments();
        await reloadDoc(true);
        if (!pane.isConnected) break;
        await selectComment(commentId);
        toast("Remarque enregistrée.");
      } finally {
        if (pane.isConnected) setCommentSending(false);
      }
      break;
    }
    case "doc-edit":
      await documentEdit(id);
      break;
    case "delete-document":
      purgeModal("document");
      break;
    case "finish-review":
      decisionModal();
      break;
  }
}

function reportError(e: unknown) {
  if ((e as { status?: number }).status === 401) endSession();
  toast((e as Error).message, "error");
}

window.addEventListener("message", (event) => {
  if (
    event.origin !== location.origin ||
    event.data?.type !== "vali-close-preview" ||
    !dialog.open ||
    !dialog.classList.contains("preview-dialog")
  )
    return;
  const frame = dialog.querySelector<HTMLIFrameElement>(
    "iframe.client-preview-frame",
  );
  if (event.source === frame?.contentWindow) dialog.close();
});

window.addEventListener("popstate", () => {
  if (!historyPositionChanged()) return;
  if (
    history.state?.valiPosition !== undefined &&
    !confirmNavigation() &&
    restoreHistoryPosition()
  )
    return;
  if (dialog.open) dialog.close();
  start().catch(reportError);
});

document.addEventListener("change", (e) => {
  const select = e.target as HTMLSelectElement;
  if (select.id !== "documentPicker" || !state.doc) return;
  const id = Number(select.value);
  select.value = String(state.doc.id);
  if (id !== state.doc.id && confirmNavigation())
    openDoc(id).catch(reportError);
});

setSessionEnded(() => {
  closePDF();
  loginPage();
});

function toggleUserMenu(open: boolean) {
  const actions = $("#userActions");
  const toggle = $(".user-toggle");
  if (!actions || !toggle) return;
  actions.hidden = !open;
  toggle.setAttribute("aria-expanded", String(open));
}

document.addEventListener("focusin", (e) => {
  if (
    $("#userActions:not([hidden])") &&
    !(e.target as Element).closest(".user-menu")
  )
    toggleUserMenu(false);
});

document.addEventListener("click", (e) => {
  const target = e.target as Element;
  const userActions = $("#userActions");
  if (target.closest(".user-toggle") && userActions) {
    toggleUserMenu(userActions.hidden);
    return;
  }
  if (
    $("#userActions:not([hidden])") &&
    (!target.closest(".user-menu") || target.closest("button"))
  )
    toggleUserMenu(false);
  let el = (e.target as HTMLElement).closest<
    HTMLElement & { disabled?: boolean }
  >("[data-action]");
  if (!el || el.disabled) return;
  e.preventDefault();
  e.stopPropagation();
  action(el).catch(reportError);
});

document.addEventListener("keydown", (e) => {
  const userToggle = $(".user-toggle");
  if ($("#userActions:not([hidden])") && e.key === "Escape" && userToggle) {
    toggleUserMenu(false);
    userToggle.focus();
    return;
  }
  if (
    e.key === "Escape" &&
    !dialog.open &&
    $(".viewer")?.classList.contains("documents-open")
  ) {
    closeDocumentSidebar();
    return;
  }
  if (
    (e.key === "Enter" || e.key === " ") &&
    (e.target as HTMLElement).matches("[role=button][data-action]")
  ) {
    e.preventDefault();
    (e.target as HTMLElement).click();
  } else if (
    !e.defaultPrevented &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey &&
    state.view === "viewer" &&
    state.doc &&
    !dialog.open &&
    !(e.target as HTMLElement).closest(
      "input, textarea, select, [contenteditable], [role=separator]",
    ) &&
    (e.key === "ArrowLeft" || e.key === "ArrowRight")
  ) {
    const area = $("#canvasArea");
    if (area && area.scrollWidth > area.clientWidth) return;
    e.preventDefault();
    goPage(state.page + (e.key === "ArrowLeft" ? -1 : 1)).catch(reportError);
  }
});

let refreshing = false;
async function refresh() {
  if (
    document.hidden ||
    refreshing ||
    !state.auth ||
    state.view === "setup-identity"
  )
    return;
  refreshing = true;
  const session = state.auth;
  const navigation = state.navigationToken;
  try {
    await Promise.all([
      refreshReviewAlerts(),
      refreshNavigation().catch(() => {}),
      ...(state.view === "project" && state.project && !dialog.open
        ? [refreshCommunicationBar(state.project.id)]
        : []),
    ]);
    if (session !== state.auth || navigation !== state.navigationToken) return;
    else if (
      state.view === "viewer" &&
      !state.draft &&
      !unsent() &&
      !dialog.open
    )
      await reloadDoc();
    else if (state.view === "project" && dialog.open)
      await refreshProjectMail();
    else if (state.view === "project" || state.view === "dashboard")
      await refreshProjectView();
  } catch (e) {
    if (session !== state.auth || navigation !== state.navigationToken) return;
    const status = (e as { status?: number }).status;
    if (status === 401) {
      endSession();
      toast("Votre session a expiré. Reconnectez-vous.", "error");
    } else if (status === 404 && state.view === "viewer" && state.project) {
      await openProject(state.project.id).catch(() => {});
    }
  } finally {
    refreshing = false;
  }
}

setInterval(refresh, 5000);
document.addEventListener("visibilitychange", refresh);

(async () => {
  try {
    state.auth = await api<Auth>("/session");
  } catch {}
  try {
    await start();
  } catch (e) {
    state.auth = null;
    loginPage();
    toast((e as Error).message, "error");
  }
})();
