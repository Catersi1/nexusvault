declare module 'pdfjs-dist/build/pdf.mjs' {
  export const GlobalWorkerOptions: { workerSrc: string }
  export function getDocument(params: { data: Uint8Array }): {
    promise: Promise<{
      numPages: number
      getPage(n: number): Promise<{
        getTextContent(): Promise<{ items: any[] }>
        getViewport(params: { scale: number }): { width: number; height: number }
        render(params: { canvasContext: CanvasRenderingContext2D; viewport: any }): { promise: Promise<void> }
      }>
      destroy(): Promise<void>
    }>
  }
}
