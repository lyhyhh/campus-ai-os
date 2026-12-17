import { NextResponse } from "next/server"
import { writeAudit } from "@/lib/audit"
import { addPeer, ensureFederation, publicFederation, removePeer, searchFederation, updateFederation } from "@/lib/federation/store"
import { readSession } from "@/lib/session"

export const dynamic = "force-dynamic"

export async function GET() {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  return NextResponse.json(publicFederation(await ensureFederation(), user.role === "admin"))
}

export async function POST(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  const body = (await request.json().catch(() => ({}))) as {
    action?: string
    nodeName?: string
    name?: string
    baseUrl?: string
    token?: string
    id?: string
    query?: string
  }
  try {
    if (body.action === "rename") {
      if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以修改联邦节点。" }, { status: 403 })
      const state = await updateFederation({ nodeName: body.nodeName })
      await writeAudit(user, audit("federation-rename", state.nodeName))
      return NextResponse.json(publicFederation(state, true))
    }
    if (body.action === "add") {
      if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以修改联邦节点。" }, { status: 403 })
      const state = await addPeer({ name: body.name ?? "", baseUrl: body.baseUrl ?? "", token: body.token ?? "" })
      await writeAudit(user, audit("federation-add-peer", body.name ?? ""))
      return NextResponse.json(publicFederation(state, true))
    }
    if (body.action === "remove" && body.id) {
      if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以修改联邦节点。" }, { status: 403 })
      const state = await removePeer(body.id)
      await writeAudit(user, audit("federation-remove-peer", body.id))
      return NextResponse.json(publicFederation(state, true))
    }
    if (body.action === "search") return NextResponse.json(await searchFederation(body.query ?? ""))
    return NextResponse.json({ error: "不支持的联邦操作。" }, { status: 400 })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "联邦操作失败" }, { status: 400 })
  }
}

function audit(action: string, resource: string) {
  return {
    action,
    resource: resource.slice(0, 80),
    scope: "federation",
    sensitivity: "none",
    route: "local",
    decision: "allow" as const,
    latencyMs: 0,
    skillIds: [],
    citationIds: [],
    detail: "",
  }
}
