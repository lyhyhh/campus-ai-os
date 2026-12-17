import { promises as fs } from "fs"
import path from "path"
import { canDeleteDoc, canManageSchoolLibrary, canReadDoc } from "@/lib/access"
import { prepareChunkText, redactCampusText } from "@/lib/privacy/redact"
import { exclusive, readJson, writeJson } from "@/lib/io"
import { catalogPath, chunksPath, libraryFilesDir, schoolSnapshotFilesDir, schoolSnapshotPath } from "@/lib/paths"
import { embedTexts } from "@/lib/model/openai"
import { ensureBundledLibrary } from "@/lib/library/bundled"
import { assertSupported, buildChunks, extensionOf, extractText } from "@/lib/library/parse"
import { chunkMatches } from "@/lib/rag/focus"
import { rankChunks, toCitations, type RankedChunk } from "@/lib/rag/retrieve"
import type { CatalogDoc, Chunk, DemoUser, LibraryScope, Sensitivity } from "@/lib/types"

type LibraryState = { docs: CatalogDoc[]; chunks: Chunk[] }

async function loadState(): Promise<LibraryState> {
  const [docs, chunks] = await Promise.all([
    readJson<CatalogDoc[]>(catalogPath, []),
    readJson<Chunk[]>(chunksPath, []),
  ])
  return { docs, chunks }
}

export async function listDocuments(user: DemoUser) {
  await ensureBundledLibrary()
  const { docs } = await loadState()
  return docs.filter((doc) => canReadDoc(doc, user))
}

export async function readDocumentDetail(user: DemoUser, id: string) {
  await ensureBundledLibrary()
  const { docs, chunks } = await loadState()
  const doc = docs.find((item) => item.id === id)
  if (!doc || !canReadDoc(doc, user)) return null
  return {
    fileName: doc.fileName,
    docType: doc.docType,
    sensitivity: doc.sensitivity,
    scope: doc.scope,
    chars: doc.chars,
    createdAt: doc.createdAt,
    chunks: chunks
      .filter((chunk) => chunk.docId === doc.id)
      .map((chunk) => ({ locator: chunk.locator, text: chunk.text, redacted: Boolean(doc.redacted) })),
  }
}

export async function searchLibrary(user: DemoUser, query: string, sourceName = "本校") {
  await ensureBundledLibrary()
  const { docs, chunks } = await loadState()
  const visible = new Set(docs.filter((doc) => canReadDoc(doc, user)).map((doc) => doc.id))
  const ranked = await rankChunks(query, chunks.filter((chunk) => visible.has(chunk.docId)))
  return citeFocused(ranked, sourceName, query)
}

export async function searchPublicLibrary(query: string, sourceName = "本校") {
  await ensureBundledLibrary()
  const { docs, chunks } = await loadState()
  const visible = new Set(docs.filter((doc) => doc.scope === "school" && doc.sensitivity === "public").map((doc) => doc.id))
  const ranked = await rankChunks(query, maskChunks(chunks.filter((chunk) => visible.has(chunk.docId))))
  return citeFocused(ranked, sourceName, query)
}

function citeFocused(ranked: RankedChunk[], sourceName: string, query: string) {
  const matched = ranked.filter((chunk) => chunkMatches(chunk.text, query))
  return toCitations(matched, sourceName, query)
}

function maskChunks(chunks: Chunk[]) {
  return chunks.map((chunk) => ({ ...chunk, text: prepareChunkText(chunk.docType, chunk.text) }))
}

export async function importDocument(input: {
  user: DemoUser
  fileName: string
  buffer: Buffer
  scope: LibraryScope
  sensitivity: Sensitivity
  docType: string
  remember?: boolean
}) {
  if (input.scope === "school" && !canManageSchoolLibrary(input.user)) {
    throw new Error("只有管理员可以添加学校资料。")
  }
  assertSupported(input.fileName, input.buffer.length)
  const extracted = await extractText(input.fileName, input.buffer)
  const text = redactCampusText(extracted)
  const sensitivity: Sensitivity = input.scope === "personal" ? "personal" : input.sensitivity
  const pieces = buildChunks(text)
  const embeddings = sensitivity === "public" ? await embedTexts(pieces.map((piece) => piece.text)).catch(() => null) : null
  return exclusive(async () => {
    const state = await loadState()
    if (input.scope === "school" && input.remember !== false) await writeSchoolSnapshot(state)
    const id = crypto.randomUUID()
    const storedName = `${id}.${extensionOf(input.fileName) || "txt"}`
    const filesDir = libraryFilesDir
    await fs.mkdir(filesDir, { recursive: true })
    await fs.writeFile(path.join(filesDir, storedName), input.buffer)
    const doc: CatalogDoc = {
      id,
      fileName: path.basename(input.fileName),
      storedName,
      scope: input.scope,
      ownerId: input.user.userId,
      ownerName: input.user.name,
      sensitivity,
      docType: input.docType || "其他",
      chars: text.replace(/\s+/g, "").length,
      chunkCount: pieces.length,
      createdAt: new Date().toISOString(),
      redacted: text !== extracted,
    }
    const chunks: Chunk[] = pieces.map((piece, index) => ({
      id: `${id}:${index + 1}`,
      docId: id,
      fileName: doc.fileName,
      scope: doc.scope,
      ownerId: doc.ownerId,
      sensitivity: doc.sensitivity,
      docType: doc.docType,
      text: piece.text,
      locator: piece.locator,
      embedding: embeddings?.[index],
    }))
    state.docs.unshift(doc)
    state.chunks.push(...chunks)
    await writeJson(catalogPath, state.docs)
    await writeJson(chunksPath, state.chunks)
    return doc
  })
}

export async function deleteDocument(user: DemoUser, id: string) {
  return exclusive(async () => {
    const state = await loadState()
    const doc = state.docs.find((item) => item.id === id)
    if (!doc) throw new Error("找不到这份资料。")
    if (!canDeleteDoc(doc, user)) throw new Error(doc.scope === "school" ? "只有管理员可以删除学校资料。" : "你不能删除这份资料。")
    if (doc.scope === "school") await writeSchoolSnapshot(state)
    state.docs = state.docs.filter((item) => item.id !== id)
    state.chunks = state.chunks.filter((item) => item.docId !== id)
    await writeJson(catalogPath, state.docs)
    await writeJson(chunksPath, state.chunks)
    await fs.rm(path.join(libraryFilesDir, doc.storedName), { force: true })
    return doc
  })
}

type SchoolSnapshot = { savedAt: string; docs: CatalogDoc[]; chunks: Chunk[] }

async function writeSchoolSnapshot(state: LibraryState) {
  const docs = state.docs.filter((doc) => doc.scope === "school")
  const ids = new Set(docs.map((doc) => doc.id))
  const chunks = state.chunks.filter((chunk) => ids.has(chunk.docId))
  await fs.rm(schoolSnapshotFilesDir, { recursive: true, force: true })
  await fs.mkdir(schoolSnapshotFilesDir, { recursive: true })
  for (const doc of docs) {
    try {
      await fs.copyFile(path.join(libraryFilesDir, doc.storedName), path.join(schoolSnapshotFilesDir, doc.storedName))
    } catch {
      // 检索用的是切片。原件缺失时仍保存目录，恢复后问答还能用到正文。
    }
  }
  const savedAt = new Date().toISOString()
  await writeJson(schoolSnapshotPath, { savedAt, docs, chunks } satisfies SchoolSnapshot)
  return savedAt
}

export async function schoolSnapshotSavedAt() {
  const snapshot = await readJson<SchoolSnapshot | null>(schoolSnapshotPath, null)
  return snapshot?.savedAt ?? null
}

export async function restoreSchoolLibrary(user: DemoUser) {
  if (!canManageSchoolLibrary(user)) throw new Error("只有管理员可以恢复学校资料。")
  return exclusive(async () => {
    const snapshot = await readJson<SchoolSnapshot | null>(schoolSnapshotPath, null)
    if (!snapshot?.docs) throw new Error("还没有可恢复的上一版学校资料。")
    for (const doc of snapshot.docs) {
      const source = path.join(schoolSnapshotFilesDir, doc.storedName)
      try {
        await fs.copyFile(source, path.join(libraryFilesDir, doc.storedName))
      } catch {
        // 没有原件时仍恢复切片。
      }
    }
    const state = await loadState()
    const personalDocs = state.docs.filter((doc) => doc.scope !== "school")
    const personalIds = new Set(personalDocs.map((doc) => doc.id))
    const currentSchool = state.docs.filter((doc) => doc.scope === "school")
    const kept = new Set(snapshot.docs.map((doc) => doc.storedName))
    for (const doc of currentSchool) {
      if (!kept.has(doc.storedName)) await fs.rm(path.join(libraryFilesDir, doc.storedName), { force: true })
    }
    await writeJson(catalogPath, [...snapshot.docs, ...personalDocs])
    await writeJson(chunksPath, [...snapshot.chunks, ...state.chunks.filter((chunk) => personalIds.has(chunk.docId))])
    return { savedAt: snapshot.savedAt, count: snapshot.docs.length }
  })
}

export async function schoolDocumentCount() {
  const { docs } = await loadState()
  return docs.filter((doc) => doc.scope === "school").length
}
