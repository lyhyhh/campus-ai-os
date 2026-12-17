import { NextResponse } from "next/server"
import { writeAudit } from "@/lib/audit"
import { runEvaluation } from "@/lib/eval/run"
import { readSession } from "@/lib/session"

export const dynamic = "force-dynamic"

export async function POST() {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以运行评测。" }, { status: 403 })
  const report = await runEvaluation()
  await writeAudit(user, {
    action: "run-eval",
    resource: "eval",
    scope: "eval",
    sensitivity: "none",
    route: "local",
    decision: "allow",
    latencyMs: 0,
    skillIds: [],
    citationIds: [],
    detail: report.accuracy.note,
  })
  return NextResponse.json({ report })
}
