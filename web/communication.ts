import type { Notification, Project } from "./types";
import {
  $,
  api,
  btn,
  date,
  es,
  form,
  icon,
  isAdmin,
  modal,
  pill,
  projectShareState,
  state,
} from "./core";
import { notifyModal } from "./settings";

type MailKind = "document" | "reminder";

let communicationRequest = 0;

function communicationBar(project: Project) {
  if (!isAdmin()) return "";
  return '<section class="communication-bar" aria-label="Communication avec le client">' +
    '<div class="communication-client"><strong>' +
    es(project.email || "Adresse e-mail à renseigner") +
    '</strong><small id="communicationLastSend">Chargement des envois…</small>' +
    '<small id="communicationLastReminder" hidden></small></div>' +
    '<div class="communication-actions">' +
    '<button type="button" class="btn small communication-history" data-action="project-mail">' +
    icon("clock") +
    "<span>Historique</span>" +
    '<span id="communicationHistoryCount">(0)</span></button>' +
    btn("communication-remind", "Relancer", "bell", "small communication-remind") +
    btn("communication-send", "Envoyer un e-mail", "mail", "small primary") +
    "</div></section>";
}

function notificationDate(notification: Notification) {
  return notification.sent_at || notification.created_at;
}

function newestFirst(a: Notification, b: Notification) {
  return Date.parse(notificationDate(b)) - Date.parse(notificationDate(a));
}

function updateCommunicationBar(projectID: number, notifications: Notification[]) {
  if (!isAdmin() || state.view !== "project" || state.project?.id !== projectID)
    return;
  const successful = notifications.filter((notification) => notification.status === "sent");
  const lastSend = [...successful].sort(newestFirst)[0];
  const lastReminder = successful
    .filter((notification) => notification.kind === "reminder")
    .sort(newestFirst)[0];
  const lastSendElement = $("#communicationLastSend");
  if (lastSendElement) {
    lastSendElement.textContent = lastSend
      ? (lastSend.kind === "reminder" ? "Dernière relance le " : "Dernier envoi le ") +
        date(notificationDate(lastSend))
      : "Aucun e-mail envoyé";
  }
  const reminderElement = $("#communicationLastReminder");
  if (reminderElement) {
    const showReminder = lastReminder && lastReminder.id !== lastSend?.id;
    reminderElement.hidden = !showReminder;
    reminderElement.textContent = showReminder
      ? "Dernière relance le " + date(notificationDate(lastReminder))
      : "";
  }
  const historyCount = $("#communicationHistoryCount");
  if (historyCount) historyCount.textContent = "(" + notifications.length + ")";
}

async function refreshCommunicationBar(projectID: number) {
  const request = ++communicationRequest;
  try {
    const notifications = await api<Notification[]>(
      "/projects/" + projectID + "/notifications",
    );
    if (request === communicationRequest)
      updateCommunicationBar(projectID, notifications);
  } catch {
    // The project remains usable when the notification history is unavailable.
  }
}

function communicationTitle(kind: MailKind) {
  return kind === "reminder" ? "Relancer le client" : "Envoyer un e-mail";
}

function projectCommunicationModal(kind: MailKind) {
  if (!isAdmin() || !state.project) return;
  const project = state.project;
  const title = communicationTitle(kind);
  const shareState = projectShareState(project);
  if (shareState !== "active") {
    const neverShared = shareState === "never";
    modal(
      title,
      '<div class="warning">' +
        (neverShared
          ? "Le lien de partage a été créé automatiquement. Partagez-le au client avant d’envoyer un e-mail."
          : "L’accès client est actuellement coupé. Rétablissez l’accès avant d’envoyer un e-mail.") +
        "</div>" +
        btn(
          "client-access",
          neverShared ? "Partager au client" : "Gérer l’accès client",
          "link",
          "primary",
        ),
    );
    return;
  }
  const documents = project.phases.flatMap((phase) =>
    phase.documents
      .filter((document) => !document.locked)
      .map((document) => ({ document, phase })),
  );
  if (!documents.length) {
    const total = project.phases.reduce(
      (sum, phase) => sum + phase.documents.length,
      0,
    );
    const firstPhase = project.phases[0];
    const action = !total
      ? firstPhase
        ? btn(
            "upload",
            "Ajouter un PDF",
            "upload",
            "primary",
            'data-id="' + firstPhase.id + '"',
          )
        : btn("new-phase", "Ajouter une phase", "plus", "primary")
      : "";
    modal(
      title,
      '<div class="warning">' +
        (!total
          ? "Ajoutez au moins un document avant de contacter le client."
          : kind === "reminder"
            ? "Tous les documents sont validés. Aucune relance n’est nécessaire."
            : "Aucun document n’est disponible pour cet envoi.") +
        "</div>" +
        action,
    );
    return;
  }
  const currentID = state.doc?.id;
  const choices = documents
    .map(({ document, phase }) => {
      const checked = document.id === currentID ? " checked" : "";
      return '<label class="communication-document"><input type="radio" name="document_id" value="' +
        document.id +
        '" required' +
        checked +
        '><span class="communication-document-main"><strong>' +
        es(document.name) +
        '</strong><span class="communication-document-meta">' +
        es(phase.name) +
        " · " +
        pill(document.status) +
        "</span></span></label>";
    })
    .join("");
  modal(
    title,
    form(
      '<p class="muted">Sélectionnez le PDF à mentionner dans l’e-mail. Le lien donne accès à l’ensemble du projet.</p>' +
        '<div class="communication-documents">' +
        choices +
        "</div>",
      "Continuer",
    ),
    async (data) => {
      const documentID = Number(data.get("document_id"));
      if (!documents.some(({ document }) => document.id === documentID))
        throw Error("Sélectionnez un PDF dans le projet.");
      await notifyModal(documentID, kind, () =>
        refreshCommunicationBar(project.id),
      );
    },
  );
}

export {
  communicationBar,
  projectCommunicationModal,
  refreshCommunicationBar,
  updateCommunicationBar,
};
