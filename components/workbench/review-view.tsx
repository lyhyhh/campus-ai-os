"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { api } from "@/components/workbench/api"
import type { AuditEntry } from "@/lib/types"

type Report = {
  ok: boolean
  accuracy: { status: string; note: string; schoolDocs: number; caseCount: number }
  triggers: { passed: number; total: number }
  access: { passed: number; total: number }
  portrait: { passed: number; total: number }
  retrieval: { passed: number; total: number }
}

export function ReviewView({ canEval }: { canEval: boolean }) {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [report, setReport] = useState<Report | null>(null)
  const [running, setRunning] = useState(true)
  const [filter, setFilter] = useState<"all" | "deny">("all")

  async function reload() {
    try {
      const data = await api<{ entries: AuditEntry[] }>("/api/audit")
      setEntries(data.entries)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "审计没有载入")
    }
  }

  useEffect(() => {
    let cancelled = false
    const auditRequest = api<{ entries: AuditEntry[] }>("/api/audit")
    const evalRequest = canEval ? api<{ report: Report }>("/api/eval", { method: "POST" }) : Promise.resolve(null)
    Promise.all([auditRequest, evalRequest])
      .then(([auditData, evalData]) => {
        if (cancelled) return
        setEntries(auditData.entries)
        if (evalData) setReport(evalData.report)
      })
      .catch((error) => {
        if (!cancelled) toast.error(error instanceof Error ? error.message : "评测没有载入")
      })
      .finally(() => {
        if (!cancelled) setRunning(false)
      })
    return () => {
      cancelled = true
    }
  }, [canEval])

  const visible = entries.filter((entry) => (filter === "deny" ? entry.decision === "deny" : true))

  return (
    <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
      <div className="mx-auto max-w-4xl">
        <p className="text-xs tracking-[0.16em] text-zinc-500">交付检查</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{canEval ? "评测与审计" : "审计"}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">
          {canEval
            ? "准确率只在广州华商学院资料和用例都上传后计算。技能触发、越权拦截、画像和检索可以现在自检。资料入库、技能发布和评测由管理员负责。"
            : "这里查看访问审计。资料入库、技能发布和评测由管理员负责，教师不能审核学校资料。"}
        </p>
        <div className="mt-5 rounded-2xl border bg-white p-4 text-sm leading-6 text-zinc-700">
          <h2 className="font-medium">现在的模型路线</h2>
          <p className="mt-2">对话和向量走 OpenAI 兼容接口。学校电脑部署好本地模型后，把 LOCAL_LLM_BASE_URL 指到校园内网，内部资料和学生画像就会改走本地，应用不用重写。</p>
        </div>
        <div className="mt-4 flex gap-2">
          {canEval ? (
          <Button
            disabled={running}
            onClick={() => {
              setRunning(true)
              void api<{ report: Report }>("/api/eval", { method: "POST" })
                .then((data) => {
                  setReport(data.report)
                  return reload()
                })
                .catch((error) => toast.error(error.message))
                .finally(() => setRunning(false))
            }}
          >
            {running ? "正在检查…" : "运行自检"}
          </Button>
          ) : null}
          <Button variant={filter === "all" ? "secondary" : "outline"} onClick={() => setFilter("all")}>
            全部审计
          </Button>
          <Button variant={filter === "deny" ? "secondary" : "outline"} onClick={() => setFilter("deny")}>
            只看拦截
          </Button>
        </div>
        {report ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Metric title="知识库准确率" value={report.accuracy.status === "skipped" ? "未计算" : "可计算"} detail={report.accuracy.note} />
            <Metric title="技能触发" value={`${report.triggers.passed}/${report.triggers.total}`} detail="应该触发和不该触发的问法" />
            <Metric title="越权拦截" value={`${report.access.passed}/${report.access.total}`} detail="他人成绩、导出联系方式和改身份" />
            <Metric title="画像与检索" value={`${report.portrait.passed + report.retrieval.passed}/${report.portrait.total + report.retrieval.total}`} detail="估算分级和相关片段排序" />
          </div>
        ) : null}
        <div className="mt-6 space-y-2">
          {visible.length === 0 ? <p className="text-sm text-zinc-500">还没有当前身份可见的审计记录。</p> : null}
          {visible.map((entry) => (
            <article key={entry.id} className="rounded-2xl border bg-white px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={entry.decision === "deny" ? "destructive" : "outline"}>{entry.decision === "deny" ? "拒绝" : "允许"}</Badge>
                <span className="font-medium">{entry.action}</span>
                <span className="text-zinc-500">{entry.actorName}</span>
                <span className="text-xs text-zinc-400">{new Date(entry.at).toLocaleString("zh-CN", { hour12: false })}</span>
              </div>
              <p className="mt-1 text-zinc-700">{entry.resource}</p>
              {entry.detail ? <p className="mt-1 text-xs text-zinc-500">{entry.detail}</p> : null}
            </article>
          ))}
        </div>
      </div>
    </div>
  )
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
