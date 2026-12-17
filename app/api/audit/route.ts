import { NextResponse } from "next/server"
import { readAudit } from "@/lib/audit"
import { readSession } from "@/lib/session"

export const dynamic = "force-dynamic"

export async function GET() {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  const entries = await readAudit(200)
  const visible = entries.filter((entry) => entry.actorId === user.userId)
  return NextResponse.json({ entries: visible })
}
