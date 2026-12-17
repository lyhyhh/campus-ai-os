import { NextResponse } from "next/server"
import { updateOwnProfile } from "@/lib/auth/accounts"
import { writeAudit } from "@/lib/audit"
import { attachSession, readSession } from "@/lib/session"
import { sendSmsCode, smsConfigured } from "@/lib/sms/aliyun"
import { issueChallenge, takeChallenge, undoLastSend } from "@/lib/sms/challenges"

export const dynamic = "force-dynamic"

const phonePattern = /^1[3-9]\d{9}$/

export async function POST(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  const body = (await request.json().catch(() => ({}))) as { action?: string; phone?: string; code?: string }
  const action = body.action ?? ""
  try {
    if (action === "clear") {
      const next = await updateOwnProfile(user.userId, { phone: "" })
      await writeAudit(user, record("已解除手机号"))
      return await attachSession(NextResponse.json({ user: next, smsConfigured: smsConfigured() }), next)
    }
    if (!smsConfigured()) return NextResponse.json({ error: "短信服务未配置，不能绑定。" }, { status: 400 })
    const phone = (body.phone ?? "").replace(/\s+/g, "")
    if (!phonePattern.test(phone)) return NextResponse.json({ error: "请填写 11 位中国大陆手机号。" }, { status: 400 })
    if (action === "send") {
      const code = await issueChallenge(user.userId, phone)
      try {
        await sendSmsCode(phone, code)
      } catch (error) {
        await undoLastSend(user.userId)
        throw error
      }
      await writeAudit(user, record("已发送验证码"))
      return NextResponse.json({ ok: true, cooldown: 60 })
    }
    if (action === "confirm") {
      const code = (body.code ?? "").trim()
      if (!/^\d{6}$/.test(code)) return NextResponse.json({ error: "请填写 6 位验证码。" }, { status: 400 })
      const matched = await takeChallenge(user.userId, phone, code)
      if (!matched) return NextResponse.json({ error: "验证码不正确或已过期。" }, { status: 400 })
      const next = await updateOwnProfile(user.userId, { phone })
      await writeAudit(user, record("已绑定手机号"))
      return await attachSession(NextResponse.json({ user: next, smsConfigured: true }), next)
    }
    return NextResponse.json({ error: "不支持的操作。" }, { status: 400 })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "没有完成" }, { status: 400 })
  }
}

function record(detail: string) {
  return {
    action: "update-profile",
    resource: "phone",
    scope: "session",
    sensitivity: "none",
    route: "local",
    decision: "allow" as const,
    latencyMs: 0,
    skillIds: [],
    citationIds: [],
    detail,
  }
}
