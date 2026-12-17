"use client"

import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/components/workbench/api"
import type { AuditEntry, Role } from "@/lib/types"

type Snapshot = {
  generatedAt: string
  health: {
    cloud: { configured: boolean; model: string }
    local: { configured: boolean; model: string }
    embedding: { configured: boolean }
    warning: string
  }
  accounts: { total: number; byRole: Record<Role, number> }
  federation: { nodeName: string; peerCount: number; enabledPeers: number; ready: boolean }
  library: { documents: number }
  skills: { installed: number; enabled: number }
  tasks: { total: number }
  audit: { total: number; allow: number; deny: number; shown: number; entries: AuditEntry[] }
}

const roleLabel: Record<Role, string> = {
  student: "学生",
  teacher: "教师",
  visitor: "访客",
  admin: "管理员",
}

const actionLabel: Record<string, string> = {
  chat: "对话",
  login: "登录",
  logout: "退出",
  "update-profile": "更新资料",
  import: "导入资料",
  "delete-document": "删除资料",
  "upload-skill": "上传技能",
  "install-skill": "安装技能",
  "uninstall-skill": "卸载技能",
  "enable-skill": "启用技能",
  "disable-skill": "停用技能",
  "create-skill": "创建技能",
  "publish-skill": "发布技能",
  "unpublish-skill": "下架技能",
  "download-skill": "下载技能",
  "create-account": "开通账号",
  "reset-password": "重置密码",
  "save-portrait": "保存学业信息",
  "import-roster": "导入名册",
  "run-eval": "运行自检",
}

export function MonitorView() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<"all" | "deny">("all")
  const [query, setQuery] = useState("")

  async function reload() {
    setLoading(true)
    try {
      setSnapshot(await api<Snapshot>("/api/monitor"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "监控台没有载入")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    api<Snapshot>("/api/monitor")
      .then((data) => {
        if (!cancelled) setSnapshot(data)
      })
      .catch((error) => {
        if (!cancelled) toast.error(error instanceof Error ? error.message : "监控台没有载入")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const entries = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (snapshot?.audit.entries ?? []).filter((entry) => {
      if (filter === "deny" && entry.decision !== "deny") return false
      if (!needle) return true
      const blob = `${entry.actorName} ${entry.action} ${actionLabel[entry.action] ?? ""} ${entry.resource} ${entry.detail}`.toLowerCase()
      return blob.includes(needle)
    })
  }, [snapshot, filter, query])

  const health = snapshot?.health
  const generationReady = Boolean(health?.cloud.configured || health?.local.configured)

  return (
    <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs tracking-[0.16em] text-zinc-500">管理员</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">监控台</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">
              查看模型、资料和账号是否就绪，并核对全部审计记录。只有管理员能打开这一页。
            </p>
          </div>
          <Button variant="outline" disabled={loading} onClick={() => void reload()}>
            {loading ? "正在读取…" : "刷新"}
          </Button>
        </div>

        {snapshot ? (
          <>
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Metric
                title="生成服务"
                value={generationReady ? "可用" : "未就绪"}
                detail={health?.warning ?? ""}
              />
              <Metric
                title="云端模型"
                value={health?.cloud.configured ? "已配置" : "未配置"}
                detail={health?.cloud.model || "还没有模型名"}
              />
              <Metric
                title="校园本地模型"
                value={health?.local.configured ? "已配置" : "未配置"}
                detail={health?.local.model || "敏感内容在未配置时留在本校"}
              />
              <Metric
                title="向量检索"
                value={health?.embedding.configured ? "外部向量" : "本地检索"}
                detail={health?.embedding.configured ? "已配置嵌入接口" : "当前使用本机 bigram 与 BM25"}
              />
              <Metric title="账号" value={String(snapshot.accounts.total)} detail={roleLine(snapshot.accounts.byRole)} />
              <Metric
                title="知识库与技能"
                value={`${snapshot.library.documents} 份`}
                detail={`已安装技能 ${snapshot.skills.enabled}/${snapshot.skills.installed} 个启用`}
              />
              <Metric title="任务" value={String(snapshot.tasks.total)} detail="各账号已保存的任务合计" />
              <Metric
                title="联邦节点"
                value={snapshot.federation.peerCount ? `${snapshot.federation.enabledPeers} 个在线配置` : "仅本校"}
                detail={`${snapshot.federation.nodeName} · 已登记 ${snapshot.federation.peerCount} 个对端`}
              />
            </section>

            <section className="rounded-2xl border bg-white p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-medium">审计日志</h2>
                <Badge variant="outline">共 {snapshot.audit.total} 条</Badge>
                <Badge variant="outline">允许 {snapshot.audit.allow}</Badge>
                <Badge variant={snapshot.audit.deny ? "destructive" : "outline"}>拒绝 {snapshot.audit.deny}</Badge>
                {snapshot.audit.total > snapshot.audit.shown ? (
                  <span className="text-xs text-zinc-500">列表展示最近 {snapshot.audit.shown} 条，统计覆盖全部记录。</span>
                ) : (
                  <span className="text-xs text-zinc-500">统计和列表都覆盖当前审计文件中的全部记录。</span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button variant={filter === "all" ? "secondary" : "outline"} onClick={() => setFilter("all")}>
                  全部
                </Button>
                <Button variant={filter === "deny" ? "secondary" : "outline"} onClick={() => setFilter("deny")}>
                  只看拒绝
                </Button>
                <Input
                  className="max-w-xs"
                  value={query}
                  placeholder="按人员、动作或对象筛选"
                  onChange={(event) => setQuery(event.target.value)}
                />
                <span className="ml-auto text-xs text-zinc-400">
                  更新于 {formatTime(snapshot.generatedAt)}
                </span>
              </div>
              <div className="mt-4 space-y-2">
                {entries.length === 0 ? <p className="text-sm text-zinc-500">没有符合条件的审计记录。</p> : null}
                {entries.map((entry) => (
                  <article key={entry.id} className="rounded-2xl border px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={entry.decision === "deny" ? "destructive" : "outline"}>
                        {entry.decision === "deny" ? "拒绝" : "允许"}
                      </Badge>
                      <span className="font-medium">{actionLabel[entry.action] ?? entry.action}</span>
                      <span className="text-zinc-500">
                        {entry.actorName}
                        {entry.role ? ` · ${roleLabel[entry.role] ?? entry.role}` : ""}
                      </span>
                      <span className="text-xs text-zinc-400">{formatTime(entry.at)}</span>
                    </div>
                    <p className="mt-1 text-zinc-700">{entry.resource || "未记录对象"}</p>
                    <p className="mt-1 text-xs leading-5 text-zinc-500">
                      {[entry.scope, entry.sensitivity, entry.route].filter(Boolean).join(" · ") || "本地处理"}
                      {entry.detail ? ` · ${entry.detail}` : ""}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          </>
        ) : (
          <p className="text-sm text-zinc-500">{loading ? "正在打开监控台…" : "监控台没有载入。"}</p>
        )}
      </div>
    </div>
  )
}

function roleLine(byRole: Record<Role, number>) {
  return (Object.keys(roleLabel) as Role[]).map((role) => `${roleLabel[role]} ${byRole[role] ?? 0}`).join(" · ")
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
    second: "2-digit",
  }).format(new Date(iso))
}

function Metric({ title, value, detail }: { title: string; value: string; detail: string }) {
  return (
    <div className="rounded-2xl border bg-white p-4">
      <p className="text-xs text-zinc-500">{title}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
      <p className="mt-2 text-xs leading-5 text-zinc-600">{detail}</p>
    </div>
  )
}
