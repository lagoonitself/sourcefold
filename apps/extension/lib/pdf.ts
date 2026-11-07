import type { LoadPdfJs } from "@sourcefold/core/capture";

// pdf.js normally parses in a worker it loads from a separate file, which a content script can't
// provide. Handing it the worker module directly makes it parse on this thread instead, which is
// fine for one PDF at a time (the desktop app does the same).
export const loadPdfJs: LoadPdfJs = async () => {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.mjs"),
  ]);
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
  return pdfjs;
};
