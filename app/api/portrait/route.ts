import { NextResponse } from "next/server"
import { writeAudit } from "@/lib/audit"
import { parseProfileTable, profileTemplateCsv, readOwnProfile, readRoster, saveOwnProfile, saveRoster } from "@/lib/portrait/store"
import { readSession } from "@/lib/session"
import type { Profile } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  const url = new URL(request.url)
  if (url.searchParams.get("template")) {
    return new Response(profileTemplateCsv(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=portrait-template.csv",
      },
    })
  }
  const own = await readOwnProfile(user)
  const roster = await readRoster(user)
  return NextResponse.json({ profile: own?.profile ?? null, portrait: own?.portrait ?? null, roster })
}

export async function POST(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  if (user.role === "visitor") return NextResponse.json({ error: "访客仅可浏览和提问。" }, { status: 403 })
  try {
    const type = request.headers.get("content-type") ?? ""
    if (type.includes("multipart/form-data")) {
      const form = await request.formData()
      const file = form.get("file")
      const target = String(form.get("target") ?? "self")
      if (!(file instanceof File)) return NextResponse.json({ error: "请上传 JSON、CSV 或 Excel。" }, { status: 400 })
      const profiles = parseProfileTable(Buffer.from(await file.arrayBuffer()), file.name)
      if (target === "roster") {
        const roster = await saveRoster(user, profiles)
        await writeAudit(user, audit("import-roster", `${roster.length} 名学生`))
        return NextResponse.json({ roster })
      }
      const saved = await saveOwnProfile(user, profiles[0])
      await writeAudit(user, audit("save-portrait", saved.profile.studentNo || saved.profile.name))
      return NextResponse.json(saved)
    }
    const profile = (await request.json()) as Profile
    const saved = await saveOwnProfile(user, profile)
    await writeAudit(user, audit("save-portrait", saved.profile.studentNo || saved.profile.name))
    return NextResponse.json(saved)
  } catch (error) {
    const message = error instanceof Error ? error.message : "保存学业信息失败"
    return NextResponse.json({ error: message }, { status: message.includes("只有教师") ? 403 : 400 })
  }
}

function audit(action: string, resource: string) {
  return {
    action,
    resource,
    scope: "portrait",
    sensitivity: "personal",
    route: "local",
    decision: "allow" as const,
    latencyMs: 0,
    skillIds: [],
    citationIds: [],
    detail: "",
  }
}
