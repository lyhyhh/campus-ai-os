import { NextResponse } from "next/server"
import { monitorSnapshot } from "@/lib/monitor"
import { readSession } from "@/lib/session"

export const dynamic = "force-dynamic"

export async function GET() {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以查看监控台。" }, { status: 403 })
  return NextResponse.json(await monitorSnapshot())
}
