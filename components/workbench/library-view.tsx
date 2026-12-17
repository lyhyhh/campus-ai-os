"use client"

import { useEffect, useState } from "react"
import { FileText, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { api } from "@/components/workbench/api"
import type { CatalogDoc, DemoUser, LibraryScope, Sensitivity } from "@/lib/types"

const types = ["规章制度", "学生手册", "办事指南", "培养方案", "其他"]

type DocChunk = { locator: string; text: string; redacted?: boolean }
type DocDetail = Partial<CatalogDoc> & { chunks?: DocChunk[] }

function groupChunks(chunks: DocChunk[]) {
  const groups: { locator: string; items: DocChunk[] }[] = []
  for (const chunk of chunks) {
    const found = groups.find((group) => group.locator === chunk.locator)
    if (found) found.items.push(chunk)
    else groups.push({ locator: chunk.locator, items: [chunk] })
  }
  return groups
}

function sensitivityLabel(sensitivity?: Sensitivity) {
  if (sensitivity === "public") return "公开"
  if (sensitivity === "internal") return "内部"
  if (sensitivity === "personal") return "个人"
  return "—"
}

export function LibraryView({ user, canManage }: { user: DemoUser; canManage: boolean }) {
  const [documents, setDocuments] = useState<CatalogDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [scope, setScope] = useState<LibraryScope>("school")
  const [sensitivity, setSensitivity] = useState<Sensitivity>("internal")
  const [docType, setDocType] = useState("学生手册")
  const [busy, setBusy] = useState(false)
  const [snapshotAt, setSnapshotAt] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [detailDoc, setDetailDoc] = useState<CatalogDoc | null>(null)
  const [detail, setDetail] = useState<{ document: DocDetail; chunks: DocChunk[] } | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const readOnly = user.role === "visitor"

  async function reload() {
    setLoading(true)
    try {
      const data = await api<{ documents: CatalogDoc[]; schoolSnapshotAt?: string | null }>("/api/library")
      setDocuments(data.documents)
      setSnapshotAt(data.schoolSnapshotAt ?? null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "资料列表没有载入")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    api<{ documents: CatalogDoc[]; schoolSnapshotAt?: string | null }>("/api/library")
      .then((data) => {
        if (cancelled) return
        setDocuments(data.documents)
        setSnapshotAt(data.schoolSnapshotAt ?? null)
      })
      .catch((error) => {
        if (!cancelled) toast.error(error instanceof Error ? error.message : "资料列表没有载入")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user.userId])

  async function restore() {
    const form = new FormData()
    form.set("restore", "1")
    setRestoring(true)
    try {
      const data = await api<{ count: number; savedAt: string }>("/api/library", { method: "POST", body: form })
      toast.success(`已恢复 ${data.count} 份学校资料`)
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "没有恢复成功")
    } finally {
      setRestoring(false)
    }
  }

  async function upload(file: File) {
    const form = new FormData()
    form.set("file", file)
    form.set("scope", canManage ? scope : "personal")
    form.set("sensitivity", scope === "personal" ? "personal" : sensitivity)
    form.set("docType", docType)
    setBusy(true)
    try {
      await api("/api/library", { method: "POST", body: form })
      toast.success(`已建立「${file.name}」的检索索引`)
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导入失败")
    } finally {
      setBusy(false)
    }
  }

  async function importSample() {
    const form = new FormData()
    form.set("sample", "1")
    setBusy(true)
    try {
      await api("/api/library", { method: "POST", body: form })
      toast.success("格式示例已放入我的资料")
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导入失败")
    } finally {
      setBusy(false)
    }
  }

  async function remove(doc: CatalogDoc) {
    if (!window.confirm(`删除后不可恢复，确定删除「${doc.fileName}」？`)) return
    try {
      await api("/api/library", { method: "DELETE", body: JSON.stringify({ id: doc.id }) })
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败")
    }
  }

  async function openDetail(doc: CatalogDoc) {
    setDetailDoc(doc)
    setDetail(null)
    setDetailError(null)
    setDetailLoading(true)
    try {
      const data = await api<{ document?: DocDetail; chunks?: DocChunk[] }>(`/api/library?id=${encodeURIComponent(doc.id)}`)
      const document = data.document ?? {}
      setDetail({ document, chunks: data.chunks ?? document.chunks ?? [] })
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "资料内容没有载入")
    } finally {
      setDetailLoading(false)
    }
  }

  function closeDetail() {
    setDetailDoc(null)
    setDetail(null)
    setDetailError(null)
    setDetailLoading(false)
  }

  const detailMeta = { ...(detailDoc ?? {}), ...(detail?.document ?? {}) } as Partial<CatalogDoc>
  const detailChunks = detail?.chunks ?? []

  return (
    <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs tracking-[0.16em] text-zinc-500">资料</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">知识库</h1>
          {canManage ? (
            <Button variant="outline" disabled={restoring || !snapshotAt} onClick={() => void restore()}>
              {restoring ? "正在恢复…" : "恢复上一版学校资料"}
            </Button>
          ) : null}
        </div>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">
          {canManage
            ? "学校资料按敏感级别检索。所有导入的文字都会在本机去掉电话、邮箱、证件号、银行卡和带标签的姓名，检索看到的是脱敏后的原文。个人资料只有你自己能用。扫描版 PDF 和 JPG、PNG、TIF、BMP 照片会在本机识别文字，不上传到外部识别服务。"
            : "这里只查看你有权限阅读的资料。学校资料由管理员导入，学生和教师不能上传或删除学校库。"}
        </p>
        {readOnly ? null : (
        <div className="mt-6 rounded-2xl border bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-zinc-500">
              放入
              <select className="mt-1 h-9 w-full rounded-lg border bg-white px-2 text-sm" value={canManage ? scope : "personal"} disabled={!canManage} onChange={(event) => setScope(event.target.value as LibraryScope)}>
                {canManage ? <option value="school">学校资料</option> : null}
                <option value="personal">我的资料</option>
              </select>
            </label>
            <label className="text-xs text-zinc-500">
              敏感级别
              <select className="mt-1 h-9 w-full rounded-lg border bg-white px-2 text-sm" value={!canManage || scope === "personal" ? "personal" : sensitivity} disabled={!canManage || scope === "personal"} onChange={(event) => setSensitivity(event.target.value as Sensitivity)}>
                <option value="public">公开</option>
                <option value="internal">内部</option>
                <option value="personal">个人</option>
              </select>
            </label>
            <label className="text-xs text-zinc-500">
              类型
              <select className="mt-1 h-9 w-full rounded-lg border bg-white px-2 text-sm" value={docType} onChange={(event) => setDocType(event.target.value)}>
                {types.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed bg-zinc-50 px-4 py-8 text-center">
            <Upload className="size-5 text-zinc-500" />
            <span className="mt-2 text-sm">{busy ? "正在切片并建立索引…" : canManage ? "拖入或选择文件" : "拖入或选择我的资料"}</span>
            <span className="mt-1 text-xs text-zinc-500">{canManage ? "学校资料只有管理员可以添加和删除。当前测试请上传广州华商学院的规章和学生手册。" : "学校资料只有管理员可以添加和删除。这里只能放入我的资料。"}</span>
            <input
              className="hidden"
              type="file"
              accept=".pdf,.docx,.txt,.md,.html,.htm,.csv,.xlsx,.xlsm,.jpg,.jpeg,.png,.tif,.tiff,.bmp"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void upload(file)
                event.target.value = ""
              }}
            />
          </label>
          <Button variant="outline" className="mt-3" disabled={busy} onClick={() => void importSample()}>
            导入格式示例到我的资料
          </Button>
          <p className="mt-2 text-xs leading-5 text-zinc-500">
            {canManage
              ? `格式示例不是华商学院正式规章，只用来检查引用是否指向原文。${snapshotAt ? `上一版学校资料保存在 ${snapshotAt.slice(0, 16).replace("T", " ")}。` : "删除或导入学校资料后，可以恢复到上一版。"}`
              : "格式示例不是华商学院正式规章，只用来检查引用是否指向原文。学校资料只有管理员可以添加和删除。"}
          </p>
        </div>
        )}
        <div className="mt-6 space-y-2">
          {loading ? <p className="text-sm text-zinc-500">正在读取资料…</p> : null}
          {!loading && documents.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-white px-4 py-8 text-sm text-zinc-500">
              {canManage ? "还没有可见资料。学校库为空时，规章问答会拒绝编造答案。" : "还没有你可以查看的资料。学校库由管理员导入。"}
            </div>
          ) : null}
          {documents.map((doc) => (
            <article key={doc.id} className="flex items-start gap-3 rounded-2xl border bg-white px-4 py-3">
              <FileText className="mt-0.5 size-4 text-zinc-500" />
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void openDetail(doc)}>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-sm font-medium underline-offset-4 hover:underline">{doc.fileName}</h2>
                  <Badge variant="outline">{doc.scope === "school" ? "学校" : "个人"}</Badge>
                  <Badge variant="secondary">{doc.sensitivity === "public" ? "公开" : doc.sensitivity === "internal" ? "内部" : "个人"}</Badge>
                </div>
                <p className="mt-1 text-xs text-zinc-500">
                  {doc.docType} · {doc.chunkCount} 个切片 · {doc.chars} 字 · {doc.ownerName}
                </p>
              </button>
              {(doc.scope === "school" ? canManage : doc.ownerId === user.userId) ? (
              <Button variant="ghost" size="icon-sm" onClick={() => void remove(doc)} aria-label="删除资料">
                <Trash2 />
              </Button>
              ) : null}
            </article>
          ))}
        </div>
      </div>
      <Sheet open={detailDoc !== null} onOpenChange={(open) => { if (!open) closeDetail() }}>
        <SheetContent side="right" className="w-full sm:max-w-xl">
          <SheetHeader>
            <SheetTitle className="pr-8">{detailMeta.fileName ?? "资料详情"}</SheetTitle>
            <SheetDescription>这份资料的元信息和全部切片原文。</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-zinc-50 p-3 text-xs dark:bg-zinc-950">
              <div>
                <dt className="text-zinc-500">类型</dt>
                <dd className="mt-0.5">{detailMeta.docType ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">敏感级别</dt>
                <dd className="mt-0.5">{sensitivityLabel(detailMeta.sensitivity)}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">切片数</dt>
                <dd className="mt-0.5">{detailLoading ? "…" : detailChunks.length || (detailMeta.chunkCount ?? "—")}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">字数</dt>
                <dd className="mt-0.5">{detailMeta.chars ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">导入人</dt>
                <dd className="mt-0.5">{detailMeta.ownerName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">导入时间</dt>
                <dd className="mt-0.5">{detailMeta.createdAt ? detailMeta.createdAt.slice(0, 16).replace("T", " ") : "—"}</dd>
              </div>
            </dl>
            {detailLoading ? <p className="mt-4 text-sm text-zinc-500">正在读取资料内容…</p> : null}
            {detailError ? (
              <div className="mt-4">
                <p className="text-sm text-red-600">{detailError}</p>
                <Button variant="outline" size="sm" className="mt-2" onClick={() => detailDoc && void openDetail(detailDoc)}>
                  重试
                </Button>
              </div>
            ) : null}
            {!detailLoading && !detailError && detail && detailChunks.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-500">这份资料没有切片内容。</p>
            ) : null}
            <div className="mt-4 space-y-3">
              {groupChunks(detailChunks).map((group) => (
                <section key={group.locator || "unknown"} className="rounded-xl border p-3">
                  <p className="text-xs font-medium text-zinc-500">{group.locator || "未标注位置"}</p>
                  <div className="mt-2 space-y-3">
                    {group.items.map((chunk, index) => (
                      <div key={index}>
                        <p className="whitespace-pre-wrap text-xs leading-5 text-zinc-700 dark:text-zinc-300">{chunk.text}</p>
                        {chunk.redacted ? (
                          <Badge variant="outline" className="mt-1">
                            已脱敏
                          </Badge>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
