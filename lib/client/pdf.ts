"use client";
// PDF -> text per page, in the browser. The file never leaves the device;
// only its text is sent for analysis.

type PdfJs = typeof import("pdfjs-dist");
let lib: PdfJs | null = null;
async function pdfjs(): Promise<PdfJs> {
  if (lib) return lib;
  lib = await import("pdfjs-dist");
  lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return lib;
}

export async function readPdf(file: File): Promise<{ pages: { page: number; text: string }[]; scannedImages?: string[] }> {
  const p = await pdfjs();
  const doc = await p.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: { page: number; text: string }[] = [];
  const max = Math.min(doc.numPages, 40);
  for (let i = 1; i <= max; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let out = "";
    let lastY: number | null = null;
    for (const it of content.items as { str: string; hasEOL?: boolean; transform: number[]; height: number }[]) {
      if (!("str" in it)) continue;
      const y = it.transform[5];
      if (lastY !== null && Math.abs(y - lastY) > (it.height || 10) * 1.8 && !out.endsWith("\n\n")) out = out.replace(/\n?$/, "\n\n");
      out += it.str;
      if (it.hasEOL) out += "\n";
      lastY = y;
    }
    pages.push({ page: i, text: out.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() });
  }
  const chars = pages.reduce((n, p) => n + p.text.length, 0);
  if (chars / Math.max(1, pages.length) > 40) return { pages };
  // Scanned PDF: render pages to images for the model to read.
  const scannedImages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 4); i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1.6 });
    const canvas = document.createElement("canvas");
    canvas.width = vp.width; canvas.height = vp.height;
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp } as never).promise;
    scannedImages.push(canvas.toDataURL("image/jpeg", 0.82));
  }
  return { pages, scannedImages };
}

export async function imageToDataUrl(file: File, maxSide = 1800): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}
