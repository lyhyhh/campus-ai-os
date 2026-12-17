import { NextResponse } from "next/server"
import { authenticate, publicUser, updateOwnProfile } from "@/lib/auth/accounts"
import { writeAudit } from "@/lib/audit"
import { modelStatus } from "@/lib/model/config"
import { attachSession, clearSession, readSession, writeSession } from "@/lib/session"
import { smsConfigured } from "@/lib/sms/aliyun"
import type { DemoUser } from "@/lib/types"

export const dynamic = "force-dynamic"

const failures = new Map<string, { count: number; until: number }>()

const FAILURE_LIMIT = 5000

function failureKey(request: Request, username: string) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
  return `${ip}:${username}`
}

function pruneFailures(now: number) {
  for (const [key, row] of failures) {
    if (row.until <= now) failures.delete(key)
  }
  let excess = failures.size - FAILURE_LIMIT
  for (const key of failures.keys()) {
    if (excess <= 0) break
    failures.delete(key)
    excess -= 1
  }
}

function blocked(key: string) {
  const now = Date.now()
  pruneFailures(now)
  const row = failures.get(key)
  return Boolean(row && row.until > now && row.count >= 8)
}

function note(key: string, ok: boolean) {
  if (ok) {
    failures.delete(key)
    return
  }
  const now = Date.now()
  pruneFailures(now)
  const row = failures.get(key)
  const count = row && row.until > now ? row.count + 1 : 1
  failures.delete(key)
  failures.set(key, { count, until: now + 10 * 60 * 1000 })
}

export async function GET() {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  return NextResponse.json({ user, model: await modelStatus(), smsConfigured: smsConfigured() })
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { username?: string; password?: string }
  const username = body.username?.trim() ?? ""
  const password = body.password ?? ""
  if (!username || !password) return NextResponse.json({ error: "请填写账号和密码。" }, { status: 400 })
  const key = failureKey(request, username)
  const audited = username.slice(0, 64)
  if (blocked(key)) return NextResponse.json({ error: "尝试次数过多，请十分钟后再登录。" }, { status: 429 })
  const account = await authenticate(username, password)
  if (!account) {
    note(key, false)
    await writeAudit(anonymous, audit("login", audited, "deny", "账号或密码不正确"))
    return NextResponse.json({ error: "账号或密码不正确。" }, { status: 400 })
  }
  note(key, true)
  const user = publicUser(account)
  await writeSession(user)
  await writeAudit(user, audit("login", account.username.slice(0, 64), "allow", ""))
  return NextResponse.json({ user, model: await modelStatus(), smsConfigured: smsConfigured() })
}

export async function DELETE() {
  const user = await readSession()
  await clearSession()
  if (user) await writeAudit(user, audit("logout", user.userId, "allow", ""))
  return NextResponse.json({ ok: true })
}

export async function PATCH(request: Request) {
  const current = await readSession()
  if (!current) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  try {
    const body = (await request.json()) as { name?: string; bio?: string; phone?: string; theme?: string; fontSize?: string; onboarded?: boolean }
    if (body.phone !== undefined) {
      return NextResponse.json({ error: "手机号需要短信验证后才能绑定。请在设置里获取验证码。" }, { status: 400 })
    }
    const user = await updateOwnProfile(current.userId, body)
    await writeAudit(current, audit("update-profile", current.userId, "allow", profileDetail(body)))
    return attachSession(NextResponse.json({ user, model: await modelStatus(), smsConfigured: smsConfigured() }), user)
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "没有保存" }, { status: 400 })
  }
}

const anonymous: DemoUser = {
  role: "visitor",
  userId: "anonymous",
  name: "未登录",
  title: "未登录",
  phone: "",
  bio: "",
  preferences: { theme: "light", fontSize: "md" },
}

function profileDetail(body: { name?: string; bio?: string; phone?: string; theme?: string; fontSize?: string; onboarded?: boolean }) {
  const parts = []
  if (body.name !== undefined) parts.push("已改姓名")
  if (body.bio !== undefined) parts.push("已改简介")
  if (body.phone !== undefined) parts.push(body.phone.trim() ? "已保存手机号" : "已解除手机号")
  if (body.theme) parts.push(`主题 ${body.theme}`)
  if (body.fontSize) parts.push(`字号 ${body.fontSize}`)
  if (body.onboarded !== undefined) parts.push("已完成新手指引")
  return parts.join("，")
}

function audit(action: string, resource: string, decision: "allow" | "deny", detail: string) {
  return {
    action,
    resource,
    scope: "session",
    sensitivity: "none",
    route: "local",
    decision,
    latencyMs: 0,
    skillIds: [],
    citationIds: [],
    detail,
  }
}
