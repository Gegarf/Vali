import type { Doc, PdfJs, PdfLoadingTask, PdfPage, Project } from "./types";
import {
  $,
  api,
  app,
  brand,
  btn,
  date,
  dialog,
  es,
  exportLink,
  field,
  form,
  icon,
  isAdmin,
  modal,
  pill,
  previewURL,
  previewing,
  state,
  studioName,
  textarea,
  toast,
  setPageTitle,
  showURL,
} from "./core";
import { openProject, refreshReviewAlerts } from "./projects";

const pdfModuleUrl = "/assets/vendor/pdfjs/pdf.min.mjs";
const loadingMessage = "Chargement du document…";

let pdfjsPromise: Promise<PdfJs> | undefined;
let pdfLoadingTask: PdfLoadingTask | null = null;

function loadPDFJs() {
  return (pdfjsPromise ??= import(/* @vite-ignore */ pdfModuleUrl).then(
    (pdfjs: PdfJs) => {
      pdfjs.GlobalWorkerOptions.workerSrc =
        "/assets/vendor/pdfjs/pdf.worker.min.mjs";
      return pdfjs;
    },
  ));
}

let commentWidth = 340;

try {
  const saved = JSON.parse(localStorage.getItem("vali-display") || "null");
  if (
    saved &&
    Number.isInteger(saved.width) &&
    saved.width >= 260 &&
    saved.width <= 640
  )
    commentWidth = saved.width;
} catch {}

function applyCommentWidth() {
  document.documentElement.style.setProperty(
    "--remark-width",
    commentWidth + "px",
  );
}

applyCommentWidth();

function readingPreferenceKey(doc: Doc) {
  const role = previewing() ? "preview" : state.auth?.role;
  return `vali-reading:${role}:${doc.id}:${doc.created_at}`;
}

function restoreReadingPreferences(doc: Doc) {
  state.page = 1;
  state.zoom = 1;
  try {
    const saved = JSON.parse(
      localStorage.getItem(readingPreferenceKey(doc)) || "null",
    );
    if (
      Number.isInteger(saved?.page) &&
      saved.page >= 1 &&
      saved.page <= doc.pages
    )
      state.page = saved.page;
    if (Number.isFinite(saved?.zoom) && saved.zoom >= 0.5 && saved.zoom <= 4)
      state.zoom = saved.zoom;
  } catch {}
}

function saveReadingPreferences() {
  if (!state.doc) return;
  try {
    localStorage.setItem(
      readingPreferenceKey(state.doc),
      JSON.stringify({ page: state.page, zoom: state.zoom }),
    );
  } catch {}
}

let renderedWidth = 0;
let renderedZoom = 1;
let composerOpen = false;
let stopWatchingWidth: (() => void) | null = null;
let clearPinchPreview: (() => void) | null = null;

function closePDF() {
  clearPinchPreview?.();
  stopWatchingWidth?.();
  stopWatchingWidth = null;
  renderedWidth = 0;
  state.navigationToken++;
  state.renderToken++;
  try {
    state.renderTask?.cancel();
  } catch {}
  state.renderTask = null;
  pdfLoadingTask?.destroy().catch(() => {});
  pdfLoadingTask = null;
  state.pdf = null;
  state.doc = null;
  state.draft = null;
  composerOpen = false;
  state.selected = null;
}

async function openDoc(id: number, knownProject?: Project) {
  const navigation = ++state.navigationToken;
  const doc = await api<Doc>("/documents/" + id);
  if (navigation !== state.navigationToken) return;
  const project =
    knownProject?.id === doc.project_id
      ? knownProject
      : await api<Project>("/projects/" + doc.project_id);
  if (navigation !== state.navigationToken) return;
  closePDF();
  const token = state.renderToken;
  state.doc = doc;
  state.project = project;
  restoreReadingPreferences(doc);
  state.filter = "all";
  state.view = "viewer";
  showURL(
    isAdmin() ? "/documents/" + id : previewURL("/projet?document=" + id),
  );
  setPageTitle(doc.name);
  renderViewer();
  const docId = doc.id;
  const canvasArea = $("#canvasArea");
  const progress = $("#pdfProgress");
  try {
    const pdfjs = await loadPDFJs();
    if (token !== state.renderToken) return;
    const loadingTask = pdfjs.getDocument({
      url: previewURL("/api/documents/" + id + "/file"),
      cMapUrl: "/assets/vendor/pdfjs/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "/assets/vendor/pdfjs/standard_fonts/",
      wasmUrl: "/assets/vendor/pdfjs/wasm/",
      iccUrl: "/assets/vendor/pdfjs/iccs/",
      disableRange: false,
      disableStream: false,
      isEvalSupported: false,
    });
    pdfLoadingTask = loadingTask;
    loadingTask.onProgress = ({ loaded, total }) => {
      if (pdfLoadingTask !== loadingTask || !progress.isConnected) return;
      if (!Number.isFinite(total) || total <= 0) {
        progress.textContent = loadingMessage;
        return;
      }
      const percent = Math.max(
        0,
        Math.min(100, Math.round((loaded / total) * 100)),
      );
      progress.textContent = `Chargement du document… ${percent} %`;
    };
    const pdf = await loadingTask.promise;
    if (
      state.renderToken !== token ||
      state.doc?.id !== docId ||
      state.view !== "viewer"
    ) {
      if (pdfLoadingTask === loadingTask) {
        pdfLoadingTask = null;
        await loadingTask.destroy();
      }
      return;
    }
    state.pdf = pdf;
    await renderPage();
  } catch (e) {
    if (canvasArea.isConnected && state.doc?.id === docId)
      canvasArea.innerHTML =
        '<div class="empty"><h3>Impossible de lire ce PDF</h3><p>' +
        es((e as Error).message) +
        '</p><a class="btn" target="_blank" rel="noopener" href="' +
        previewURL("/api/documents/" + id + "/file") +
        '">Ouvrir le PDF</a></div>';
  }
}

function viewerSidebar() {
  const phases = state.project!.phases;
  return (
    brand(true) +
    phases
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
                '">' +
                icon("file") +
                "<span>" +
                es(d.name) +
                "</span></button>",
            )
            .join("") +
          "</div>",
      )
      .join("")
  );
}

function viewerHead() {
  let d = state.doc!;
  return (
    btn(
      "back-project",
      "",
      "back",
      "icon",
      'title="Retour au projet" aria-label="Retour au projet"',
    ) +
    '<div class="viewer-title"><small>' +
    es(d.project_name) +
    " / " +
    es(d.phase_name) +
    "</small><h3>" +
    es(d.name) +
    '</h3></div><div class="row">' +
    pill(d.decisions[0]?.status || "review") +
    (previewing() ? '<span class="pill">Aperçu client</span>' : "") +
    (d.locked ? pill("locked") : "") +
    "</div>"
  );
}

function documentPicker() {
  const options = state
    .project!.phases.filter((phase) => phase.documents.length)
    .map(
      (phase) =>
        '<optgroup label="' +
        es(phase.name) +
        '">' +
        phase.documents
          .map(
            (doc) =>
              '<option value="' +
              doc.id +
              '"' +
              (doc.id === state.doc!.id ? " selected" : "") +
              ">" +
              es(doc.name) +
              "</option>",
          )
          .join("") +
        "</optgroup>",
    )
    .join("");
  return (
    '<label class="document-picker"><span>Document</span><select id="documentPicker">' +
    options +
    "</select></label>"
  );
}

function watchViewerWidth(area: HTMLElement) {
  let width = area.offsetWidth;
  let timer: ReturnType<typeof setTimeout>;
  const observer = new ResizeObserver(() => {
    if (width === area.offsetWidth) return;
    width = area.offsetWidth;
    updateCommentDivider();
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (area.isConnected && area.offsetWidth !== renderedWidth)
        renderPage().catch(showRenderError);
    }, 150);
  });
  observer.observe(area, { box: "border-box" });
  stopWatchingWidth = () => {
    clearTimeout(timer);
    observer.disconnect();
  };
}

function showRenderError(e: unknown) {
  if ((e as Error).name !== "RenderingCancelledException")
    toast("Erreur d’affichage de la page.", "error");
}

function clampZoom(zoom: number) {
  return Math.max(0.5, Math.min(4, zoom));
}

function showZoom(zoom: number) {
  $("#zoomVal").textContent = Math.round(zoom * 100) + " %";
}

function bindZoomGestures(area: HTMLElement) {
  area.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey || !e.deltaY || !state.pdf || dialog.open) return;
      e.preventDefault();
      let delta = e.deltaY;
      if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16;
      if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= area.clientHeight;
      const step = Math.max(-0.25, Math.min(0.25, delta / 480));
      setZoom(state.zoom - step).catch(showRenderError);
    },
    { passive: false },
  );

  const measurePinch = (e: TouchEvent) => {
    const [first, second] = [e.touches[0], e.touches[1]];
    return {
      x: (first.clientX + second.clientX) / 2,
      y: (first.clientY + second.clientY) / 2,
      distance: Math.hypot(
        first.clientX - second.clientX,
        first.clientY - second.clientY,
      ),
    };
  };
  let pinch: {
    wrap: HTMLElement;
    start: ReturnType<typeof measurePinch>;
    center: ReturnType<typeof measurePinch>;
    scrollLeft: number;
    scrollTop: number;
    anchorX: number;
    anchorY: number;
    zoom: number;
    previewZoom: number;
  } | null = null;
  area.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length > 2 && pinch) clearPinchPreview?.();
      if (
        e.touches.length !== 2 ||
        clearPinchPreview ||
        !state.pdf ||
        dialog.open
      )
        return;
      const wrap = area.querySelector<HTMLElement>(".canvas-wrap");
      if (
        !wrap ||
        Number(wrap.dataset.page) !== state.page ||
        renderedZoom !== state.zoom
      )
        return;
      const start = measurePinch(e);
      if (!start.distance) return;
      e.preventDefault();
      const bounds = wrap.getBoundingClientRect();
      const anchorX = (start.x - bounds.left) / bounds.width;
      const anchorY = (start.y - bounds.top) / bounds.height;
      pinch = {
        wrap,
        start,
        center: start,
        anchorX,
        anchorY,
        scrollLeft: area.scrollLeft,
        scrollTop: area.scrollTop,
        zoom: state.zoom,
        previewZoom: state.zoom,
      };
      wrap.style.transformOrigin = `${anchorX * 100}% ${anchorY * 100}%`;
      clearPinchPreview = () => {
        pinch = null;
        clearPinchPreview = null;
        wrap.style.removeProperty("transform");
        wrap.style.removeProperty("transform-origin");
        if (area.isConnected) showZoom(state.zoom);
      };
    },
    { passive: false },
  );
  area.addEventListener(
    "touchmove",
    (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const center = measurePinch(e);
      pinch.center = center;
      pinch.previewZoom = clampZoom(
        (pinch.zoom * center.distance) / pinch.start.distance,
      );
      const x = center.x - pinch.start.x + area.scrollLeft - pinch.scrollLeft;
      const y = center.y - pinch.start.y + area.scrollTop - pinch.scrollTop;
      pinch.wrap.style.transform = `translate(${x}px, ${y}px) scale(${pinch.previewZoom / pinch.zoom})`;
      showZoom(pinch.previewZoom);
    },
    { passive: false },
  );
  area.addEventListener("touchend", (e) => {
    if (!pinch || !clearPinchPreview || e.touches.length >= 2) return;
    const { anchorX, anchorY, center, previewZoom, zoom } = pinch;
    const clear = clearPinchPreview;
    pinch = null;
    if (previewZoom === zoom) {
      clear();
      return;
    }
    setZoom(previewZoom, (wrap) => {
      const bounds = wrap.getBoundingClientRect();
      area.scrollLeft += bounds.left + anchorX * bounds.width - center.x;
      area.scrollTop += bounds.top + anchorY * bounds.height - center.y;
    })
      .catch((error) => {
        if (clearPinchPreview === clear) {
          state.zoom = zoom;
          saveReadingPreferences();
        }
        showRenderError(error);
      })
      .finally(() => {
        if (clearPinchPreview === clear) clear();
      });
  });
  area.addEventListener("touchcancel", () => {
    if (pinch) clearPinchPreview?.();
  });
}

function renderViewer() {
  app.innerHTML =
    '<div class="viewer"><header id="viewerHead" class="viewer-head">' +
    viewerHead() +
    "</header>" +
    documentPicker() +
    '<div class="viewer-layout"><aside class="viewer-side">' +
    viewerSidebar() +
    '</aside><section class="viewer-center"><div class="toolbar"><div class="row">' +
    btn("prev-page", "", "left", "icon", 'aria-label="Page précédente"') +
    '<div class="pager"><input id="pageInput" type="number" min="1" max="' +
    state.doc!.pages +
    '" value="' +
    state.page +
    '" aria-label="Numéro de page"><small>/ ' +
    state.doc!.pages +
    "</small></div>" +
    btn("next-page", "", "chevron", "icon", 'aria-label="Page suivante"') +
    '</div><div class="row">' +
    btn("zoom-out", "", "minus", "icon", 'aria-label="Zoom arrière"') +
    '<small id="zoomVal" class="zoom-text">' +
    Math.round(state.zoom * 100) +
    " %</small>" +
    btn("zoom-in", "", "plus", "icon", 'aria-label="Zoom avant"') +
    btn(
      "fit",
      "",
      "fit",
      "icon",
      'title="Ajuster à la largeur" aria-label="Ajuster à la largeur"',
    ) +
    '</div></div><div id="canvasArea" class="canvas-area" tabindex="0" role="region" aria-label="Document PDF"><div id="pdfProgress" class="loading" role="status">' +
    loadingMessage +
    '</div></div></section><div id="commentDivider" class="comment-divider" role="separator" tabindex="0" aria-orientation="vertical" aria-controls="commentPane" aria-label="Redimensionner la colonne de discussion" title="Glisser pour ajuster la largeur"></div><aside class="comment-pane" id="commentPane"></aside></div></div>';
  $("#pageInput").onchange = (e) =>
    goPage(Number((e.target as HTMLInputElement).value)).catch(showRenderError);
  renderComments();
  bindCommentDivider();
  const area = $("#canvasArea");
  watchViewerWidth(area);
  bindZoomGestures(area);
}

function maxCommentWidth() {
  return Math.min(
    640,
    Math.floor(window.innerWidth * (window.innerWidth <= 820 ? 0.48 : 0.42)),
  );
}

function updateCommentDivider() {
  const divider = $("#commentDivider");
  if (!divider || window.innerWidth <= 560) return;
  divider.setAttribute("aria-valuemin", "260");
  divider.setAttribute("aria-valuemax", String(maxCommentWidth()));
  divider.setAttribute(
    "aria-valuenow",
    String(Math.round($("#commentPane").getBoundingClientRect().width)),
  );
}

function bindCommentDivider() {
  const divider = $("#commentDivider");
  const pane = $("#commentPane");
  let startX = 0;
  let startWidth = 0;
  const setWidth = (width: number) => {
    commentWidth = Math.max(
      260,
      Math.min(maxCommentWidth(), Math.round(width)),
    );
    applyCommentWidth();
    updateCommentDivider();
  };
  const finish = () => {
    try {
      localStorage.setItem(
        "vali-display",
        JSON.stringify({ width: commentWidth }),
      );
    } catch {}
  };
  divider.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    divider.focus();
    startX = e.clientX;
    startWidth = pane.getBoundingClientRect().width;
    divider.setPointerCapture(e.pointerId);
    divider.classList.add("dragging");
  };
  divider.onpointermove = (e) => {
    if (!divider.hasPointerCapture(e.pointerId)) return;
    setWidth(startWidth + startX - e.clientX);
  };
  divider.onlostpointercapture = () => {
    divider.classList.remove("dragging");
    finish();
  };
  divider.onkeydown = (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setWidth(
      pane.getBoundingClientRect().width + (e.key === "ArrowLeft" ? 20 : -20),
    );
    finish();
  };
  updateCommentDivider();
}

function canWrite() {
  const d = state.doc!;
  return (
    !previewing() &&
    (!d.locked || (isAdmin() && d.decisions[0]?.status === "submitted"))
  );
}

function unsent() {
  const text = $("#commentBody")?.value;
  return !!(compactComposerOnMobile() ? text : text?.trim());
}

window.addEventListener("beforeunload", (e) => {
  if (unsent()) {
    e.preventDefault();
    e.returnValue = true;
  }
});

function clearComposer() {
  const body = $("#commentBody");
  if (body) body.value = "";
  state.draft = null;
  composerOpen = false;
}

function compactComposerOnMobile() {
  return (
    !!$(".comment-pane.compact-review") &&
    matchMedia("(max-width: 560px)").matches
  );
}

function openComposer() {
  composerOpen = true;
  renderComments();
  $("#commentBody")?.focus();
}

function cancelComposer() {
  const mobile = compactComposerOnMobile();
  if (
    mobile &&
    unsent() &&
    !confirm("Annuler et abandonner le commentaire en cours ?")
  )
    return;
  clearComposer();
  renderPins();
  renderComments();
  if (mobile) $(".compose-toggle")?.focus({ preventScroll: true });
}

function setCommentSending(sending: boolean) {
  const body = $("#commentBody");
  if (body) body.disabled = sending;
  const actions = document.querySelectorAll<HTMLButtonElement>(
    '[data-action="send-comment"], [data-action="finish-review"]',
  );
  for (const button of actions) button.disabled = sending;
  const cancel = document.querySelector<HTMLButtonElement>(
    '.compact-review [data-action="cancel-draft"]',
  );
  if (cancel && (!sending || compactComposerOnMobile()))
    cancel.disabled = sending;
}

async function renderPage(positionPage?: (wrap: HTMLElement) => void) {
  if (!state.pdf || state.view !== "viewer") return;
  if (!positionPage) clearPinchPreview?.();
  let seq = ++state.renderToken;
  try {
    state.renderTask?.cancel();
  } catch {}
  let area = $("#canvasArea");
  const pageNumber = state.page;
  let page: PdfPage;
  try {
    page = await state.pdf.getPage(pageNumber);
  } catch (e) {
    if (seq === state.renderToken) throw e;
    return;
  }
  if (seq !== state.renderToken || !area.isConnected) return;
  const layoutWidth = area.offsetWidth;
  const zoom = state.zoom;
  let natural = page.getViewport({ scale: 1 });
  const padding = getComputedStyle(area);
  const available = Math.max(
    180,
    area.clientWidth -
      parseFloat(padding.paddingLeft) -
      parseFloat(padding.paddingRight),
  );
  let displayScale = Math.min(available / natural.width, 1.8) * zoom;
  let viewport = page.getViewport({ scale: displayScale });
  const ratio = Math.min(
    devicePixelRatio || 1,
    2,
    Math.sqrt(16_000_000 / (viewport.width * viewport.height)),
    4096 / Math.max(viewport.width, viewport.height),
  );
  let width = Math.ceil(viewport.width),
    height = Math.ceil(viewport.height);
  let wrap = document.createElement("div");
  wrap.className = "canvas-wrap" + (!canWrite() ? " readonly" : "");
  wrap.dataset.page = String(pageNumber);
  wrap.style.width = width + "px";
  wrap.style.height = height + "px";
  let canvas = document.createElement("canvas");
  canvas.className = "page-canvas";
  canvas.width = Math.max(1, Math.floor(viewport.width * ratio));
  canvas.height = Math.max(1, Math.floor(viewport.height * ratio));
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  canvas.setAttribute("aria-label", "Page " + pageNumber + " du document PDF");
  wrap.append(canvas);
  canvas.onclick = (e) => {
    if (state.page !== pageNumber) return;
    if (!canWrite()) {
      toast("Ce document n’est plus ouvert à la relecture.", "error");
      return;
    }
    if ($("#commentBody:disabled") || state.draft?.editId) {
      $("#commentBody")?.focus();
      return;
    }
    let r = canvas.getBoundingClientRect();
    state.draft = {
      page: state.page,
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    };
    state.selected = null;
    renderPins();
    renderComments();
    setTimeout(() => $("#commentBody")?.focus(), 20);
  };
  const context = canvas.getContext("2d");
  if (!context) throw Error("Canevas indisponible.");
  const task = page.render({
    canvasContext: context,
    viewport,
    transform: [
      canvas.width / viewport.width,
      0,
      0,
      canvas.height / viewport.height,
      0,
      0,
    ],
  });
  state.renderTask = task;
  try {
    await task.promise;
  } catch (e) {
    if (seq === state.renderToken) throw e;
    return;
  } finally {
    if (state.renderTask === task) state.renderTask = null;
  }
  if (seq !== state.renderToken || !area.isConnected) return;
  const pageChanged =
    area.querySelector(".canvas-wrap")?.getAttribute("data-page") !==
    wrap.dataset.page;
  area.replaceChildren(wrap);
  if (pageChanged) area.scrollTo(0, 0);
  renderedWidth = layoutWidth;
  renderedZoom = zoom;
  positionPage?.(wrap);
  renderPins();
  if (pageChanged)
    area
      .querySelector(".pin.active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  $("#pageInput").value = String(state.page);
  showZoom(zoom);
  let prev = $('[data-action="prev-page"]'),
    next = $('[data-action="next-page"]');
  (prev as HTMLButtonElement).disabled = state.page === 1;
  (next as HTMLButtonElement).disabled = state.page === state.doc!.pages;
}

async function goPage(n: number) {
  n = Math.min(state.doc!.pages, Math.max(1, Math.trunc(n) || 1));
  if (n === state.page) {
    $("#pageInput").value = String(n);
    return;
  }
  state.page = n;
  saveReadingPreferences();
  state.selected = null;
  renderComments();
  await renderPage();
}

async function setZoom(
  zoom: number,
  positionPage?: (wrap: HTMLElement) => void,
) {
  zoom = clampZoom(zoom);
  if (!positionPage) clearPinchPreview?.();
  if (state.zoom === zoom) return;
  state.zoom = zoom;
  saveReadingPreferences();
  await renderPage(positionPage);
}

function renderPins() {
  let wrap = $(".canvas-wrap");
  if (!wrap || !state.doc) return;
  const page = Number(wrap.dataset.page);
  wrap.querySelectorAll(".pin").forEach((el) => el.remove());
  for (let c of state.doc.comments.filter((c) => c.page === page)) {
    let b = document.createElement("button");
    b.className = "pin" + (state.selected === c.id ? " active" : "");
    b.style.left = c.x * 100 + "%";
    b.style.top = c.y * 100 + "%";
    b.textContent = String(c.number);
    b.dataset.action = "select-comment";
    b.dataset.id = String(c.id);
    b.title = "Remarque " + c.number + " — " + c.author;
    b.setAttribute("aria-label", b.title);
    wrap.append(b);
  }
  if (state.draft?.page === page && !state.draft.editId) {
    let b = document.createElement("span");
    b.className = "pin draft";
    b.style.left = state.draft.x * 100 + "%";
    b.style.top = state.draft.y * 100 + "%";
    b.textContent = "+";
    wrap.append(b);
  }
}

function renderComments() {
  const pane = $("#commentPane");
  if (!pane) return;
  const d = state.doc!;
  const writable = canWrite();
  const compact = writable && isAdmin() && !d.locked;
  const oldText = $("#commentBody")?.value || "";
  const sending = !!$("#commentBody:disabled");
  pane.classList.toggle("compact-review", compact);
  const oldList = $(".comment-list");
  const oldScroll = oldList?.scrollTop || 0;
  const atBottom =
    !oldList || oldList.scrollHeight - oldList.clientHeight - oldScroll < 40;
  const comments = d.comments.filter(
    (c) =>
      state.filter === "all" ||
      (state.filter === "page" && c.page === state.page),
  );
  const entries = comments.map((c) => ({
    timestamp: Date.parse(c.created_at),
    html:
      '<div class="comment-card ' +
      (state.selected === c.id ? "active" : "") +
      '" data-action="select-comment" data-id="' +
      c.id +
      '" tabindex="0" role="button"><div class="row"><span class="comment-num">' +
      c.number +
      '</span><div style="flex:1;min-width:0"><div class="comment-author">' +
      es(c.author) +
      '</div><div class="comment-meta">' +
      (c.page ? "Page " + c.page : "Commentaire général") +
      " · " +
      (c.edited_at ? "Modifiée le " + date(c.edited_at) : date(c.created_at)) +
      "</div></div>" +
      "</div><p>" +
      es(c.body) +
      '</p><div class="row">' +
      (c.mine && writable && !state.draft
        ? btn(
            "edit-comment",
            "",
            "edit",
            "icon small",
            'data-id="' +
              c.id +
              '"' +
              ' title="Modifier" aria-label="Modifier"',
          ) +
          btn(
            "delete-comment",
            "",
            "trash",
            "icon small danger",
            'data-id="' +
              c.id +
              '"' +
              ' title="Supprimer" aria-label="Supprimer"',
          )
        : "") +
      "</div></div>",
  }));
  if (state.filter === "all") {
    for (const decision of d.decisions) {
      entries.push({
        timestamp: Date.parse(decision.created_at),
        html:
          '<div class="conversation-decision"><div class="spread"><strong>' +
          es(decision.author) +
          "</strong>" +
          pill(decision.status) +
          "</div><small>" +
          date(decision.created_at) +
          "</small>" +
          (decision.note ? "<p>" + es(decision.note) + "</p>" : "") +
          "</div>",
      });
    }
  }
  entries.sort((a, b) => a.timestamp - b.timestamp);
  pane.innerHTML =
    '<div class="comment-head"><div class="spread"><h2>Discussion <span class="muted" style="font-size:13px;font-weight:400">' +
    d.comments.length +
    "</span></h2>" +
    '</div><div class="filters">' +
    [
      ["all", "Toutes"],
      ["page", "Cette page"],
    ]
      .map(
        ([key, label]) =>
          '<button class="filter ' +
          (state.filter === key ? "active" : "") +
          '" data-action="filter" data-filter="' +
          key +
          '">' +
          label +
          "</button>",
      )
      .join("") +
    "</div></div>" +
    '<div class="comment-list">' +
    (entries.length
      ? entries.map((e) => e.html).join("")
      : '<div class="comment-empty">' +
        icon("message") +
        "<strong>Aucun échange dans cette discussion</strong><span>" +
        (writable
          ? isAdmin()
            ? "Écrivez un commentaire ou cliquez sur un point du PDF pour ajouter un repère."
            : "Touchez ou cliquez sur le PDF pour ajouter une remarque."
          : d.locked
            ? "La relecture est verrouillée."
            : "Votre retour a été envoyé à " + es(studioName) + ".") +
        "</span></div>") +
    "</div>" +
    (compact
      ? btn(
          "open-composer",
          "Commenter",
          "message",
          "compose-toggle",
          `aria-controls="commentComposer" aria-expanded="${composerOpen || !!state.draft || !!oldText}"`,
        )
      : "") +
    (writable && (isAdmin() || state.draft)
      ? '<div class="compose" id="commentComposer"><div class="spread"><strong>' +
        (state.draft?.editId
          ? "Modifier la remarque"
          : state.draft?.page
            ? "Remarque · page " + state.draft.page
            : "Commentaire général") +
        "</strong>" +
        (state.draft
          ? btn(
              "cancel-draft",
              "",
              "close",
              "icon",
              'aria-label="Annuler la remarque"',
            )
          : compact
            ? btn("cancel-draft", "Annuler", "", "small compose-cancel")
            : "") +
        '</div><textarea id="commentBody" maxlength="6000" placeholder="Écrivez votre commentaire…" aria-label="Votre commentaire"></textarea><div class="spread">' +
        "<small>" +
        (state.draft?.page
          ? "Repère sur le PDF"
          : "Discussion avec le client") +
        "</small>" +
        btn(
          "send-comment",
          "",
          state.draft?.editId ? "check" : "send",
          "primary icon small",
          state.draft?.editId
            ? 'aria-label="Enregistrer" title="Enregistrer"'
            : 'aria-label="Envoyer" title="Envoyer"',
        ) +
        "</div></div>"
      : writable && entries.length
        ? '<div class="compose"><small>Touchez ou cliquez sur le PDF pour ajouter une remarque.</small></div>'
        : "") +
    decisionPanel(d, writable);
  const body = $("#commentBody");
  if (body) {
    body.value = oldText;
    if (compact)
      body.oninput = () => {
        composerOpen = true;
        $(".compose-toggle").setAttribute("aria-expanded", "true");
      };
  }
  if (sending) setCommentSending(true);
  const list = $(".comment-list");
  list.scrollTop = atBottom ? list.scrollHeight : oldScroll;
}

async function selectComment(id: number) {
  let c = state.doc!.comments.find((c) => c.id === id);
  if (!c) return;
  state.selected = id;
  if (c.page && c.page !== state.page) {
    state.page = c.page;
    saveReadingPreferences();
    await renderPage();
  }
  if (state.selected !== id) return;
  renderPins();
  renderComments();
  document
    .querySelector('.comment-card[data-id="' + id + '"]')
    ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

async function reloadDoc(force = false) {
  const id = state.doc?.id;
  if (!id) return;
  const updated = await api<Doc>("/documents/" + id);
  const previous = state.doc;
  if (previous?.id !== id || state.view !== "viewer") return;
  if (BigInt(updated.version) < BigInt(previous.version)) return;
  if (
    !force &&
    (unsent() || state.draft || dialog.open || $("#commentBody:disabled"))
  )
    return;
  if (!force && JSON.stringify(updated) === JSON.stringify(previous)) return;

  const renamed = updated.name !== previous.name;
  const status = updated.decisions[0]?.status || "review";
  state.doc = updated;
  const projectDoc = state.project?.phases
    .flatMap((f) => f.documents)
    .find((d) => d.id === id);
  if (projectDoc) {
    projectDoc.name = updated.name;
    projectDoc.status = status;
    projectDoc.locked = updated.locked;
    projectDoc.comments = updated.comments.length;
  }
  if (renamed) {
    setPageTitle(updated.name);
    const sidebarTitle = $(".viewer-doc.current > span:last-child");
    if (sidebarTitle) sidebarTitle.textContent = updated.name;
    const picker = document.querySelector<HTMLSelectElement>("#documentPicker");
    const option = picker?.selectedOptions[0];
    if (option) option.textContent = updated.name;
  }
  if (
    renamed ||
    updated.project_name !== previous.project_name ||
    updated.phase_name !== previous.phase_name ||
    updated.locked !== previous.locked ||
    status !== (previous.decisions[0]?.status || "review")
  )
    $("#viewerHead").innerHTML = viewerHead();

  const writable = canWrite();
  if (!writable) state.draft = null;
  $(".canvas-wrap")?.classList.toggle("readonly", !writable);
  renderPins();
  renderComments();
}

function decisionPanel(d: Doc, writable: boolean) {
  const last = d.decisions[0];
  let html =
    '<div class="decision-box"><div class="spread"><strong>Relecture</strong>' +
    pill(last?.status || "review") +
    "</div>";
  if (previewing())
    html += '<div class="info">Aperçu client en lecture seule.</div>';
  else if (writable)
    html +=
      '<div class="row">' +
      btn(
        "finish-review",
        isAdmin()
          ? last?.status === "submitted"
            ? "Valider le retour client"
            : "Valider et verrouiller"
          : "Valider la relecture",
        "check",
        "primary",
      ) +
      "</div>";
  else html += '<div class="info">Les commentaires sont verrouillés.</div>';
  if (!state.draft && !unsent())
    html +=
      '<div class="row">' +
      exportLink("/documents/" + d.id + "/annotated", "PDF annoté", "small") +
      "</div>";
  return html + "</div>";
}

function decisionModal() {
  if (!canWrite()) return;
  if (unsent() || state.draft) {
    toast("Envoyez ou annulez le commentaire en cours.", "error");
    return;
  }
  const d = state.doc!;
  const admin = isAdmin();
  const submitted = d.decisions[0]?.status === "submitted";
  modal(
    admin
      ? submitted
        ? "Valider le retour client"
        : "Valider et verrouiller"
      : "Valider le document",
    form(
      admin
        ? "<p><strong>" +
            es(d.name) +
            "</strong></p>" +
            textarea("note", "Réponse globale au client (facultative)") +
            '<div class="info">Le retour apparaîtra dans la discussion. Les commentaires seront verrouillés pour les deux parties.</div>'
        : textarea("note", "Commentaire global (facultatif)") +
            '<div class="validation-warning">Cette validation est définitive. Vos commentaires seront verrouillés.</div>',
      admin && !submitted ? "Envoyer et verrouiller" : "Valider définitivement",
    ),
    async (data) => {
      await api("/documents/" + d.id + "/decisions", "POST", {
        status: admin ? "acknowledged" : "submitted",
        note: data.get("note"),
        version: d.version,
      });
      dialog.close();
      await reloadDoc(true);
      toast(
        !admin
          ? "Validation enregistrée."
          : submitted
            ? "Retour client validé."
            : "Retour enregistré. Relecture verrouillée.",
      );
      if (admin) void refreshReviewAlerts();
    },
  );
}

async function documentEdit(id: number) {
  const d = await api<Doc>("/documents/" + id);
  state.doc = d;
  modal(
    "Paramètres du document",
    form(
      field("name", "Titre du document", d.name, 'required maxlength="180"') +
        '<label>Phase<select name="phase_id">' +
        state
          .project!.phases.map(
            (f) =>
              '<option value="' +
              f.id +
              '" ' +
              (f.id === d.phase_id ? "selected" : "") +
              ">" +
              es(f.position + " · " + f.name) +
              "</option>",
          )
          .join("") +
        "</select></label>" +
        btn("delete-document", "Supprimer le document", "trash", "danger"),
    ),
    async (f) => {
      let v: Record<string, unknown> = Object.fromEntries(f);
      v.phase_id = Number(v.phase_id);
      await api("/documents/" + d.id, "PATCH", v);
      dialog.close();
      await openProject(d.project_id);
      toast("Document mis à jour.");
    },
  );
}

export {
  cancelComposer,
  canWrite,
  clearComposer,
  closePDF,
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
  unsent,
};
