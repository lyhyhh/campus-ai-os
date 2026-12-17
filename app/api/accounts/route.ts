import { NextResponse } from "next/server"
import { createAccount, listAccounts, resetPassword } from "@/lib/auth/accounts"
import { writeAudit } from "@/lib/audit"
import { readSession } from "@/lib/session"

export const dynamic = "force-dynamic"

export async function GET() {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以查看账号。" }, { status: 403 })
  return NextResponse.json({ accounts: await listAccounts() })
}

export async function POST(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以开通和重置账号。" }, { status: 403 })
  try {
    const body = (await request.json()) as {
      action?: string
      username?: string
      name?: string
      role?: string
      password?: string
      userId?: string
    }
    if (body.action === "create") {
      const account = await createAccount({
        username: body.username ?? "",
        name: body.name ?? "",
        role: body.role ?? "",
        password: body.password ?? "",
      })
      await writeAudit(user, audit("create-account", account.username, account.role))
      return NextResponse.json({ account })
    }
    if (body.action === "reset" && body.userId) {
      const account = await resetPassword(body.userId, body.password ?? "")
      await writeAudit(user, audit("reset-password", account.username, account.role))
      return NextResponse.json({ account })
    }
    return NextResponse.json({ error: "不支持的账号操作。" }, { status: 400 })
  } catch (error) {
    const message = error instanceof Error ? error.message : "账号操作失败"
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

function audit(action: string, resource: string, role: string) {
  return {
    action,
    resource,
    scope: "account",
    sensitivity: "none",
    route: "local",
    decision: "allow" as const,
    latencyMs: 0,
    skillIds: [],
    citationIds: [],
    detail: role,
  }
}
