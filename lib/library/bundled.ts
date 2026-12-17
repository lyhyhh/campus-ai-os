import { promises as fs } from "fs"
import path from "path"
import { readJson } from "@/lib/io"
import { catalogPath } from "@/lib/paths"
import { USERS } from "@/lib/users"
import type { CatalogDoc } from "@/lib/types"

const root = path.join(process.cwd(), "knowledge", "huashang")

let pending: Promise<void> | null = null

export function ensureBundledLibrary() {
  if (!pending) {
    pending = importMissing().catch((error) => {
      pending = null
      throw error
    })
  }
  return pending
}

async function importMissing() {
  const files = await listSources()
  if (!files.length) return
  const docs = await readJson<CatalogDoc[]>(catalogPath, [])
  const present = new Set(docs.map((doc) => doc.fileName))
  const missing = files.filter((file) => !present.has(file.fileName))
  if (!missing.length) return
  const { importDocument } = await import("@/lib/library/store")
  for (const file of missing) {
    const buffer = Buffer.from(file.body)
    await importDocument({
      user: USERS.admin,
      fileName: file.fileName,
      buffer,
      scope: "school",
      sensitivity: "public",
      docType: file.docType,
      remember: false,
    })
  }
}

async function listSources() {
  const found: { fileName: string; docType: string; body: string }[] = []
  let entries: string[] = []
  try {
    entries = await walk(root)
  } catch {
    return found
  }
  for (const absolute of entries) {
    const raw = await fs.readFile(absolute, "utf8")
    const title = raw.match(/^title:\s*(.+)$/m)?.[1]?.trim()
    const docId = raw.match(/^doc_id:\s*(.+)$/m)?.[1]?.trim()
    const library = raw.match(/^library:\s*(.+)$/m)?.[1]?.trim()
    if (!title || !docId) continue
    const docType = docId === "handbook-2025" ? "学生手册" : library === "service_guide" ? "办事指南" : "规章制度"
    const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, "").trim()
    found.push({ fileName: displayName(title, docId), docType, body: `# ${title}\n\n${body}` })
  }
  return found
}

function displayName(title: string, docId: string) {
  const clean = title.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim()
  const stem = clean.slice(0, 70) || docId
  return `${stem}（${docId}）.md`
}

async function walk(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const files = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) return walk(full)
      if (entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md") return [full]
      return []
    }),
  )
  return files.flat()
}
