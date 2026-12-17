import { NextResponse } from "next/server"
import { writeAudit } from "@/lib/audit"
import { readSession } from "@/lib/session"
import { skillOneLiner } from "@/lib/skills/intent"
import {
  createSkill,
  DEFAULT_SKILL_MESSAGE,
  draftSkill,
  importSkillMarkdown,
  installSkill,
  isDefaultSkill,
  listSkills,
  readSkillDetail,
  setSkillEnabled,
  uninstallSkill,
} from "@/lib/skills/registry"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  const url = new URL(request.url)
  const id = url.searchParams.get("id")
  if (id) {
    const detail = await readSkillDetail(id, user)
    if (!detail) return NextResponse.json({ error: "找不到这个技能。" }, { status: 404 })
    return NextResponse.json({ skill: detail })
  }
  return NextResponse.json(await listSkills(user))
}

export async function POST(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  try {
    const type = request.headers.get("content-type") ?? ""
    if (type.includes("multipart/form-data")) {
      if (user.role === "visitor") return NextResponse.json({ error: "访客仅可浏览和提问。" }, { status: 403 })
      const form = await request.formData()
      const file = form.get("file")
      if (!(file instanceof File)) return NextResponse.json({ error: "请上传 .md 文件。" }, { status: 400 })
      const imported = await importSkillMarkdown(file.name, Buffer.from(await file.arrayBuffer()), user.userId)
      await writeAudit(user, audit("upload-skill", imported.title, imported.id))
      return NextResponse.json({ skill: imported })
    }
    const body = (await request.json()) as {
      action?: string
      id?: string
      enabled?: boolean
      title?: string
      description?: string
      instructions?: string
      oneLiner?: string
    }
    if (body.action === "draft") return NextResponse.json({ draft: draftSkill(body) })
    if ((body.action === "create" || body.action === "create-from-text") && user.role === "visitor") {
      return NextResponse.json({ error: "访客仅可浏览和提问。" }, { status: 403 })
    }
    if (body.action === "install" && body.id) {
      const skill = await installSkill(body.id, user)
      await writeAudit(user, audit("install-skill", skill.title, skill.id))
      return NextResponse.json(isDefaultSkill(body.id) ? { ok: true, note: "默认技能始终可用，无需安装。" } : { ok: true })
    }
    if (body.action === "uninstall" && body.id) {
      await uninstallSkill(body.id, user)
      await writeAudit(user, audit("uninstall-skill", body.id, body.id))
      return NextResponse.json({ ok: true })
    }
    if (body.action === "toggle" && body.id) {
      await setSkillEnabled(body.id, Boolean(body.enabled), user)
      await writeAudit(user, audit(body.enabled ? "enable-skill" : "disable-skill", body.id, body.id))
      return NextResponse.json({ ok: true })
    }
    if (body.action === "create-from-text") {
      const oneLiner = skillOneLiner(body.oneLiner ?? "")
      if (oneLiner.length < 2) return NextResponse.json({ error: "先写清这个技能要完成的事。例如：整理请假材料。" }, { status: 400 })
      const skill = await createSkill(draftSkill({ oneLiner }), user.userId)
      if (!skill.already) await writeAudit(user, audit("create-skill", skill.title, skill.id))
      return NextResponse.json({ skill, already: skill.already })
    }
    if (body.action === "create") {
      if (!body.title?.trim() || !body.description?.trim() || !body.instructions?.trim()) {
        return NextResponse.json({ error: "名称、描述和指令都需要填写。" }, { status: 400 })
      }
      const skill = await createSkill(
        {
          title: body.title,
          description: body.description,
          instructions: body.instructions,
        },
        user.userId,
      )
      if (!skill.already) await writeAudit(user, audit("create-skill", skill.title, skill.id))
      return NextResponse.json({ skill, already: skill.already })
    }
    return NextResponse.json({ error: "不支持的技能操作。" }, { status: 400 })
  } catch (error) {
    return skillError(error)
  }
}

function skillError(error: unknown) {
  const message = error instanceof Error ? error.message : ""
  if (message === DEFAULT_SKILL_MESSAGE) return NextResponse.json({ error: message }, { status: 403 })
  if (message.includes("请精简后重新上传")) return NextResponse.json({ error: message }, { status: 400 })
  if (message.includes("自己的技能")) return NextResponse.json({ error: "只能操作自己创建的技能。" }, { status: 403 })
  if (message.includes("不存在")) return NextResponse.json({ error: "找不到这个技能。" }, { status: 404 })
  if (message.includes("先安装")) return NextResponse.json({ error: "请先安装这个技能。" }, { status: 400 })
  if (message.includes("只能上传")) return NextResponse.json({ error: "只能上传 .md 文件。" }, { status: 400 })
  if (message.includes("256KB")) return NextResponse.json({ error: message }, { status: 400 })
  if (message.includes("文本格式")) return NextResponse.json({ error: "请上传文本格式的 .md 文件。" }, { status: 400 })
  if (message.includes("SKILL.md") || message.includes("description")) return NextResponse.json({ error: "请上传带 description 的 .md 技能文件。" }, { status: 400 })
  if (message.includes("访客")) return NextResponse.json({ error: "访客仅可浏览和提问。" }, { status: 403 })
  if (message.includes("没有上架")) return NextResponse.json({ error: "这个技能没有上架。" }, { status: 400 })
  return NextResponse.json({ error: "技能操作失败，请检查输入后重试。" }, { status: 400 })
}

function audit(action: string, resource: string, skillId: string) {
  return {
    action,
    resource,
    scope: "skill",
    sensitivity: "none",
    route: "local",
    decision: "allow" as const,
    latencyMs: 0,
    skillIds: [skillId],
    citationIds: [],
    detail: "",
  }
}
