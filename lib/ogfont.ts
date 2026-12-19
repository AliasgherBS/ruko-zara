import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Inter ExtraBold (SIL Open Font License) for generated images.
export async function interBold() {
  try {
    const data = await readFile(join(process.cwd(), "assets/inter-latin-800-normal.woff"));
    return [{ name: "Inter", data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, weight: 800 as const, style: "normal" as const }];
  } catch {
    return [];
  }
}
