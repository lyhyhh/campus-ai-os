"use client"

import { useEffect, useState } from "react"
import { Plus, Upload } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { SkillPublishDialog } from "@/components/workbench/skill-publish-dialog"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/components/workbench/api"
import { MarkdownView } from "@/components/workbench/markdown-view"
import type { SkillSummary } from "@/lib/types"

type SkillRow = SkillSummary & { mine?: boolean }
type Detail = SkillRow & { body: string; references: { name: string; content: string }[]; ownerId?: string | null }

const SKILL_EXAMPLES: Record<string, string[]> = {
  "answering-policy": ["请假制度在学生手册里是怎么规定的", "缓考是否允许，依据哪一条"],
  "building-checklist": ["请列出请假要准备的材料清单和办理步骤", "办理缓考要准备哪些材料，找哪个部门"],
  "planning-study": ["根据我的成绩做一份学习计划", "我想补考高等数学，帮我安排接下来四周怎么学"],
  "recommending-materials": ["帮我推荐已导入的英语学习材料", "资料库里有没有毕业论文的相关资料"],
  "warning-academic-risk": ["按我的成绩和出勤看一下学业风险", "我挂了两门，帮我做风险预警"],
  "drafting-notice": ["帮我写一份通知，说明明天下午三点在礼堂集合"],
  "meeting-minutes": ["把刚才的班会整理成会议纪要"],
  "weekly-brief": ["帮我写一份工作周报，本周进展是完成了读书笔记"],
  "polishing-prose": ["把这段话帮我润色得正式一点"],
  "proofreading-text": ["帮我校对下面这段有没有语病"],
  "replying-mail": ["帮我回复老师，说明周五可以到办公室"],
  "translating-bilingual": ["把这段活动说明翻译成英文"],
  "planning-event": ["帮我写一个社团招新的活动方案"],
  "skill-creator": ["把这段重复任务写成可复用技能"],
}

function parseDescription(raw: string, skillId?: string) {
  const triggerMatch = raw.match(/触发说法[：:]\s*(.+?)(?:\s*。?\s*不要用于|$)/)
  const excludeMatch = raw.match(/不要用于[：:]\s*(.+?)\s*[。""]?\s*$/)
  const main = raw
    .replace(/\s*触发说法[：:].*$/, "")
    .replace(/\s*不要用于[：:].*$/, "")
    .trim()
  const triggers = triggerMatch
    ? triggerMatch[1].split(/[,，、]\s*/).map((s) => s.trim()).filter(Boolean)
    : []
  const excludes = excludeMatch
    ? excludeMatch[1].split(/[,，、]\s*/).map((s) => s.trim()).filter(Boolean)
    : []
  const examples = (skillId && SKILL_EXAMPLES[skillId]) || []
  return { main, triggers, excludes, examples }
}

function isCustom(skill: SkillRow) {
  return skill.source !== "builtin"
}

function sourceLabel(skill: SkillRow) {
  if (skill.fromMarket) return "来自市场"
  if (skill.source === "builtin") return "内置"
  if (skill.source === "upload") return "上传"
  if (skill.mine) return "我创建的"
  return "他人的"
}

function statusLabel(skill: SkillRow) {
  if (skill.locked) return "默认 · 始终启用"
  if (skill.withdrawn) return "已下架 · 仍可使用"
  if (!skill.installed) return "未添加"
  return skill.enabled ? "已启用" : "已停用"
}

function canToggle(skill: SkillRow) {
  if (skill.locked) return false
  return skill.mine === true || skill.fromMarket === true
}

function canPublish(skill: SkillRow, canCreate: boolean) {
  return canCreate && skill.mine === true && isCustom(skill)
}

function canRemoveDownload(skill: SkillRow) {
  return skill.fromMarket === true && skill.mine !== true
}

function canDelete(skill: SkillRow, isAdmin: boolean) {
  if (!isCustom(skill)) return false
  if (skill.mine === true) return true
  return isAdmin
}

export function SkillsView({ onRun, isAdmin, canCreate }: { onRun: (skill: { id: string; title: string }) => void; isAdmin: boolean; canCreate: boolean }) {
  const [installed, setInstalled] = useState<SkillRow[]>([])
  const [query, setQuery] = useState("")
  const [detail, setDetail] = useState<Detail | null>(null)
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState({ title: "", description: "", instructions: "", oneLiner: "" })
  const [loading, setLoading] = useState(true)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SkillRow | null>(null)

  async function reload() {
    setLoading(true)
    try {
      const data = await api<{ installed: SkillRow[] }>("/api/skills")
      setInstalled(data.installed)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载失败，请稍后再试")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    api<{ installed: SkillRow[] }>("/api/skills")
      .then((data) => {
        if (cancelled) return
        setInstalled(data.installed)
      })
      .catch((error) => {
        if (!cancelled) toast.error(error instanceof Error ? error.message : "加载失败，请稍后再试")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const needle = query.trim().toLowerCase()
  const matches = (skill: SkillRow) => !needle || `${skill.title}\n${skill.description}`.toLowerCase().includes(needle)
  const mineSkills = installed.filter((skill) => !skill.locked && (skill.mine === true || skill.fromMarket === true || (isAdmin && isCustom(skill))) && matches(skill))
  const defaultSkills = installed.filter((skill) => skill.locked === true && matches(skill))

  async function act(body: Record<string, unknown>) {
    await api("/api/skills", { method: "POST", body: JSON.stringify(body) })
    await reload()
  }

  async function publishSkill(skill: SkillRow) {
    if (pendingId) return
    setPendingId(skill.id)
    try {
      await actMarket({ action: "publish", id: skill.id })
      setDetail((current) => (current?.id === skill.id ? { ...current, published: true } : current))
      toast.success(skill.published ? `已更新市场里的${skill.title}` : `已把${skill.title}发布到技能市场`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "发布失败，请稍后再试")
    } finally {
      setPendingId(null)
    }
  }

  async function unpublishSkill(skill: SkillRow) {
    if (pendingId) return
    setPendingId(skill.id)
    try {
      await actMarket({ action: "unpublish", id: skill.id })
      setDetail((current) => (current?.id === skill.id ? { ...current, published: false } : current))
      toast.success(`已下架${skill.title}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "没有下架成功")
    } finally {
      setPendingId(null)
    }
  }

  async function actMarket(body: Record<string, unknown>) {
    await api("/api/market", { method: "POST", body: JSON.stringify(body) })
    await reload()
  }

  async function removeDownload(skill: SkillRow) {
    if (pendingId) return
    if (!window.confirm(`从技能列表移除「${skill.title}」？市场里的原技能还在。`)) return
    setPendingId(skill.id)
    try {
      await act({ action: "uninstall", id: skill.id })
      toast.success(`已移除${skill.title}`)
      setDetail((current) => (current?.id === skill.id ? null : current))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "没有移除成功")
    } finally {
      setPendingId(null)
    }
  }

  async function deleteSkill(skill: SkillRow) {
    if (pendingId) return
    setPendingId(skill.id)
    setDeleteTarget(skill)
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    try {
      await act({ action: "uninstall", id: deleteTarget.id })
      toast.success(`已删除${deleteTarget.title}`)
      setDetail((current) => (current?.id === deleteTarget.id ? null : current))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败，请稍后再试")
    } finally {
      setDeleteTarget(null)
      setPendingId(null)
    }
  }

  async function toggleSkill(skill: SkillRow, enabled: boolean) {
    try {
      await act({ action: "toggle", id: skill.id, enabled })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败，请稍后再试")
    }
  }

  async function openDetail(id: string) {
    try {
      const data = await api<{ skill: Detail }>(`/api/skills?id=${id}`)
      setDetail(data.skill)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "打不开技能")
    }
  }

  function renderCard(skill: SkillRow) {
    const { main, triggers, examples } = parseDescription(skill.description, skill.id)
    return (
      <article key={skill.id} className="rounded-2xl bg-card p-4 shadow-sm shadow-black/3 transition-shadow hover:shadow-md hover:shadow-black/5">
        <div className="flex items-start justify-between gap-3">
          <button className="min-w-0 text-left" onClick={() => void openDetail(skill.id)}>
            <h2 className="font-medium">{skill.title}</h2>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-zinc-600 dark:text-zinc-400">{main || skill.description}</p>
          </button>
          <div className="flex shrink-0 items-center gap-2">
            {canToggle(skill) ? (
              <Switch
                checked={skill.enabled}
                disabled={pendingId === skill.id}
                title={skill.enabled ? "停用" : "启用"}
                onCheckedChange={(enabled) => void toggleSkill(skill, enabled)}
              />
            ) : null}
            {canPublish(skill, canCreate) && skill.published ? (
              <Tooltip>
                <TooltipTrigger>
                  <Button size="sm" variant="outline" disabled={pendingId === skill.id} onClick={() => void unpublishSkill(skill)}>
                    下架
                  </Button>
                </TooltipTrigger>
                <TooltipContent>暂时从技能市场隐藏，技能仍会保留，之后可以重新发布。</TooltipContent>
              </Tooltip>
            ) : null}
            {canPublish(skill, canCreate) && !skill.published && skill.publishedAt ? (
              <Tooltip>
                <TooltipTrigger>
                  <Button size="sm" variant="outline" disabled={pendingId === skill.id} onClick={() => void publishSkill(skill)}>
                    重新发布
                  </Button>
                </TooltipTrigger>
                <TooltipContent>重新发布到技能市场</TooltipContent>
              </Tooltip>
            ) : null}
            {canPublish(skill, canCreate) && !skill.published && !skill.publishedAt ? (
              <Button size="sm" variant="outline" disabled={pendingId === skill.id} onClick={() => void publishSkill(skill)}>
                发布到市场
              </Button>
            ) : null}
            {canRemoveDownload(skill) ? (
              <Button size="sm" variant="outline" disabled={pendingId === skill.id} onClick={() => void removeDownload(skill)}>
                移除
              </Button>
            ) : null}
            {canDelete(skill, isAdmin) ? (
              <Tooltip>
                <TooltipTrigger>
                  <Button size="sm" variant="outline" disabled={pendingId === skill.id} onClick={() => void deleteSkill(skill)}>
                    {pendingId === skill.id ? "正在删除…" : "删除"}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>永久删除这个技能，删除后无法恢复。</TooltipContent>
              </Tooltip>
            ) : null}
          </div>
        </div>
        {triggers.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {triggers.map((t) => (
              <span key={t} className="inline-block rounded bg-primary/8 px-1.5 py-0.5 text-[11px] font-medium text-primary dark:bg-primary/15">
                {t}
              </span>
            ))}
          </div>
        ) : null}
        {examples.length > 0 ? (
          <div className="mt-2 space-y-0.5">
            {examples.map((ex) => (
              <p key={ex} className="text-[11px] italic text-muted-foreground">"{ex}"</p>
            ))}
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge variant="outline">{sourceLabel(skill)}</Badge>
          {skill.published ? <Badge variant="secondary">已发布到市场</Badge> : null}
          {!skill.published && skill.publishedAt && isCustom(skill) && skill.mine ? <span className="text-[11px] text-amber-600 dark:text-amber-400">已下架</span> : null}
          {!skill.published && !skill.publishedAt && isCustom(skill) && skill.mine ? <span className="text-[11px] text-muted-foreground/60">未发布到市场</span> : null}
          {skill.locked ? <Badge variant="secondary">默认 · 始终启用</Badge> : <span className="text-xs text-zinc-500">{statusLabel(skill)}</span>}
        </div>
      </article>
    )
  }

  const sections: { id: string; title: string; hint: string; skills: SkillRow[] }[] = [
    { id: "mine", title: "我的技能", hint: "自己创建、上传，或从技能市场下载的技能。下载的可停用或移除；自己的可发布到市场。", skills: mineSkills },
    { id: "default", title: "默认技能", hint: "内置默认技能，全员始终启用，仅可查看详情。", skills: defaultSkills },
  ]

  return (
    <TooltipProvider>
    <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">技能</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              让 Campus AI 学会更多校园能力
            </p>
          </div>
          {canCreate ? (
          <div className="flex gap-2">
            <label className="inline-flex">
              <Button variant="outline" nativeButton={false} render={<span />}>
                <Upload />
                上传技能
              </Button>
              <input
                className="hidden"
                type="file"
                accept=".md,text/markdown"
                onChange={async (event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ""
                  if (!file) return
                  const form = new FormData()
                  form.set("file", file)
                  try {
                    await api("/api/skills", { method: "POST", body: form })
                    toast.success("技能已上传并启用")
                    await reload()
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "上传失败")
                  }
                }}
              />
            </label>
            <Button onClick={() => setCreating(true)}>
              <Plus />
              创建技能
            </Button>
          </div>
          ) : null}
        </div>
        <div className="mt-5">
          <Input className="max-w-xs" placeholder="搜索技能" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {loading ? <p className="mt-6 text-sm text-zinc-500">正在加载技能…</p> : null}
        {!loading && installed.length === 0 ? <p className="mt-6 text-sm text-zinc-500">还没有技能。创建一个或上传 .md 文件开始吧。</p> : null}
        {!loading &&
          sections.map((section) =>
            section.skills.length ? (
              <section key={section.id} className="mt-8">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="text-sm font-medium">{section.title}</h2>
                  <p className="text-xs text-zinc-500">{section.hint}</p>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">{section.skills.map(renderCard)}</div>
              </section>
            ) : null,
          )}
        {!loading && needle && !mineSkills.length && !defaultSkills.length ? (
          <p className="mt-6 text-sm text-zinc-500">没有匹配「{query.trim()}」的技能。</p>
        ) : null}
      </div>
      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-2xl">
          {detail ? (
            <>
              <DialogHeader>
                <DialogTitle>{detail.title}</DialogTitle>
                <DialogDescription>{parseDescription(detail.description, detail.id).main || detail.description}</DialogDescription>
              </DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{sourceLabel(detail)}</Badge>
                <Badge variant={detail.locked ? "secondary" : "outline"}>{statusLabel(detail)}</Badge>
              </div>
              {(() => {
                const { triggers, examples } = parseDescription(detail.description, detail.id)
                return (
                  <>
                    {triggers.length > 0 ? (
                      <section>
                        <h3 className="text-xs font-medium text-muted-foreground">可以帮你</h3>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {triggers.map((t) => (
                            <span key={t} className="inline-block rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                              {t}
                            </span>
                          ))}
                        </div>
                      </section>
                    ) : null}
                    {examples.length > 0 ? (
                      <section>
                        <h3 className="text-xs font-medium text-muted-foreground">试试这样问</h3>
                        <div className="mt-1 space-y-0.5">
                          {examples.map((ex) => (
                            <p key={ex} className="text-xs italic text-muted-foreground">"{ex}"</p>
                          ))}
                        </div>
                      </section>
                    ) : null}
                  </>
                )
              })()}
              {detail.references.length ? (
                <section className="space-y-2">
                  <h3 className="text-sm font-medium">参考资料</h3>
                  {detail.references.map((file) => (
                    <details key={file.name} className="rounded-xl border">
                      <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">{file.name}</summary>
                      <div className="border-t px-3 py-2">
                        <MarkdownView text={file.content} />
                      </div>
                    </details>
                  ))}
                </section>
              ) : null}
              <DialogFooter>
                {canPublish(detail, canCreate) && detail.published ? (
                  <Tooltip>
                    <TooltipTrigger>
                      <Button variant="outline" disabled={pendingId === detail.id} onClick={() => void unpublishSkill(detail)}>
                        下架
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>暂时从技能市场隐藏，技能仍会保留，之后可以重新发布。</TooltipContent>
                  </Tooltip>
                ) : null}
                {canPublish(detail, canCreate) && !detail.published && detail.publishedAt ? (
                  <Tooltip>
                    <TooltipTrigger>
                      <Button variant="outline" disabled={pendingId === detail.id} onClick={() => void publishSkill(detail)}>
                        重新发布
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>重新发布到技能市场</TooltipContent>
                  </Tooltip>
                ) : null}
                {canPublish(detail, canCreate) && !detail.published && !detail.publishedAt ? (
                  <Button variant="outline" disabled={pendingId === detail.id} onClick={() => void publishSkill(detail)}>
                    发布到市场
                  </Button>
                ) : null}
                {canRemoveDownload(detail) ? (
                  <Button variant="outline" disabled={pendingId === detail.id} onClick={() => void removeDownload(detail)}>
                    移除
                  </Button>
                ) : null}
                {canDelete(detail, isAdmin) ? (
                  <Tooltip>
                    <TooltipTrigger>
                      <Button variant="outline" disabled={pendingId === detail.id} onClick={() => void deleteSkill(detail)}>
                        {pendingId === detail.id ? "正在删除…" : "删除"}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>永久删除这个技能，删除后无法恢复。</TooltipContent>
                  </Tooltip>
                ) : null}
                <Button
                  disabled={!detail.installed || !detail.enabled}
                  onClick={() => {
                    onRun({ id: detail.id, title: detail.title })
                    setDetail(null)
                  }}
                >
                  运行
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
      <SkillPublishDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={() => void reload()}
      />
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open) { setDeleteTarget(null); setPendingId(null) } }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>删除「{deleteTarget?.title}」？</DialogTitle>
            <DialogDescription>
              删除后，这个技能会从「我的技能」和「技能市场」中永久移除，之后无法恢复。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setDeleteTarget(null); setPendingId(null) }}>取消</Button>
            <Button variant="destructive" disabled={pendingId !== deleteTarget?.id} onClick={() => void confirmDelete()}>删除技能</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </TooltipProvider>
  )
}

