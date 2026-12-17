import { NextResponse } from "next/server"
import { findAccountByLogin, publicUser } from "@/lib/auth/accounts"
import { casLoginUrl, originFrom, serviceCallback, validateCasTicket } from "@/lib/auth/cas"
import { writeAudit } from "@/lib/audit"
import { attachSession } from "@/lib/session"
import type { DemoUser } from "@/lib/types"

export const dynamic = "force-dynamic"

const anonymous: DemoUser = {
  role: "visitor",
  userId: "anonymous",
  name: "未登录",
  title: "未登录",
  phone: "",
  bio: "",
  preferences: { theme: "light", fontSize: "md" },
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const origin = originFrom(request)
  const service = serviceCallback(origin)
  const ticket = url.searchParams.get("ticket")
  if (!ticket) return NextResponse.redirect(casLoginUrl(service))
  try {
    const result = await validateCasTicket(ticket, service)
    if (!result.ok) return NextResponse.redirect(new URL("/login?error=cas", origin))
    const account = await findAccountByLogin(result.username)
    if (!account) {
      await writeAudit(anonymous, audit("login", result.username, "deny", "统一身份账号尚未开通"))
      return NextResponse.redirect(new URL("/login?error=unprovisioned", origin))
    }
    const user = publicUser(account)
    await writeAudit(user, audit("login", account.username, "allow", "华商E家"))
    return attachSession(NextResponse.redirect(new URL("/", origin)), user)
  } catch {
    return NextResponse.redirect(new URL("/login?error=cas", origin))
  }
}

function audit(action: string, resource: string, decision: "allow" | "deny", detail: string) {
  return {
    action,
    resource,
    scope: "session",
    sensitivity: "none",
    route: "cas",
    decision,
    latencyMs: 0,
    skillIds: [],
    citationIds: [],
    detail,
  }
}
