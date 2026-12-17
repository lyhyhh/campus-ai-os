import mammoth from "mammoth"
import * as XLSX from "xlsx"
import { ocrImage, ocrPdf } from "@/lib/library/ocr"
import { chunkPlainText } from "@/lib/rag/text"

const ALLOWED = new Set([
  "pdf",
  "docx",
  "txt",
  "md",
  "markdown",
  "html",
  "htm",
  "csv",
  "xlsx",
  "xlsm",
  "jpg",
  "jpeg",
  "png",
  "tif",
  "tiff",
  "bmp",
])
const IMAGES = new Set(["jpg", "jpeg", "png", "tif", "tiff", "bmp"])

export function extensionOf(fileName: string) {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? ""
  return ext
}

export function assertSupported(fileName: string, size: number) {
  const ext = extensionOf(fileName)
  if (!ALLOWED.has(ext)) {
    throw new Error("只支持 PDF、Word（.docx）、TXT、Markdown、HTML、CSV、Excel，以及 JPG、PNG、TIF、BMP 图片。")
  }
  if (size > 20 * 1024 * 1024) throw new Error("单个文件不能超过 20MB。")
}

export async function extractText(fileName: string, buffer: Buffer) {
  const ext = extensionOf(fileName)
  if (ext === "pdf") return extractPdf(buffer)
  if (IMAGES.has(ext)) return ocrImage(buffer, ext)
  if (ext === "docx") return extractDocx(buffer)
  if (ext === "html" || ext === "htm") return stripHtml(buffer.toString("utf8"))
  if (ext === "csv" || ext === "txt" || ext === "md" || ext === "markdown") return buffer.toString("utf8")
  if (ext === "xlsx" || ext === "xlsm") return extractSheet(buffer)
  throw new Error("不支持的文件类型。")
}

async function extractPdf(buffer: Buffer) {
  const { extractText: readPdf } = await import("unpdf")
  const result = await readPdf(new Uint8Array(buffer), { mergePages: false })
  const pages = Array.isArray(result.text) ? result.text : [result.text]
  const body = pages.map((page, index) => `[[PAGE:${index + 1}]]\n${page}`).join("\n")
  if (body.replace(/\s+/g, "").length >= 20) return body
  return ocrPdf(buffer)
}

async function extractDocx(buffer: Buffer) {
  const result = await mammoth.extractRawText({ buffer })
  return result.value
}

function extractSheet(buffer: Buffer) {
  const book = XLSX.read(buffer, { type: "buffer" })
  return book.SheetNames.map((name) => {
    const sheet = book.Sheets[name]
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1, raw: false })
    const lines = rows
      .map((row, index) => `行${index + 1}：${row.map((cell) => String(cell ?? "")).join(" | ")}`)
      .join("\n")
    return `# ${name}\n${lines}`
  }).join("\n\n")
}

function stripHtml(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
}

export function buildChunks(text: string) {
  const cleaned = text.replace(/\u0000/g, "").trim()
  if (cleaned.replace(/\s+/g, "").length < 20) {
    throw new Error("没有提取到足够的文字。扫描件和照片已在本机尝试识别；如果仍然失败，请换更清晰的文件，或改用可选中文字的 PDF、Word。")
  }
  const chunks = chunkPlainText(cleaned)
  if (!chunks.length) throw new Error("文件里没有足够的文字来建立索引。")
  return chunks
}
