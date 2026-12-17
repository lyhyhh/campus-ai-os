"use client"

import Image from "next/image"
import dynamic from "next/dynamic"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Activity, BookOpen, ClipboardCheck, Dna, Download, Ellipsis, FileText, GraduationCap, HelpCircle, Mail, MessagesSquare, PanelRight, PenLine, Pin, Plus, Send, Settings, Shapes, SlidersHorizontal, SquarePen, Store, ThumbsDown, ThumbsUp, Trash2, TriangleAlert, Users, WandSparkles, Waypoints, X } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Textarea } from "@/components/ui/textarea"
import { api, notifyUnauthorized, routeLabel, setUnauthorizedHandler } from "@/components/workbench/api"
import { applyAppearance } from "@/components/workbench/appearance"
import { CampusCat } from "@/components/workbench/campus-cat"
import { dedupeCitations, readableSourceName } from "@/lib/chat/brief"
import { contentWords } from "@/lib/rag/focus"
import { MarkdownView } from "@/components/workbench/markdown-view"
import type { ChatMessage, Citation, DemoUser, ModelChoice, SkillSummary, Task } from "@/lib/types"

const LibraryView = dynamic(() => import("@/components/workbench/library-view").then((mod) => mod.LibraryView), {
  loading: () => <PanelLoading label="知识库" />,
})
const PortraitView = dynamic(() => import("@/components/workbench/portrait-view").then((mod) => mod.PortraitView), {
  loading: () => <PanelLoading label="画像" />,
})
const SkillsView = dynamic(() => import("@/components/workbench/skills-view").then((mod) => mod.SkillsView), {
  loading: () => <PanelLoading label="技能" />,
})
const MarketView = dynamic(() => import("@/components/workbench/market-view").then((mod) => mod.MarketView), {
  loading: () => <PanelLoading label="技能市场" />,
})
const FederationView = dynamic(() => import("@/components/workbench/federation-view").then((mod) => mod.FederationView), {
  loading: () => <PanelLoading label="联邦检索" />,
})
const ModelView = dynamic(() => import("@/components/workbench/model-view").then((mod) => mod.ModelView), {
  loading: () => <PanelLoading label="模型" />,
})
const SettingsView = dynamic(() => import("@/components/workbench/settings-view").then((mod) => mod.SettingsView), {
  loading: () => <PanelLoading label="设置" />,
})
const MonitorView = dynamic(() => import("@/components/workbench/monitor-view").then((mod) => mod.MonitorView), {
  loading: () => <PanelLoading label="监控台" />,
})
const AccountsView = dynamic(() => import("@/components/workbench/accounts-view").then((mod) => mod.AccountsView), {
  loading: () => <PanelLoading label="账号管理" />,
})
const ReviewView = dynamic(() => import("@/components/workbench/review-view").then((mod) => mod.ReviewView), {
  loading: () => <PanelLoading label="审核评测" />,
})

function PanelLoading({ label }: { label: string }) {
  return <p className="grid flex-1 place-items-center text-sm text-zinc-500">正在加载{label}…</p>
}

function formatTime(iso: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso))
}

type View = "tasks" | "library" | "skills" | "market" | "dna" | "federation" | "models" | "monitor" | "accounts" | "review" | "settings"
type SessionPayload = {
  user: DemoUser & { preferences: DemoUser["preferences"] & { onboarded?: boolean } }
  model: {
    llmConfigured: boolean
    localConfigured: boolean
    embeddingConfigured: boolean
    llmModel: string
    localModel: string
    warning: string
  }
}

const quickEntries = [
  { icon: BookOpen, label: "查课程", emoji: "📚", hint: "你想查询什么课程或课程安排？" },
  { icon: PenLine, label: "写申请", emoji: "📝", hint: "你想申请什么？具体情况告诉我就可以。" },
  { icon: GraduationCap, label: "查考试", emoji: "📅", hint: "你想查询哪场考试？" },
  { icon: FileText, label: "办事务", emoji: "🏫", hint: "告诉我你想办理什么校园事务。" },
  { icon: Mail, label: "写邮件", emoji: "✉️", hint: "告诉我邮件要写给谁，以及想表达什么。" },
  { icon: HelpCircle, label: "问校园", emoji: "💬", hint: "想了解什么校园信息？" },
]

export function Workbench({
  initialSession,
  initialTasks,
  initialSkills,
}: {
  initialSession: SessionPayload
  initialTasks: Task[]
  initialSkills: SkillSummary[]
}) {
  const [view, setView] = useState<View>("tasks")
  const [session, setSession] = useState(initialSession)
  const [tasks, setTasks] = useState(initialTasks)
  const [activeId, setActiveId] = useState<string | null>(initialTasks[0]?.id ?? null)
  const [panel, setPanel] = useState(true)
  const [draft, setDraft] = useState("")
  const [picked, setPicked] = useState<{ id: string; title: string }[]>([])
  const [skills, setSkills] = useState(initialSkills)
  const [sending, setSending] = useState(false)
  const [pending, setPending] = useState<PendingReply | null>(null)
  const [quickEntry, setQuickEntry] = useState<(typeof quickEntries)[number] | null>(null)
  const [makingSkill, setMakingSkill] = useState(false)
  const makingSkillRef = useRef(false)
  const [modelChoice, setModelChoice] = useState<ModelChoice>("auto")
  const [modelMenu, setModelMenu] = useState(false)
  const [feedback, setFeedback] = useState<Record<string, 1 | -1>>({})
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const panelScrollRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  const active = tasks.find((task) => task.id === activeId) ?? null
  const lastAssistant = [...(active?.messages ?? [])].reverse().find((message) => message.role === "assistant")
  const lastUserContent = [...(active?.messages ?? [])].reverse().find((message) => message.role === "user")?.content ?? ""
  const isVisitor = session.user.role === "visitor"
  const panelCitations = pending?.meta?.citations?.length ? pending.meta.citations : lastAssistant?.citations
  const panelKeywords = contentWords(pending?.content ?? lastUserContent)
  const firstCitationId = panelCitations?.[0]?.chunkId ?? null
  const slash = draft.match(/(^|\s)\/([^\s/]*)$/)
  const slashQuery = slash?.[2] ?? ""
  const slashHits = slash
    ? skills.filter((skill) => skill.enabled && `${skill.title}${skill.id}`.toLowerCase().includes(slashQuery.toLowerCase()))
    : []

  async function boot() {
    try {
      const [nextSession, nextTasks, nextSkills] = await Promise.all([
        api<SessionPayload>("/api/session"),
        api<{ tasks: Task[] }>("/api/tasks"),
        api<{ installed: SkillSummary[] }>("/api/skills"),
      ])
      setSession(nextSession)
      setTasks(nextTasks.tasks)
      setSkills(nextSkills.installed)
      setActiveId((current) => current ?? nextTasks.tasks[0]?.id ?? null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "工作台没有载入")
    }
  }

  useEffect(() => {
    setUnauthorizedHandler(() => {
      router.push("/login")
      router.refresh()
    })
  }, [router])

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight })
  }, [activeId, active?.messages.length, sending, pending?.text, pending?.meta])

  useEffect(() => {
    applyAppearance(session.user.preferences)
  }, [session.user.preferences])

  useEffect(() => {
    if (panel) panelScrollRef.current?.scrollTo({ top: 0 })
  }, [panel, firstCitationId])

  async function renameTask(id: string, title: string) {
    setRenamingId(null)
    const trimmed = title.trim()
    const task = tasks.find((item) => item.id === id)
    if (!task || !trimmed || task.title === trimmed) return
    try {
      await api("/api/tasks", { method: "PATCH", body: JSON.stringify({ id, title: trimmed }) })
      await boot()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重命名没有保存")
    }
  }

  async function togglePin(task: Task) {
    try {
      await api("/api/tasks", { method: "PATCH", body: JSON.stringify({ id: task.id, pinned: !task.pinned }) })
      await boot()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "置顶没有保存")
    }
  }

  async function removeTask(task: Task) {
    if (!window.confirm(`删除后不可恢复，确定删除「${task.title}」？`)) return
    try {
      await api("/api/tasks", { method: "DELETE", body: JSON.stringify({ id: task.id }) })
      if (task.id === activeId) setActiveId(null)
      await boot()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败，请稍后再试")
    }
  }

  async function logout() {
    await api("/api/session", { method: "DELETE" })
    router.push("/login")
    router.refresh()
  }

  async function send(text = draft) {
    const content = text.replace(/(^|\s)\/[^\s/]*$/, "$1").trim()
    if (!content || sending) return
    setSending(true)
    setDraft("")
    setPending({ content, meta: null, text: "" })
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, skillIds: picked.map((skill) => skill.id), taskId: activeId, modelChoice }),
      })
      if (response.status === 401) notifyUnauthorized()
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error || "请求没有完成")
      }
      const done = await readChatStream(response.body, {
        onMeta: (meta) => setPending((current) => (current ? { ...current, meta } : current)),
        onDelta: (delta) => setPending((current) => (current ? { ...current, text: current.text + delta } : current)),
      })
      if (done.task) {
        const task = done.task
        setTasks((current) => [task, ...current.filter((item) => item.id !== task.id)])
        setActiveId(task.id)
      }
      setPending(null)
      setPicked([])
      setQuickEntry(null)
      if (done.createdSkill) {
        const nextSkills = await api<{ installed: SkillSummary[] }>("/api/skills")
        setSkills(nextSkills.installed)
        toast.success(`已添加技能「${done.createdSkill.title}」`)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "发送失败，请稍后再试")
      setDraft(content)
      setPending(null)
    } finally {
      setSending(false)
    }
  }

  async function makeSkill() {
    const source =
      draft.trim() ||
      [...(active?.messages ?? [])].reverse().find((message) => message.role === "user")?.content ||
      ""
    if (source.trim().length < 2) {
      toast.error("先在输入框写下这个技能要完成的事。")
      return
    }
    if (makingSkillRef.current) return
    makingSkillRef.current = true
    setMakingSkill(true)
    try {
      const created = await api<{ skill: { id: string; title: string }; already?: boolean }>("/api/skills", {
        method: "POST",
        body: JSON.stringify({ action: "create-from-text", oneLiner: source }),
      })
      const nextSkills = await api<{ installed: SkillSummary[] }>("/api/skills")
      setSkills(nextSkills.installed)
      setDraft("")
      toast.success(created.already ? `技能「${created.skill.title}」已经添加过了` : `已添加技能「${created.skill.title}」，可在技能页或输入 / 调用`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "技能创建失败，请稍后再试")
    } finally {
      makingSkillRef.current = false
      setMakingSkill(false)
    }
  }

  async function dismissOnboarding() {
    try {
      const data = await api<{ user: DemoUser }>("/api/session", {
        method: "PATCH",
        body: JSON.stringify({ onboarded: true }),
      })
      setSession((current) => ({
        ...current,
        user: { ...data.user, preferences: { ...data.user.preferences, onboarded: true } },
      }))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "没有保存成功")
    }
  }

  async function sendFeedback(message: ChatMessage, messageIndex: number, rating: 1 | -1) {
    if (!active) return
    if (feedback[message.id] === rating) return
    try {
      await api("/api/tasks", { method: "POST", body: JSON.stringify({ action: "feedback", taskId: active.id, messageIndex, rating }) })
      setFeedback((current) => ({ ...current, [message.id]: rating }))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "反馈没有保存")
    }
  }

  function downloadMarkdown(task: Task, message: ChatMessage) {
    const safeTitle = task.title.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "回答"
    const date = message.createdAt.slice(0, 10)
    const url = URL.createObjectURL(new Blob([message.content], { type: "text/markdown;charset=utf-8" }))
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `${safeTitle}-${date}.md`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  function tryOnboarding(target: "ask" | "act" | "dna" | "library") {
    if (target === "dna" || target === "library") {
      setView(target)
      return
    }
    if (target === "act") setDraft("/")
    inputRef.current?.focus()
  }

  const cloudLabel = session.model.llmConfigured ? session.model.llmModel : "未配置"
  const localLabel = session.model.localConfigured ? session.model.localModel : "未配置"
  const choiceLabel =
    modelChoice === "cloud" ? `云端 · ${cloudLabel}` : modelChoice === "local" ? `本地 · ${localLabel}` : "自动路由"

  const nav = useMemo(() => {
    const groups: { id: string; label: string; items: { id: View; label: string; icon: typeof SquarePen }[] }[] = [
      {
        id: "work",
        label: "",
        items: [
          { id: "tasks", label: "对话", icon: MessagesSquare },
          { id: "skills", label: "技能", icon: Shapes },
          { id: "market", label: "技能市场", icon: Store },
        ],
      },
      {
        id: "mine",
        label: "",
        items: [
          ...(session.user.role === "visitor" ? [] : [{ id: "dna" as View, label: "学业画像", icon: Dna }]),
          { id: "library" as View, label: "知识库", icon: BookOpen },
        ],
      },
    ]
    if (session.user.role === "admin") {
      groups.push({
        id: "system",
        label: "",
        items: [
          { id: "federation", label: "联邦检索", icon: Waypoints },
          { id: "models", label: "模型", icon: SlidersHorizontal },
          { id: "accounts", label: "账号管理", icon: Users },
          { id: "review", label: "审核评测", icon: ClipboardCheck },
          { id: "monitor", label: "监控台", icon: Activity },
        ],
      })
    }
    return groups
  }, [session.user.role])
  const current = view === "settings" || nav.some((group) => group.items.some((item) => item.id === view)) ? view : "tasks"

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground md:flex-row">
      <nav className="flex shrink-0 items-stretch gap-1 border-b border-border/30 px-2 py-2 md:h-dvh md:w-24 md:flex-col md:gap-0.5 md:border-r md:border-b-0 md:px-1.5 md:py-3">
        <div className="hidden items-center gap-1.5 px-1.5 pb-2 md:flex">
          <Image src="/campus-assistant-icon.png" alt="Campus AI" width={22} height={22} className="rounded" />
          <span className="text-xs font-semibold text-primary">Campus AI</span>
        </div>
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto md:flex-col md:gap-0.5 md:overflow-y-auto">
          {nav.map((group, groupIndex) => (
            <div key={group.id} className="contents md:block">
              {groupIndex > 0 ? <div className="hidden h-px bg-border/40 md:block" /> : null}
              <p className={`hidden px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground/70 md:block ${groupIndex === 0 ? "pt-0.5" : "pt-1.5"}`}>{group.label}</p>
              {group.items.map((item) => {
                const Icon = item.icon
                const selected = current === item.id
                return (
                  <button
                    key={item.id}
                    className={`flex min-w-16 shrink-0 flex-col items-center gap-1 rounded-lg px-1 py-2 text-center text-[10px] leading-tight transition-colors md:h-8 md:min-w-0 md:flex-row md:justify-start md:gap-1.5 md:px-2 md:py-0 md:text-left md:text-xs ${selected ? "bg-primary/10 text-primary font-medium" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
                    onClick={() => setView(item.id)}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        <button
          type="button"
          aria-label="设置，可调整主题和字号"
          className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-left transition-colors md:mt-2 md:w-full md:py-2 ${view === "settings" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
          onClick={() => setView("settings")}
        >
          <Settings className="size-4 shrink-0" />
          <span className="min-w-0">
            <span className="block text-xs font-medium leading-tight">设置</span>
          </span>
        </button>
      </nav>
      {current === "tasks" ? (
        <>
          <aside className="hidden w-56 shrink-0 flex-col bg-background md:flex">
            <div className="flex items-center justify-between px-3 py-3">
              <h2 className="text-xs font-medium text-muted-foreground">对话历史</h2>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="新任务"
                onClick={() => {
                  setActiveId(null)
                  setDraft("")
                  setPicked([])
                  setQuickEntry(null)
                }}
              >
                <Plus />
              </Button>
            </div>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
              {tasks.length === 0 ? <p className="px-2 text-xs leading-5 text-zinc-500">还没有任务。直接在中间写下要处理的校园事务。</p> : null}
              {tasks.map((task) => (
                <div key={task.id} className={`group relative rounded-xl ${task.id === activeId ? "bg-muted" : "hover:bg-muted/50"}`}>
                  {renamingId === task.id ? (
                    <div className="px-3 py-2">
                      <RenameInput initial={task.title} onSubmit={(title) => void renameTask(task.id, title)} onCancel={() => setRenamingId(null)} />
                    </div>
                  ) : (
                    <>
                      <button className="w-full rounded-xl px-3 py-2 pr-8 text-left" onClick={() => setActiveId(task.id)}>
                        <div className="flex items-center gap-1">
                          {task.pinned ? <Pin className="size-3 shrink-0" /> : null}
                          <span className="truncate text-sm">{task.title}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-zinc-500">{formatTime(task.updatedAt)}</p>
                      </button>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          aria-label={`任务「${task.title}」操作`}
                          className="absolute right-1.5 top-1.5 hidden rounded-md p-1 text-zinc-500 hover:bg-zinc-200 group-hover:block data-popup-open:block dark:hover:bg-zinc-700"
                        >
                          <Ellipsis className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setRenamingId(task.id)}>重命名</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => void togglePin(task)}>{task.pinned ? "取消置顶" : "置顶"}</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => void removeTask(task)}>
                            删除
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </>
                  )}
                </div>
              ))}
            </div>
          </aside>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
          <section className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex gap-2 overflow-x-auto border-b border-border/50 bg-card/50 px-3 py-2 md:hidden">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setActiveId(null)
                  setDraft("")
                  setPicked([])
                  setQuickEntry(null)
                }}
              >
                新任务
              </Button>
              {tasks.map((task) => (
                <button
                  key={task.id}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs ${task.id === activeId ? "bg-zinc-950 text-white" : "bg-zinc-100"}`}
                  onClick={() => setActiveId(task.id)}
                >
                  {task.title}
                </button>
              ))}
            </div>
            <header className="flex items-center gap-2 border-b border-border/30 bg-background px-4 py-2">
              <div className="min-w-0 flex-1 text-center">
                {active ? (
                  renamingId === active.id ? (
                    <RenameInput className="mx-auto max-w-md text-center" initial={active.title} onSubmit={(title) => void renameTask(active.id, title)} onCancel={() => setRenamingId(null)} />
                  ) : (
                    <button
                      type="button"
                      title="双击重命名"
                      className="max-w-full truncate rounded-lg px-2 py-1 text-sm font-medium hover:bg-muted"
                      onDoubleClick={() => setRenamingId(active.id)}
                    >
                      {active.title}
                    </button>
                  )
                ) : (
                  <span className="text-sm font-medium">校园智能助手</span>
                )}
              </div>
              <Badge variant="outline" className="shrink-0">{session.model.localConfigured ? "校园本地模型已预留" : session.model.llmConfigured ? "云端 API" : "未配置模型"}</Badge>
              <div className="flex shrink-0 items-center gap-1">
                {active ? (
                  <>
                    <Button size="icon-sm" variant="ghost" aria-label={active.pinned ? "取消置顶" : "置顶"} onClick={() => void togglePin(active)}>
                      <Pin />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label="删除任务" onClick={() => void removeTask(active)}>
                      <Trash2 />
                    </Button>
                  </>
                ) : null}
                <Button size="icon-sm" variant="ghost" aria-label="依据" onClick={() => setPanel((value) => !value)}>
                  <PanelRight />
                </Button>
              </div>
            </header>
            <div ref={threadRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
              <div className="mx-auto flex max-w-3xl flex-col gap-4">
                {!active?.messages.length && !pending ? (
                  <div className="flex flex-col items-center justify-center pt-16">
                    <CampusCat size={48} className="mb-3 opacity-80" variant="glasses" />
                    <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                      {session.user.name ? `${session.user.name}，你好 👋` : "你好 👋"}
                    </h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {session.user.role === "student"
                        ? "今天有什么校园问题想让我帮你解决？"
                        : "有什么我可以帮你的？"}
                    </p>
                    <div className="mt-8 flex flex-col items-center gap-3">
                      <p className="text-xs text-muted-foreground/60">💡 你可以直接问我</p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {quickEntries.map((entry) => (
                          <button
                            key={entry.label}
                            className="rounded-full border border-border/50 bg-background/80 px-3.5 py-1.5 text-sm text-muted-foreground/80 transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
                            onClick={() => {
                              setQuickEntry(entry)
                              inputRef.current?.focus()
                            }}
                          >
                            {entry.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}
                {session.user.preferences.onboarded !== true && !active?.messages.length && !pending ? (
                  <OnboardingCard onTry={tryOnboarding} onDismiss={() => void dismissOnboarding()} />
                ) : null}
                {active?.messages.map((message, messageIndex) => {
                  const basis = basisOf(message)
                  return (
                  <article key={message.id} className={message.role === "user" ? "ml-auto max-w-[80%] rounded-2xl bg-primary/10 px-4 py-3 text-sm text-foreground" : "max-w-full rounded-2xl bg-card px-5 py-4 shadow-sm shadow-black/3"}>
                    {message.role === "user" ? <p className="whitespace-pre-wrap text-sm leading-6">{message.content}</p> : <CollapsibleAnswer text={message.content} />}
                    {message.role === "assistant" ? (
                      <div className="mt-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {basis === "knowledge" ? <Badge variant="secondary" className="text-[11px]">参考校规</Badge> : null}
                          {basis === "general" ? (
                            <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200 text-[11px]">
                              <TriangleAlert className="size-3" />
                              通用建议 · 非校方规定
                            </Badge>
                          ) : null}
                          <span className="ml-auto inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="回答有用"
                              title="有用"
                              aria-pressed={feedback[message.id] === 1}
                              className={`inline-flex items-center rounded-full border p-1 ${feedback[message.id] === 1 ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900" : "border-zinc-200 text-zinc-500 hover:bg-muted dark:border-zinc-700"}`}
                              onClick={() => void sendFeedback(message, messageIndex, 1)}
                            >
                              <ThumbsUp className="size-3" />
                            </button>
                            <button
                              type="button"
                              aria-label="回答没用"
                              title="没用"
                              aria-pressed={feedback[message.id] === -1}
                              className={`inline-flex items-center rounded-full border p-1 ${feedback[message.id] === -1 ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900" : "border-zinc-200 text-zinc-500 hover:bg-muted dark:border-zinc-700"}`}
                              onClick={() => void sendFeedback(message, messageIndex, -1)}
                            >
                              <ThumbsDown className="size-3" />
                            </button>
                            {basis === "knowledge" || basis === "general" ? (
                              <button
                                type="button"
                                aria-label="下载 Markdown"
                                title="下载 Markdown"
                                className="inline-flex items-center rounded-full border border-zinc-200 p-1 text-zinc-500 hover:bg-muted dark:border-zinc-700"
                                onClick={() => {
                                  if (active) downloadMarkdown(active, message)
                                }}
                              >
                                <Download className="size-3" />
                              </button>
                            ) : null}
                          </span>
                        </div>
                        <ProcessChips meta={metaOf(message)} />
                        {message.citations?.length ? <p className="text-xs leading-5 text-zinc-500">参考：{sourceNames(dedupeCitations(message.citations))}</p> : null}
                      </div>
                    ) : null}
                  </article>
                  )
                })}
                {pending ? (
                  <>
                    <article className="ml-auto max-w-[80%] rounded-2xl bg-primary/10 px-4 py-3 text-sm text-foreground">
                      <p className="whitespace-pre-wrap text-sm leading-6">{pending.content}</p>
                    </article>
                    {pending.meta ? (
                      <article className="max-w-full rounded-2xl bg-card px-5 py-4 shadow-sm shadow-black/3">
                        <AgentStatusSteps pending={pending} />
                        {pending.text ? (
                          <div className="mt-3 border-t pt-3">
                            <MarkdownView text={pending.text} />
                          </div>
                        ) : null}
                        {pending.meta.basis === "knowledge" || pending.meta.basis === "general" || pending.meta.citations?.length ? (
                          <div className="mt-3 space-y-1.5 border-t pt-2">
                            <div className="flex flex-wrap gap-1.5">
                              {pending.meta.basis === "knowledge" ? <Badge variant="secondary">参考校规</Badge> : null}
                              {pending.meta.basis === "general" ? (
                                <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
                                  <TriangleAlert />
                                  通用建议 · 非校方规定
                                </Badge>
                              ) : null}
                            </div>
                            {pending.meta.citations?.length ? (
                              <p className="text-xs leading-5 text-zinc-500">参考：{sourceNames(dedupeCitations(pending.meta.citations))}</p>
                            ) : null}
                          </div>
                        ) : null}
                      </article>
                    ) : (
                      <article className="max-w-full rounded-2xl bg-card px-5 py-4 shadow-sm shadow-black/3">
                        <AgentStatusSteps pending={pending} />
                      </article>
                    )}
                  </>
                ) : null}
              </div>
            </div>
            <div className="border-t border-border/30 bg-background px-4 py-4">
              <div className="mx-auto max-w-3xl rounded-2xl border border-border/60 bg-card p-2.5 shadow-sm shadow-black/5 transition-all duration-300 hover:border-primary/40 focus-within:animate-[input-glow_4s_ease-in-out_infinite]">
                {picked.length || quickEntry ? (
                  <div className="flex flex-wrap gap-1 px-2 pt-1">
                    {quickEntry ? (
                      <button
                        className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
                        onClick={() => setQuickEntry(null)}
                      >
                        {quickEntry.emoji} {quickEntry.label}
                        <span className="ml-0.5 text-primary/60">×</span>
                      </button>
                    ) : null}
                    {picked.map((skill) => (
                      <button key={skill.id} className="rounded-full bg-zinc-100 px-2 py-1 text-xs" onClick={() => setPicked(picked.filter((item) => item.id !== skill.id))}>
                        /{skill.title} ×
                      </button>
                    ))}
                  </div>
                ) : null}
                {slashHits.length ? (
                  <div className="mb-1 max-h-40 overflow-y-auto rounded-xl border">
                    {slashHits.map((skill) => (
                      <button
                        key={skill.id}
                        className="block w-full px-3 py-2 text-left text-sm hover:bg-zinc-50"
                        onClick={() => {
                          setPicked((current) => (current.some((item) => item.id === skill.id) ? current : [...current, skill]))
                          setDraft(draft.replace(/(^|\s)\/[^\s/]*$/, "$1").trim())
                        }}
                      >
                        {skill.title}
                        <span className="ml-2 text-xs text-zinc-500">{skill.description.slice(0, 36)}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                <Textarea
                  ref={inputRef}
                  value={draft}
                  placeholder={quickEntry ? quickEntry.hint : "今天有什么我可以帮你的？"}
                  className="min-h-12 border-0 shadow-none focus-visible:ring-0"
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault()
                      void send()
                    }
                  }}
                />
                <div className="flex items-center gap-2 px-1 pb-1">
                  <div className="relative">
                    <button
                      type="button"
                      aria-label="调用模型"
                      aria-expanded={modelMenu}
                      className="max-w-52 truncate rounded-full border px-3 py-1 text-xs"
                      onClick={() => setModelMenu((open) => !open)}
                    >
                      {choiceLabel}
                    </button>
                    {modelMenu ? (
                      <div className="absolute bottom-9 left-0 z-20 w-64 rounded-xl border bg-popover p-1 text-popover-foreground shadow-md">
                        {(
                          [
                            ["auto", "自动路由", "敏感内容留在校园，通用问题走云端"],
                            ["cloud", `云端 · ${cloudLabel}`, "这次优先调用云端模型"],
                            ["local", `校园本地 · ${localLabel}`, "这次只调用校园本地模型"],
                          ] as const
                        ).map(([id, label, hint]) => (
                          <button
                            key={id}
                            type="button"
                            className={`block w-full rounded-lg px-3 py-2 text-left ${modelChoice === id ? "bg-muted" : "hover:bg-muted"}`}
                            onClick={() => {
                              setModelChoice(id)
                              setModelMenu(false)
                            }}
                          >
                            <span className="block text-sm">{label}</span>
                            <span className="block text-xs text-muted-foreground">{hint}</span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  {isVisitor ? null : (
                    <button
                      type="button"
                      className="rounded-full border px-3 py-1 text-xs disabled:opacity-50"
                      disabled={makingSkill}
                      onClick={() => void makeSkill()}
                    >
                      {makingSkill ? "正在写入…" : "做成技能"}
                    </button>
                  )}
                  <Button className="ml-auto" size="icon" aria-label="发送" disabled={sending || !draft.trim()} onClick={() => void send()}>
                    <Send />
                  </Button>
                </div>
              </div>
            </div>
          </section>
          {panel ? (
            <aside className="flex max-h-80 w-full shrink-0 flex-col overflow-hidden border-t border-border/30 bg-background lg:max-h-none lg:w-64 lg:border-t-0 lg:border-l lg:border-border/20">
              <div className="px-3 py-2.5 text-[11px] font-medium text-muted-foreground/70">参考资料</div>
              <div ref={panelScrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {panelCitations?.length ? (
                  <>
                    {dedupeCitations(panelCitations.filter(isWebCitation)).map((citation) => (
                      <WebSourceCard key={citation.chunkId} citation={citation} keywords={panelKeywords} />
                    ))}
                    {groupCitations(dedupeCitations(panelCitations.filter((citation) => !isWebCitation(citation)))).map((group) => (
                      <SourceGroup key={group.fileName} fileName={group.fileName} items={group.items} keywords={panelKeywords} />
                    ))}
                  </>
                ) : (
                  <p className="text-xs leading-5 text-zinc-500">提问后，参考资料会显示在这里。</p>
                )}
                {visibleArtifacts(lastAssistant).length ? (
                  <section className="space-y-2 border-t pt-3">
                    <h3 className="text-xs text-zinc-500">办理结果</h3>
                    {visibleArtifacts(lastAssistant).map((artifact) => (
                      <div key={artifact.title} className="max-h-48 overflow-y-auto rounded-xl border p-2">
                        <p className="text-sm font-medium">{artifact.title}</p>
                        <div className="mt-1">
                          <MarkdownView text={artifact.markdown} />
                        </div>
                      </div>
                    ))}
                  </section>
                ) : null}
              </div>
            </aside>
          ) : null}
          </div>
        </>
      ) : null}
      {current === "library" ? <LibraryView user={session.user} canManage={session.user.role === "admin"} /> : null}
      {current === "skills" ? (
        <SkillsView
          isAdmin={session.user.role === "admin"}
          canCreate={!isVisitor}
          onRun={(skill) => {
            setPicked((current) => (current.some((item) => item.id === skill.id) ? current : [...current, skill]))
            setView("tasks")
          }}
        />
      ) : null}
      {current === "market" ? (
        <MarketView
          canShare={!isVisitor}
          isAdmin={session.user.role === "admin"}
          onOpenSkills={() => setView("skills")}
          onChanged={() => {
            void api<{ installed: SkillSummary[] }>("/api/skills")
              .then((nextSkills) => setSkills(nextSkills.installed))
              .catch(() => undefined)
          }}
        />
      ) : null}
      {current === "dna" ? <PortraitView user={session.user} /> : null}
      {current === "federation" ? <FederationView isAdmin={session.user.role === "admin"} /> : null}
      {current === "models" ? <ModelView canManage={session.user.role === "admin"} onSaved={() => void boot()} /> : null}
      {current === "accounts" && session.user.role === "admin" ? <AccountsView /> : null}
      {current === "review" && session.user.role === "admin" ? <ReviewView canEval={session.user.role === "admin"} /> : null}
      {current === "monitor" && session.user.role === "admin" ? <MonitorView /> : null}
      {current === "settings" ? (
        <SettingsView user={session.user} onUser={(user) => setSession((current) => ({ ...current, user }))} onLogout={() => void logout()} />
      ) : null}
    </div>
  )
}

function basisOf(message: ChatMessage): "knowledge" | "general" | undefined {
  return (message as ChatMessage & { basis?: "knowledge" | "general" }).basis
}

type ProcessMeta = {
  skills: { id: string; title: string }[]
  retrieval: { hits: number; files: string[] }
  route: string
  durationMs: number
  searched?: boolean
}

function metaOf(message: ChatMessage): ProcessMeta | undefined {
  return (message as ChatMessage & { meta?: ProcessMeta }).meta
}

type ChatStreamMeta = {
  basis?: "knowledge" | "general"
  citations?: Citation[]
  meta?: ProcessMeta | null
  taskId?: string | null
}

type PendingReply = {
  content: string
  meta: ChatStreamMeta | null
  text: string
}

type ChatStreamDone = {
  message: ChatMessage
  task: Task | null
  createdSkill?: { id: string; title: string } | null
}

type ChatFrame =
  | ({ type: "meta" } & ChatStreamMeta)
  | { type: "delta"; text: string }
  | ({ type: "done" } & ChatStreamDone)
  | { type: "error"; error: string }

async function readChatStream(
  body: ReadableStream<Uint8Array>,
  handlers: { onMeta: (meta: ChatStreamMeta) => void; onDelta: (text: string) => void },
): Promise<ChatStreamDone> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let done: ChatStreamDone | null = null
  for (;;) {
    const { done: finished, value } = await reader.read()
    if (finished) break
    buffer += decoder.decode(value, { stream: true })
    let newline = buffer.indexOf("\n")
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      newline = buffer.indexOf("\n")
      if (!line.startsWith("data:")) continue
      const frame = JSON.parse(line.slice(5).trim()) as ChatFrame
      if (frame.type === "meta") {
        handlers.onMeta({ basis: frame.basis, citations: frame.citations, meta: frame.meta, taskId: frame.taskId })
      } else if (frame.type === "delta") {
        handlers.onDelta(frame.text)
      } else if (frame.type === "done") {
        done = frame
      } else if (frame.type === "error") {
        throw new Error(frame.error || "回答生成失败，请稍后重试。")
      }
    }
  }
  if (!done) throw new Error("连接中断，回答没有传完，请重试。")
  return done
}

type WebCitation = Citation & { source: "web"; url: string }

function isWebCitation(citation: Citation): citation is WebCitation {
  const extra = citation as Citation & { source?: unknown; url?: unknown }
  return extra.source === "web" && typeof extra.url === "string"
}

const chipClass = "inline-flex items-center gap-1 rounded-full bg-muted/60 px-2 py-0.5 text-[11px] leading-4 text-muted-foreground/80"

function AgentStatusSteps({ pending }: { pending: PendingReply }) {
  const meta = pending.meta?.meta
  const skills = meta?.skills ?? []
  const hits = meta?.retrieval?.hits ?? 0
  const searched = meta?.searched
  const hasText = pending.text.length > 0
  const steps: { icon: string; label: string; active?: boolean }[] = []

  if (!pending.meta) {
    steps.push({ icon: "🔍", label: "正在理解你的问题…", active: true })
  } else {
    steps.push({ icon: "✓", label: "已理解问题" })
    if (skills.length > 0) {
      steps.push({ icon: "✓", label: `已匹配技能「${skills[0].title}」` })
    }
    if (hits > 0) {
      steps.push({ icon: "✓", label: `已查阅 ${hits} 份校园资料` })
    }
    if (searched) {
      steps.push({ icon: "✓", label: "已联网搜索" })
    }
    if (!hasText) {
      steps.push({ icon: "●", label: "正在整理答案…", active: true })
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <CampusCat size={20} />
        <span className="font-medium">Campus AI 正在帮你处理</span>
      </div>
      <div className="ml-7 flex flex-col gap-1">
        {steps.map((step, i) => (
          <div key={i} className="flex items-center gap-1.5 text-xs">
            <span className={step.active ? "text-primary font-bold" : step.icon === "✓" ? "text-emerald-500" : "text-muted-foreground/50"}>{step.icon}</span>
            <span className={step.active ? "text-foreground" : "text-muted-foreground"}>{step.label}</span>
            {step.active ? (
              <span className="ml-0.5 inline-block size-1.5 animate-pulse rounded-full bg-primary" />
            ) : null}
          </div>
        ))}
        {hasText ? (
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-primary font-bold">●</span>
            <span className="text-foreground">正在输出答案…</span>
            <span className="ml-0.5 inline-block size-1.5 animate-pulse rounded-full bg-primary" />
          </div>
        ) : null}
      </div>
    </div>
  )
}

function ProcessChips({ meta }: { meta?: ProcessMeta }) {
  if (!meta) return null
  const skills = meta.skills ?? []
  const retrieval = meta.retrieval ?? { hits: 0, files: [] }
  if (!skills.length && retrieval.hits <= 0 && !meta.searched) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {skills.map((skill) => (
        <span key={skill.id} className={chipClass}>
          🧩 技能：{skill.title}
        </span>
      ))}
      {retrieval.hits > 0 ? (
        <span className={chipClass} title={retrieval.files.length ? retrieval.files.join("\n") : undefined}>
          📚 检索到 {retrieval.hits} 份资料
        </span>
      ) : null}
      {meta.searched ? <span className={chipClass}>🌐 已联网搜索</span> : null}
      {skills.length > 0 || retrieval.hits > 0 || meta.searched ? (
        <span className={chipClass}>✓ 已完成</span>
      ) : null}
    </div>
  )
}

function WebSourceCard({ citation, keywords }: { citation: WebCitation; keywords: string[] }) {
  const href = /^https?:\/\//i.test(citation.url) ? citation.url : null
  const summary = citation.quote || citation.excerpt
  return (
    <article className="rounded-xl bg-card px-3 py-2 shadow-sm shadow-black/3">
      <div className="flex items-center gap-2">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="min-w-0 truncate text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
            {readableSourceName(citation.fileName)}
          </a>
        ) : (
          <p className="min-w-0 truncate text-xs font-medium text-zinc-700 dark:text-zinc-300">{readableSourceName(citation.fileName)}</p>
        )}
        <Badge variant="outline" className="shrink-0">
          网络资料
        </Badge>
      </div>
      {summary ? <p className="mt-1 line-clamp-3 text-xs leading-5 text-zinc-600 dark:text-zinc-400">{highlightKeywords(summary, keywords)}</p> : null}
      {citation.locator ? <p className="mt-1 text-[11px] text-zinc-500">{citation.locator}</p> : null}
    </article>
  )
}

const onboardingSteps = [
  {
    id: "ask" as const,
    icon: MessagesSquare,
    title: "问问题",
    detail: "直接输入校规或办事问题，AI 会帮你查找依据。",
  },
  {
    id: "act" as const,
    icon: WandSparkles,
    title: "用技能",
    detail: "输入 / 调用技能，让 Campus AI 帮你完成具体任务。",
  },
  {
    id: "dna" as const,
    icon: Dna,
    title: "学业画像",
    detail: "填写课程和出勤，生成你的学业图谱。",
  },
  {
    id: "library" as const,
    icon: BookOpen,
    title: "知识库",
    detail: "导入个人资料，只有本人可见。",
  },
]

function OnboardingCard({ onTry, onDismiss }: { onTry: (target: "ask" | "act" | "dna" | "library") => void; onDismiss: () => void }) {
  return (
    <section className="rounded-2xl bg-card p-5 shadow-sm shadow-black/3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium">四步上手 Campus AI</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">第一次来？按这四步把它用起来。</p>
        </div>
        <button
          type="button"
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          onClick={onDismiss}
        >
          <X className="size-3" />
          知道了，不再显示
        </button>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {onboardingSteps.map((step, index) => (
          <div key={step.id} className="rounded-xl bg-muted/50 p-3">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <step.icon className="size-4 shrink-0 text-primary" />
              {index + 1}. {step.title}
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{step.detail}</p>
            <button type="button" className="mt-2 rounded-full bg-card px-2.5 py-1 text-xs shadow-sm shadow-black/3 hover:shadow-md hover:shadow-black/5 transition-shadow" onClick={() => onTry(step.id)}>
              去试试
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}

function sourceNames(citations: Citation[]) {
  return [...new Set(citations.map((citation) => readableSourceName(citation.fileName)))].join("、")
}

function groupCitations(citations: Citation[]) {
  const groups: { fileName: string; items: Citation[] }[] = []
  for (const citation of citations) {
    const found = groups.find((group) => group.fileName === citation.fileName)
    if (found) found.items.push(citation)
    else groups.push({ fileName: citation.fileName, items: [citation] })
  }
  return groups
}

function visibleArtifacts(message?: ChatMessage | null) {
  return (message?.artifacts ?? []).filter((artifact) => artifact.kind !== "note")
}

function SourceGroup({ fileName, items, keywords }: { fileName: string; items: Citation[]; keywords: string[] }) {
  return (
    <article className="rounded-xl bg-muted/50 px-3 py-2">
      <p className="text-xs font-medium leading-5 text-zinc-700">
        {readableSourceName(fileName)}
        {items.some((item) => item.redacted) ? " · 已脱敏" : ""}
      </p>
      <div className="mt-2 space-y-3">
        {items.map((citation) => (
          <SourceExcerpt key={citation.chunkId} citation={citation} keywords={keywords} />
        ))}
      </div>
    </article>
  )
}

function SourceExcerpt({ citation, keywords }: { citation: Citation; keywords: string[] }) {
  const [open, setOpen] = useState(false)
  const body = citation.quote || citation.excerpt
  return (
    <div>
      <p className="text-[11px] text-zinc-500">{citation.locator}</p>
      <div className={`mt-1 text-xs leading-5 text-zinc-600 dark:text-zinc-400 ${open ? "" : "max-h-36 overflow-hidden"}`}>
        {renderExcerpt(body, keywords)}
      </div>
      {body.length > 180 ? (
        <button type="button" className="mt-1 text-xs text-zinc-500 underline" onClick={() => setOpen((value) => !value)}>
          {open ? "收起" : "展开原文"}
        </button>
      ) : null}
    </div>
  )
}

function renderExcerpt(text: string, keywords: string[]): ReactNode {
  return text.split("\n").map((raw, index) => {
    const heading = raw.match(/^(#{1,6})\s+(.*)$/)
    const quote = raw.match(/^>\s?(.*)$/)
    const content = heading?.[2] ?? quote?.[1] ?? raw
    const parts = renderInlineMarks(content, keywords)
    if (heading) {
      const level = heading[1].length
      return (
        <p key={index} className={`mt-1.5 font-semibold text-zinc-800 dark:text-zinc-200 ${level <= 2 ? "text-sm" : ""}`}>
          {parts}
        </p>
      )
    }
    if (quote) {
      return (
        <p key={index} className="border-l-2 border-zinc-300 pl-2 text-zinc-500 dark:border-zinc-600 dark:text-zinc-400">
          {parts}
        </p>
      )
    }
    if (!content.trim()) return <p key={index} className="h-2" />
    return <p key={index}>{parts}</p>
  })
}

function renderInlineMarks(text: string, keywords: string[]): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/).map((segment, index) => {
    const bold = segment.match(/^\*\*([^*]+)\*\*$/)
    if (bold) return <strong key={index}>{highlightKeywords(bold[1], keywords)}</strong>
    return <span key={index}>{highlightKeywords(segment, keywords)}</span>
  })
}

function highlightKeywords(text: string, keywords: string[]): ReactNode {
  const needles = [...new Set(keywords.map((word) => word.trim()).filter((word) => word.length >= 2))].sort((a, b) => b.length - a.length)
  if (!text || needles.length === 0) return text
  const nodes: ReactNode[] = []
  let rest = text
  while (rest.length > 0) {
    let hitIndex = -1
    let hitLength = 0
    for (const word of needles) {
      const index = rest.toLowerCase().indexOf(word.toLowerCase())
      if (index >= 0 && (hitIndex < 0 || index < hitIndex || (index === hitIndex && word.length > hitLength))) {
        hitIndex = index
        hitLength = word.length
      }
    }
    if (hitIndex < 0) {
      nodes.push(rest)
      break
    }
    if (hitIndex > 0) nodes.push(rest.slice(0, hitIndex))
    nodes.push(
      <mark key={nodes.length} className="rounded-sm bg-amber-200/80 px-0.5 dark:bg-amber-500/40">
        {rest.slice(hitIndex, hitIndex + hitLength)}
      </mark>,
    )
    rest = rest.slice(hitIndex + hitLength)
  }
  return nodes
}

function CollapsibleAnswer({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const collapsible = text.length > 600 || text.split("\n").length > 8
  if (!collapsible) return <MarkdownView text={text} />
  return (
    <div>
      <div className="relative">
        <div className={open ? "" : "max-h-48 overflow-hidden"}>
          <MarkdownView text={text} />
        </div>
        {open ? null : <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-white to-transparent" />}
      </div>
      <button type="button" className="mt-1 text-xs text-zinc-500 underline" onClick={() => setOpen((value) => !value)}>
        {open ? "收起" : "展开全文"}
      </button>
    </div>
  )
}

function RenameInput({ initial, className, onSubmit, onCancel }: { initial: string; className?: string; onSubmit: (title: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial)
  return (
    <input
      autoFocus
      value={value}
      aria-label="任务名称"
      className={`h-8 w-full min-w-0 rounded-lg border border-input bg-white px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 ${className ?? ""}`}
      onChange={(event) => setValue(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === "Enter") {
          event.preventDefault()
          onSubmit(value)
        }
        if (event.key === "Escape") onCancel()
      }}
      onBlur={onCancel}
    />
  )
}
