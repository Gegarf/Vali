import type { Settings } from "./types";
import {
  $,
  api,
  btn,
  dialog,
  endSession,
  es,
  exportLink,
  field,
  form,
  icon,
  modal,
  portalName,
  setPortalName,
  setStudioName,
  studioName,
  shell,
  state,
  textarea,
  toast,
} from "./core";
import { closePDF } from "./viewer";

type VersionCheck = { latest: string; available: boolean };
type StorageUsage = { data_bytes: number; capacity_bytes: number };
let versionCheck: Promise<VersionCheck | null> | undefined;

function requestVersion() {
  return api<VersionCheck>("/settings/version").catch(() => null);
}

function storagePanel(storage: StorageUsage | null) {
  const format = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
  const fraction =
    storage && storage.capacity_bytes > 0
      ? Math.min(1, storage.data_bytes / storage.capacity_bytes)
      : 0;
  const percent =
    fraction > 0 && fraction < 0.0001
      ? "< 0,01"
      : format.format(fraction * 100);
  return (
    '<section class="details"><div class="row">' +
    icon("download") +
    '<h2>Stockage</h2></div><div class="rule"></div>' +
    (storage
      ? '<div class="storage-summary"><strong>' +
        format.format(storage.data_bytes / 1e6) +
        ' Mo stockés</strong><span class="muted">' +
        es(percent) +
        " % de la capacité du volume</span></div>" +
        '<progress class="storage-progress" aria-label="Part du volume occupée par les données de Vali" max="1" value="' +
        fraction +
        '"></progress>'
      : '<p class="muted">Mesure du stockage indisponible.</p>') +
    "</section>"
  );
}

function aboutPanel(s: Settings) {
  return (
    '<section class="details"><div class="row">' +
    icon("info") +
    '<h2>Version</h2></div><div class="rule"></div>' +
    '<div class="version-summary"><div><small>Version installée</small><strong>v' +
    es(s.version) +
    "</strong></div><div><small>Schéma SQLite</small><strong>" +
    String(s.schema_version).padStart(2, "0") +
    '</strong></div><span class="pill" id="versionStatus" aria-live="polite">Vérification…</span></div>' +
    '<div id="versionDetail" class="muted"></div><div class="settings-actions">' +
    btn("check-version", "Vérifier la version", "refresh") +
    '<a class="btn" href="https://github.com/Gegarf/Vali/releases/latest" target="_blank" rel="noopener noreferrer">Versions GitHub</a></div>' +
    "<small>Les mises à jour sont gérées depuis Docker.</small></section>"
  );
}

async function checkVersion(force = false) {
  const panel = document.querySelector<HTMLElement>("#versionStatus");
  const detail = document.querySelector<HTMLElement>("#versionDetail");
  if (!panel || !detail) return;
  const button = document.querySelector<HTMLButtonElement>(
    '[data-action="check-version"]',
  );
  if (button) button.disabled = true;
  panel.className = "pill";
  panel.textContent = "Vérification…";
  detail.textContent = "";
  try {
    if (force || !versionCheck) versionCheck = requestVersion();
    const result = await versionCheck;
    if (!result) throw Error();
    panel.className = "pill " + (result.available ? "changes" : "approved");
    panel.textContent = result.available ? "Mise à jour disponible" : "À jour";
    detail.textContent = "Dernière version stable · v" + result.latest;
  } catch {
    panel.textContent = "Vérification indisponible";
    detail.textContent = "Réessayez pour consulter la dernière version stable.";
  } finally {
    if (button) button.disabled = false;
  }
}

function importDataModal() {
  modal(
    "Importer les données",
    form(
      '<div class="warning">L’import remplace définitivement les projets, PDF, commentaires, comptes et réglages actuels. Vous devrez vous reconnecter avec le mot de passe de l’archive.</div>' +
        '<label>Archive Vali<input type="file" name="archive" accept=".gz,.tar.gz,application/gzip" required></label>' +
        field(
          "confirmation",
          "Saisissez IMPORTER pour confirmer",
          "",
          'required pattern="IMPORTER"',
        ),
      "Importer et remplacer les données",
    ),
    async (data) => {
      const file = data.get("archive");
      if (
        !(file instanceof File) ||
        !file.size ||
        data.get("confirmation") !== "IMPORTER"
      )
        throw Error("Sélectionnez une archive et confirmez l’import.");
      const response = await fetch("/api/settings/import", {
        method: "POST",
        headers: {
          "X-CSRF-Token": state.auth?.csrf || "",
          "X-Vali-Confirmation": "IMPORTER",
          "Content-Type": "application/gzip",
        },
        body: file,
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw Error(result.error || "Échec de l’import.");
      }
      dialog.close();
      endSession(true);
      toast("Données importées. Reconnectez-vous.");
    },
  );
}

function changeAdminPassword() {
  modal(
    "Modifier le mot de passe administrateur",
    form(
      field(
        "current_password",
        "Mot de passe actuel",
        "",
        'required type="password" autocomplete="current-password" maxlength="256"',
      ) +
        field(
          "password",
          "Nouveau mot de passe",
          "",
          'required type="password" autocomplete="new-password" minlength="12" maxlength="256"',
        ) +
        field(
          "confirm_password",
          "Confirmer le nouveau mot de passe",
          "",
          'required type="password" autocomplete="new-password" minlength="12" maxlength="256"',
        ) +
        '<div class="warning">12 caractères minimum. Après la modification, toutes les sessions d’administration seront déconnectées. Les accès clients restent inchangés.</div>',
      "Modifier le mot de passe",
    ),
    async (f) => {
      if (f.get("password") !== f.get("confirm_password"))
        throw Error("Les nouveaux mots de passe ne correspondent pas.");
      await api("/admin/password", "POST", {
        current_password: f.get("current_password"),
        password: f.get("password"),
        confirm_password: f.get("confirm_password"),
      });
      endSession(true);
      toast("Mot de passe administrateur modifié. Reconnectez-vous.");
    },
  );
}

async function emailTemplatesModal() {
  const t = await api<Record<string, string>>("/settings/email-templates");
  modal(
    "Modèles d’e-mails",
    form(
      "<p>Variables disponibles : {portail}, {organisation}, {projet}, {document}, {lien}. Le lien est obligatoire dans chaque message.</p>" +
        field(
          "document_subject",
          "Nouveau document — objet",
          t.document_subject,
          'required maxlength="300"',
        ) +
        textarea("document_body", "Message", t.document_body, 6000) +
        field(
          "reminder_subject",
          "Relance — objet",
          t.reminder_subject,
          'required maxlength="300"',
        ) +
        textarea("reminder_body", "Message", t.reminder_body, 6000),
    ),
    async (data) => {
      await api("/settings/email-templates", "PATCH", Object.fromEntries(data));
      dialog.close();
      toast("Modèles enregistrés.");
    },
  );
}

async function notifyModal(
  id: number,
  kind?: "document" | "reminder",
  onSent?: () => void | Promise<void>,
) {
  const token = state.navigationToken;
  const endpoint = "/documents/" + id + "/email-preview";
  const initialEndpoint = endpoint + (kind ? "?kind=" + kind : "");
  type MailPreview = {
    subject: string;
    body: string;
    kind: string;
    email: string;
    smtp_configured: boolean;
  };
  const initial = await api<MailPreview>(initialEndpoint);
  if (token !== state.navigationToken) return;
  const previewHTML = (mail: MailPreview) =>
    "<strong>" +
    es(mail.subject) +
    '</strong><p style="white-space:pre-wrap">' +
    es(mail.body) +
    "</p>";
  modal(
    kind === "reminder"
      ? "Relancer le client"
      : "Envoyer un e-mail au client",
    form(
      "<p>Destinataire : <strong>" +
        es(initial.email) +
        "</strong></p>" +
        (initial.smtp_configured
          ? ""
          : '<p class="warning">Configurez SMTP dans les paramètres avant d’envoyer un e-mail.</p>') +
        '<label>Modèle<select name="kind"><option value="document">Nouveau document</option><option value="reminder">Relance de relecture</option></select></label><div class="info" id="mailPreview" aria-live="polite">' +
        previewHTML(initial) +
        "</div>",
      "Envoyer",
    ),
    async (data) => {
      await api("/documents/" + id + "/notify", "POST", {
        kind: data.get("kind"),
      });
      dialog.close();
      toast("E-mail mis en file d’envoi.");
      if (onSent) await onSent();
    },
  );
  const select = dialog.querySelector<HTMLSelectElement>(
    'select[name="kind"]',
  )!;
  select.value = initial.kind;
  const preview = $("#mailPreview");
  const submit = dialog.querySelector<HTMLButtonElement>(
    'button[type="submit"]',
  )!;
  submit.disabled = !initial.smtp_configured;
  let requestID = 0;
  const refresh = async () => {
    const request = ++requestID;
    const kind = select.value;
    submit.disabled = true;
    try {
      const result = await api<MailPreview>(endpoint + "?kind=" + kind);
      if (request === requestID && select.isConnected && dialog.open) {
        preview.innerHTML = previewHTML(result);
        submit.disabled = !initial.smtp_configured;
      }
    } catch (e) {
      if (request === requestID && select.isConnected && dialog.open)
        preview.textContent = (e as Error).message;
    }
  };
  select.onchange = () => void refresh();
}

async function about() {
  const token = ++state.navigationToken;
  versionCheck ??= requestVersion();
  const [settings, storage] = await Promise.all([
    api<Settings>("/settings"),
    api<StorageUsage>("/settings/storage").catch(() => null),
  ]);
  if (token !== state.navigationToken) return;
  closePDF();
  shell(
    '<div class="page-head"><div><h1>À propos de Vali</h1><p>Informations sur votre installation de Vali.</p></div></div><div class="settings-block">' +
      aboutPanel(settings) +
      storagePanel(storage) +
      "</div>",
    "<strong>À propos</strong>",
    "about",
  );
  void checkVersion();
}

async function settings() {
  const token = ++state.navigationToken;
  const s = await api<Settings>("/settings");
  if (token !== state.navigationToken) return;
  closePDF();
  setPortalName(s.portal_name);
  setStudioName(s.studio_name);
  shell(
    '<div class="page-head"><div><h1>Paramètres</h1><p>Configuration de votre portail ' +
      es(portalName) +
      '.</p></div></div><div class="settings-block">' +
      '<section class="details"><div class="row">' +
      icon("edit") +
      '<h2>Identité du portail</h2></div><div class="rule"></div><div class="identity-summary"><img class="studio-logo" src="/logo" alt="Logo de l’organisation"><dl><dt>Nom du portail</dt><dd>' +
      es(portalName) +
      "</dd><dt>Organisation</dt><dd>" +
      es(studioName) +
      '</dd></dl></div><div class="row">' +
      btn("identity", "Modifier l’identité", "edit") +
      "</div>" +
      '</section><section class="details"><div class="row">' +
      icon("lock") +
      '<h2>Compte administrateur</h2></div><div class="rule"></div>' +
      btn("admin-password", "Modifier le mot de passe administrateur", "lock") +
      '</section><section class="details"><div class="row">' +
      icon("mail") +
      '<h2>E-mails</h2></div><div class="rule"></div><p>SMTP : ' +
      (s.smtp_configured
        ? '<span class="pill approved">Configuré</span>'
        : '<span class="pill changes">Non configuré</span>') +
      '</p><div class="settings-actions" style="margin-top:12px">' +
      btn("smtp-settings", "Configurer SMTP", "mail") +
      (s.smtp_configured ? btn("smtp-test", "Tester SMTP", "check") : "") +
      btn("email-templates", "Modèles d’e-mails", "edit") +
      '</div></section><section class="details"><div class="row">' +
      icon("download") +
      '<h2>Données du portail</h2></div><div class="rule"></div><p>Transférez l’ensemble des projets, PDF, commentaires et réglages dans une archive.</p>' +
      '<div class="settings-actions">' +
      exportLink("/settings/export", "Exporter les données", "primary") +
      btn("import-data", "Importer une archive", "upload") +
      "</div><small>L’archive contient des informations confidentielles, dont les secrets SMTP et les clés de partage.</small></section>" +
      "</div>",
    "<strong>Paramètres</strong>",
    "settings",
  );
}

async function smtpModal() {
  const s = await api<{
    host: string;
    port: string;
    mode: string;
    user: string;
    from: string;
    has_password: boolean;
  }>("/settings/smtp");
  modal(
    "Configuration SMTP",
    form(
      field("host", "Serveur SMTP", s.host) +
        field(
          "port",
          "Port",
          s.port,
          'required type="number" min="1" max="65535"',
        ) +
        '<label>Chiffrement<select name="mode"><option value="starttls" ' +
        (s.mode === "starttls" ? "selected" : "") +
        '>STARTTLS</option><option value="tls" ' +
        (s.mode === "tls" ? "selected" : "") +
        ">TLS</option></select></label>" +
        field("user", "Identifiant", s.user) +
        field(
          "password",
          "Mot de passe",
          "",
          'type="password" autocomplete="new-password" placeholder="' +
            (s.has_password ? "Mot de passe enregistré" : "Mot de passe SMTP") +
            '"',
        ) +
        '<label class="check"><input type="checkbox" name="clear_password"> Effacer le mot de passe enregistré</label>' +
        field("from", "Expéditeur", s.from),
      "Enregistrer",
    ),
    async (data) => {
      await api("/settings/smtp", "PATCH", {
        ...Object.fromEntries(data),
        clear_password: data.has("clear_password"),
      });
      dialog.close();
      await settings();
      toast("SMTP enregistré.");
    },
  );
}

function smtpTestModal() {
  modal(
    "Tester SMTP",
    form(
      field(
        "email",
        "Destinataire du message de test",
        "",
        'type="email" required',
      ) +
        '<div class="info">Un e-mail de test sera envoyé à cette adresse.</div>',
      "Envoyer le test",
    ),
    async (data) => {
      await api("/settings/smtp/test", "POST", { email: data.get("email") });
      dialog.close();
      toast("Message de test accepté par le serveur SMTP.");
    },
  );
}

function changeIdentity() {
  modal(
    "Identité du portail",
    form(
      field(
        "portal_name",
        "Nom du portail",
        portalName,
        'required maxlength="80"',
      ) +
        field(
          "studio_name",
          "Nom de l’organisation",
          studioName,
          'required maxlength="160"',
        ) +
        '<div class="identity-current"><small>Logo actuel</small><img class="studio-logo" src="/logo" alt="Logo actuel"></div><label>Nouveau logo (PNG ou JPEG, 700 Ko maximum)<input type="file" name="logo" accept="image/png,image/jpeg"></label><label class="check"><input type="checkbox" name="reset">Rétablir le logo Vali</label>',
    ),
    async (data) => {
      const file = data.get("logo");
      const payload: Record<string, string> = {
        portal_name: String(data.get("portal_name")),
        studio_name: String(data.get("studio_name")),
      };
      if (data.has("reset")) payload.logo = "";
      else if (file instanceof File && file.size) {
        if (file.size > 700 * 1024) throw Error("Logo limité à 700 Ko.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        payload.logo = btoa(binary);
      }
      await api("/settings/identity", "PATCH", payload);
      dialog.close();
      await settings();
      toast("Identité enregistrée.");
    },
  );
}

export {
  about,
  changeAdminPassword,
  changeIdentity,
  emailTemplatesModal,
  notifyModal,
  checkVersion,
  importDataModal,
  settings,
  smtpModal,
  smtpTestModal,
};
