import { promises as fs } from "fs"
import path from "path"
import { NextResponse } from "next/server"
import { writeAudit } from "@/lib/audit"
import { deleteDocument, importDocument, listDocuments, readDocumentDetail, restoreSchoolLibrary, schoolSnapshotSavedAt } from "@/lib/library/store"
import { canManageSchoolLibrary } from "@/lib/access"
import { readSession } from "@/lib/session"
import type { LibraryScope, Sensitivity } from "@/lib/types"

export const dynamic = "force-dynamic"

const SCOPES = new Set<LibraryScope>(["school", "personal"])
const LEVELS = new Set<Sensitivity>(["public", "internal", "personal"])

export async function GET(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  const id = new URL(request.url).searchParams.get("id")
  if (id) {
    const document = await readDocumentDetail(user, id)
    if (!document) return NextResponse.json({ error: "找不到这份资料。" }, { status: 404 })
    return NextResponse.json({ document })
  }
  const documents = await listDocuments(user)
  const schoolSnapshotAt = canManageSchoolLibrary(user) ? await schoolSnapshotSavedAt() : null
  return NextResponse.json({ documents, schoolSnapshotAt })
}

export async function POST(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  if (user.role === "visitor") return NextResponse.json({ error: "访客仅可浏览和提问。" }, { status: 403 })
  try {
    const form = await request.formData()
    if (form.get("restore") === "1") {
      const restored = await restoreSchoolLibrary(user)
      await writeAudit(user, {
        action: "restore-library",
        resource: "学校资料",
        scope: "school",
        sensitivity: "",
        route: "local-index",
        decision: "allow",
        latencyMs: 0,
        skillIds: [],
        citationIds: [],
        detail: `恢复到 ${restored.savedAt}，${restored.count} 份`,
      })
      return NextResponse.json({ ok: true, ...restored, schoolSnapshotAt: await schoolSnapshotSavedAt() })
    }
    if (form.get("sample") === "1") {
      const buffer = await fs.readFile(path.join(process.cwd(), "samples", "导入格式示例.md"))
      const doc = await importDocument({
        user,
        fileName: "导入格式示例.md",
        buffer,
        scope: "personal",
        sensitivity: "personal",
        docType: "其他",
      })
      await writeAudit(user, {
        action: "import",
        resource: doc.fileName,
        scope: doc.scope,
        sensitivity: doc.sensitivity,
        route: "local-index",
        decision: "allow",
        latencyMs: 0,
        skillIds: [],
        citationIds: [],
        detail: "格式示例，不是学校正式文件",
      })
      return NextResponse.json({ document: doc })
    }
    const file = form.get("file")
    if (!(file instanceof File)) return NextResponse.json({ error: "请选择要导入的文件。" }, { status: 400 })
    const scope = String(form.get("scope") ?? "school")
    const sensitivity = String(form.get("sensitivity") ?? "internal")
    const docType = String(form.get("docType") ?? "其他")
    if (!SCOPES.has(scope as LibraryScope) || !LEVELS.has(sensitivity as Sensitivity)) {
      return NextResponse.json({ error: "资料范围或敏感级别不正确。" }, { status: 400 })
    }
    if (scope === "school" && !canManageSchoolLibrary(user)) {
      return NextResponse.json({ error: "只有管理员可以添加学校资料。" }, { status: 403 })
    }
    const buffer = Buffer.from(await file.arrayBuffer())
    const doc = await importDocument({
      user,
      fileName: file.name,
      buffer,
      scope: scope as LibraryScope,
      sensitivity: sensitivity as Sensitivity,
      docType,
    })
    await writeAudit(user, {
      action: "import",
      resource: doc.fileName,
      scope: doc.scope,
      sensitivity: doc.sensitivity,
      route: "local-index",
      decision: "allow",
      latencyMs: 0,
      skillIds: [],
      citationIds: [],
      detail: `${doc.docType}，${doc.chunkCount} 个切片`,
    })
    return NextResponse.json({ document: doc })
  } catch (error) {
    const message = error instanceof Error ? error.message : "导入失败"
    await writeAudit(user, {
      action: "import",
      resource: "library",
      scope: "",
      sensitivity: "",
      route: "local-index",
      decision: "deny",
      latencyMs: 0,
      skillIds: [],
      citationIds: [],
      detail: message,
    })
    return NextResponse.json({ error: message }, { status: message.includes("管理员") ? 403 : 400 })
  }
}

export async function DELETE(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  try {
    const body = (await request.json()) as { id?: string }
    if (!body.id) return NextResponse.json({ error: "缺少资料编号。" }, { status: 400 })
    const doc = await deleteDocument(user, body.id)
    await writeAudit(user, {
      action: "delete-document",
      resource: doc.fileName,
      scope: doc.scope,
      sensitivity: doc.sensitivity,
      route: "local-index",
      decision: "allow",
      latencyMs: 0,
      skillIds: [],
      citationIds: [],
      detail: "",
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : "删除失败"
    return NextResponse.json({ error: message }, { status: message.includes("不能") || message.includes("管理员") ? 403 : 400 })
  }
}
