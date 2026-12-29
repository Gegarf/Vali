import type { PdfJs, PdfLoadingTask, PdfPage, RenderTask } from "./types";

const pdfModuleUrl = "/assets/vendor/pdfjs/pdf.min.mjs";
export const loadingMessage = "Chargement du document…";

let pdfjsPromise: Promise<PdfJs> | undefined;

export function loadPDFJs() {
  return (pdfjsPromise ??= import(/* @vite-ignore */ pdfModuleUrl).then(
    (pdfjs: PdfJs) => {
      pdfjs.GlobalWorkerOptions.workerSrc =
        "/assets/vendor/pdfjs/pdf.worker.min.mjs";
      return pdfjs;
    },
  ));
}

export class PdfTasks {
  private pdfLoadingTask: PdfLoadingTask | null = null;
  private renderTask: RenderTask | null = null;

  loadDocument(pdfjs: PdfJs, url: string, progress: HTMLElement) {
    const loadingTask = pdfjs.getDocument({
      url,
      cMapUrl: "/assets/vendor/pdfjs/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "/assets/vendor/pdfjs/standard_fonts/",
      wasmUrl: "/assets/vendor/pdfjs/wasm/",
      iccUrl: "/assets/vendor/pdfjs/iccs/",
      disableRange: false,
      disableStream: false,
      isEvalSupported: false,
    });
    this.pdfLoadingTask = loadingTask;
    loadingTask.onProgress = ({ loaded, total }) => {
      if (this.pdfLoadingTask !== loadingTask || !progress.isConnected) return;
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
    return loadingTask;
  }

  destroyLoadingTask(loadingTask: PdfLoadingTask) {
    if (this.pdfLoadingTask === loadingTask) {
      this.pdfLoadingTask = null;
      return loadingTask.destroy();
    }
  }

  close() {
    this.cancelRender();
    this.renderTask = null;
    this.pdfLoadingTask?.destroy().catch(() => {});
    this.pdfLoadingTask = null;
  }

  cancelRender() {
    try {
      this.renderTask?.cancel();
    } catch {}
  }

  clearRenderTask(task: RenderTask) {
    if (this.renderTask === task) this.renderTask = null;
  }

  renderCanvas(
    page: PdfPage,
    pageNumber: number,
    area: HTMLElement,
    zoom: number,
    wrap: HTMLElement,
    onCanvasClick: (e: MouseEvent, canvas: HTMLCanvasElement) => void,
  ) {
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
    wrap.style.width = width + "px";
    wrap.style.height = height + "px";
    let canvas = document.createElement("canvas");
    canvas.className = "page-canvas";
    canvas.width = Math.max(1, Math.floor(viewport.width * ratio));
    canvas.height = Math.max(1, Math.floor(viewport.height * ratio));
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    canvas.setAttribute(
      "aria-label",
      "Page " + pageNumber + " du document PDF",
    );
    wrap.append(canvas);
    canvas.onclick = (e) => onCanvasClick(e, canvas);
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
    this.renderTask = task;
    return task;
  }
}
