"use client"

import { useEffect, useState } from "react"
import { Plus, Upload } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { SkillPublishDialog } from "@/components/workbench/skill-publish-dialog"
import { api } from "@/components/workbench/api"
import { MarkdownView } from "@/components/workbench/markdown-view"
import type { SkillSummary } from "@/lib/types"

type MarketSkill = SkillSummary & { authorName?: string; publishedAt?: string }
type Detail = MarketSkill & { body: string; references: { name: string; content: string }[] }

function formatTime(iso?: string) {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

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

export function MarketView({
  canShare,
  isAdmin,
  onOpenSkills,
  onChanged,
}: {
  canShare: boolean
  isAdmin: boolean
  onOpenSkills: () => void
  onChanged: () => void
}) {
  const [shared, setShared] = useState<MarketSkill[]>([])
  const [official, setOfficial] = useState<MarketSkill[]>([])
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [publishing, setPublishing] = useState(false)

  async function reload() {
    const data = await api<{ shared: MarketSkill[]; official: MarketSkill[] }>("/api/market")
    setShared(data.shared)
    setOfficial(data.official)
  }

  useEffect(() => {
    let cancelled = false
    api<{ shared: MarketSkill[]; official: MarketSkill[] }>("/api/market")
      .then((data) => {
        if (cancelled) return
        setShared(data.shared)
        setOfficial(data.official)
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
  const matches = (skill: MarketSkill) => !needle || `${skill.title}\n${skill.description}\n${skill.authorName ?? ""}`.toLowerCase().includes(needle)
  const sharedVisible = shared.filter(matches)
  const officialVisible = official.filter(matches)

  async function download(skill: MarketSkill) {
    if (pendingId || !canShare) return
    setPendingId(skill.id)
    try {
      await api("/api/market", { method: "POST", body: JSON.stringify({ action: "download", id: skill.id }) })
      await reload()
      onChanged()
      toast.success(`已把${skill.title}下载到我的技能`)
      setDetail((current) => (current?.id === skill.id ? { ...current, installed: true, enabled: true } : current))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "下载失败，请稍后再试")
    } finally {
      setPendingId(null)
    }
  }

  async function unpublish(skill: MarketSkill) {
    if (pendingId) return
    setPendingId(skill.id)
    try {
      await api("/api/market", { method: "POST", body: JSON.stringify({ action: "unpublish", id: skill.id }) })
      await reload()
      toast.success(`已下架${skill.title}，可前往「我的技能」重新发布`)
      setDetail((current) => (current?.id === skill.id ? null : current))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败，请稍后再试")
    } finally {
      setPendingId(null)
    }
  }

  async function openDetail(id: string) {
    try {
      const data = await api<{ skill: Detail }>(`/api/market?id=${encodeURIComponent(id)}`)
      setDetail(data.skill)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "无法加载技能详情")
    }
  }

  function renderCard(skill: MarketSkill, kind: "shared" | "official") {
    const { main, triggers, examples } = parseDescription(skill.description, skill.id)
    return (
      <article key={skill.id} className="rounded-2xl bg-card p-4 shadow-sm shadow-black/3 transition-shadow hover:shadow-md hover:shadow-black/5">
        <div className="flex items-start justify-between gap-3">
          <button className="min-w-0 text-left" onClick={() => void openDetail(skill.id)}>
            <h2 className="font-medium">{skill.title}</h2>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-zinc-600 dark:text-zinc-400">{main || skill.description}</p>
          </button>
          <div className="flex shrink-0 flex-col items-end gap-2">
            {skill.mine ? (
              <Button size="sm" variant="outline" disabled={pendingId === skill.id} onClick={() => void unpublish(skill)}>
                下架
              </Button>
            ) : skill.installed ? (
              <Button size="sm" variant="outline" onClick={onOpenSkills}>
                已在我的技能
              </Button>
            ) : (
              <Button size="sm" title={canShare ? "下载到我的技能" : "访客只能浏览"} disabled={!canShare || pendingId === skill.id} onClick={() => void download(skill)}>
                {pendingId === skill.id ? "正在下载…" : "下载到我的技能"}
              </Button>
            )}
            {!skill.mine && isAdmin && kind === "shared" ? (
              <Button size="sm" variant="outline" disabled={pendingId === skill.id} onClick={() => void unpublish(skill)}>
                下架
              </Button>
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
          <Badge variant="outline">{skill.authorName || (kind === "official" ? "官方" : "用户")}</Badge>
          {skill.publishedAt ? <span className="text-xs text-zinc-500">{formatTime(skill.publishedAt)}</span> : null}
        </div>
      </article>
    )
  }

  const sections = [
    { id: "shared", title: "大家共享的", hint: "其他用户发布的技能。下载到我的技能之后，才会在对话里用 / 调用。", skills: sharedVisible, kind: "shared" as const },
    { id: "official", title: "官方", hint: "可选的内置技能，下载后只对你自己生效。", skills: officialVisible, kind: "official" as const },
  ]

  return (
    <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">技能市场</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              发现更多校园 AI 能力
            </p>
          </div>
          {canShare ? (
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
                      const result = await api<{ skill: { id: string; title: string } }>("/api/skills", { method: "POST", body: form })
                      await api("/api/market", { method: "POST", body: JSON.stringify({ action: "publish", id: result.skill.id }) })
                      toast.success(`已上传并发布「${result.skill.title}」到技能市场`)
                      await reload()
                      onChanged()
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "上传失败")
                    }
                  }}
                />
              </label>
              <Button onClick={() => setPublishing(true)}>
                <Plus className="size-4" />
                创建技能
              </Button>
            </div>
          ) : null}
        </div>
        <div className="mt-5">
          <Input className="max-w-xs" placeholder="搜索技能" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {loading ? <p className="mt-6 text-sm text-zinc-500">正在加载技能市场…</p> : null}
        {!loading && !shared.length ? <p className="mt-6 text-sm text-zinc-500">还没有人发布技能。成为第一个分享者？</p> : null}
        {!loading &&
          sections.map((section) =>
            section.skills.length ? (
              <section key={section.id} className="mt-8">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="text-sm font-medium">{section.title}</h2>
                  <p className="text-xs text-zinc-500">{section.hint}</p>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">{section.skills.map((skill) => renderCard(skill, section.kind))}</div>
              </section>
            ) : null,
          )}
        {!loading && needle && !sharedVisible.length && !officialVisible.length ? (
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
                <Badge variant="outline">{detail.authorName || "用户"}</Badge>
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
                {detail.mine || (isAdmin && detail.source !== "builtin") ? (
                  <Button variant="outline" disabled={pendingId === detail.id} onClick={() => void unpublish(detail)}>
                    下架
                  </Button>
                ) : null}
                {!detail.mine && detail.installed ? (
                  <Button variant="outline" onClick={onOpenSkills}>
                    已在我的技能
                  </Button>
                ) : null}
                {!detail.mine && !detail.installed ? (
                  <Button disabled={!canShare || pendingId === detail.id} onClick={() => void download(detail)}>
                    {pendingId === detail.id ? "正在下载…" : "下载到我的技能"}
                  </Button>
                ) : null}
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
      <SkillPublishDialog
        open={publishing}
        onOpenChange={setPublishing}
        onCreated={() => { void reload(); onChanged() }}
        autoPublish={true}
      />
    </div>
  )
}
