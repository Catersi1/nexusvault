import * as pdfjsImport from 'pdfjs-dist/build/pdf.js';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

type PdfjsApi = {
  getDocument: (src: unknown) => { promise: Promise<unknown> };
  GlobalWorkerOptions: { workerSrc: string };
};

const pdfjsLib = (
  (pdfjsImport as { GlobalWorkerOptions?: unknown }).GlobalWorkerOptions
    ? pdfjsImport
    : (pdfjsImport as { default: PdfjsApi }).default
) as PdfjsApi;

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
window.pdfjsLib = pdfjsLib;
