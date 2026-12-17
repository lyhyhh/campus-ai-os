import { NextResponse } from "next/server"
import { writeAudit } from "@/lib/audit"
import { readSession } from "@/lib/session"
import { installSkill, listMarket, publishSkill, readSkillDetail, unpublishSkill } from "@/lib/skills/registry"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  const id = new URL(request.url).searchParams.get("id")
  if (id) {
    const detail = await readSkillDetail(id, user)
    if (!detail) return NextResponse.json({ error: "找不到这个技能。" }, { status: 404 })
    return NextResponse.json({ skill: detail })
  }
  return NextResponse.json(await listMarket(user))
}

export async function POST(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  try {
    const body = (await request.json()) as { action?: string; id?: string }
    if (!body.id) return NextResponse.json({ error: "请选择一个技能。" }, { status: 400 })
    if (body.action === "publish") {
      const skill = await publishSkill(body.id, user)
      await writeAudit(user, audit("publish-skill", skill.title, skill.id))
      return NextResponse.json({ ok: true, skill })
    }
    if (body.action === "unpublish") {
      await unpublishSkill(body.id, user)
      await writeAudit(user, audit("unpublish-skill", body.id, body.id))
      return NextResponse.json({ ok: true })
    }
    if (body.action === "download") {
      const skill = await installSkill(body.id, user)
      await writeAudit(user, audit("download-skill", skill.title, skill.id))
      return NextResponse.json({ ok: true, skill: { id: skill.id, title: skill.title } })
    }
    return NextResponse.json({ error: "不支持的市场操作。" }, { status: 400 })
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (message.includes("访客")) return NextResponse.json({ error: "访客仅可浏览和提问。" }, { status: 403 })
    if (message.includes("只能发布")) return NextResponse.json({ error: "只能发布自己的技能。" }, { status: 403 })
    if (message.includes("只能下架")) return NextResponse.json({ error: "只能下架自己发布的技能。" }, { status: 403 })
    if (message.includes("不用发布")) return NextResponse.json({ error: "内置技能不用发布。" }, { status: 400 })
    if (message.includes("没有上架")) return NextResponse.json({ error: "这个技能没有上架。" }, { status: 400 })
    if (message.includes("不存在")) return NextResponse.json({ error: "找不到这个技能。" }, { status: 404 })
    return NextResponse.json({ error: "市场操作失败，请稍后重试。" }, { status: 400 })
  }
}

function audit(action: string, resource: string, skillId: string) {
  return {
    action,
    resource,
    scope: "skill",
    sensitivity: "none" as const,
    route: "local",
    decision: "allow" as const,
    latencyMs: 0,
    skillIds: [skillId],
    citationIds: [],
    detail: "",
  }
}
