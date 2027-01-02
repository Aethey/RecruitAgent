import { extname } from "node:path";
import mammoth from "mammoth";
import { AppError } from "./errors.ts";

/** Text of a résumé file. Runs on this computer only. */
export async function resumeText(filename: string, data: Buffer): Promise<string> {
  let text: string;
  try {
    switch (extname(filename).toLowerCase()) {
      case ".docx": text = (await mammoth.extractRawText({ buffer: data })).value.replace(/\n{2,}/g, "\n"); break;
      case ".pdf": text = await pdfText(data); break;
      case ".md": case ".txt": text = data.toString("utf8"); break;
      default: throw new AppError(415, "対応している形式は .docx、.pdf、.md、.txt です。");
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(422, "ファイルを読み取れませんでした。別の形式で保存してもう一度お試しください。");
  }
  text = text.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
  if (text.length < 50) throw new AppError(422, "文字を読み取れませんでした。スキャン画像の PDF には対応していません。");
  if (text.length > 60_000) throw new AppError(413, "ファイルの文字数が多すぎます。");
  return text;
}
async function pdfText(data: Buffer): Promise<string> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(data), verbosity: 0 });
  try {
    const pdf = await task.promise, pages: string[] = [];
    for (let number = 1; number <= Math.min(pdf.numPages, 30); number++) {
      const content = await (await pdf.getPage(number)).getTextContent();
      pages.push(content.items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : "") : "").join(""));
    }
    return pages.join("\n\n");
  } finally { await task.destroy(); }
}
