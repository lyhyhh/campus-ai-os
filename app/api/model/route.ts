import { NextResponse } from "next/server"
import { effectiveModels, guardBaseUrl, modelStatus, saveModelSettings } from "@/lib/model/config"
import { CLOUD_PROVIDERS, CUSTOM_ID, providerById } from "@/lib/model/providers"
import { readSession } from "@/lib/session"

export const dynamic = "force-dynamic"

export async function GET() {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  const [{ cloud, local }, status] = await Promise.all([effectiveModels(), modelStatus()])
  return NextResponse.json({
    ...status,
    cloudKeySet: Boolean(cloud.apiKey),
    localKeySet: Boolean(local.apiKey && local.apiKey !== "local"),
  })
}

export async function POST(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以修改模型配置。" }, { status: 403 })
  const body = (await request.json().catch(() => ({}))) as {
    target?: string
    provider?: string
    baseUrl?: string
    apiKey?: string
    model?: string
  }
  if (body.target === "cloud") {
    const providerId = body.provider?.trim() || ""
    const known = providerById(providerId)
    if (!known || !CLOUD_PROVIDERS.some((item) => item.id === providerId)) {
      return NextResponse.json({ error: "请从列表里选择服务商。" }, { status: 400 })
    }
    const model = body.model?.trim() || ""
    if (!model) return NextResponse.json({ error: "请填写或选择模型。" }, { status: 400 })
    let baseUrl = known.baseUrl
    if (providerId === CUSTOM_ID) {
      try {
        baseUrl = guardBaseUrl(body.baseUrl ?? "")
      } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : "接口地址不合法。" }, { status: 400 })
      }
    }
    const { cloud } = await effectiveModels()
    if (!body.apiKey?.trim() && !cloud.apiKey) return NextResponse.json({ error: "请粘贴 API Key。" }, { status: 400 })
    await saveModelSettings({ cloudProvider: providerId, cloudBaseUrl: baseUrl, cloudApiKey: body.apiKey ?? "", cloudModel: model })
  } else if (body.target === "local") {
    const model = body.model?.trim() || ""
    let baseUrl = ""
    if (body.baseUrl?.trim()) {
      try {
        baseUrl = guardBaseUrl(body.baseUrl)
      } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : "校园地址不合法。" }, { status: 400 })
      }
    }
    if (baseUrl && !model) return NextResponse.json({ error: "请选择校园本地模型。" }, { status: 400 })
    await saveModelSettings({ localBaseUrl: baseUrl, localApiKey: body.apiKey ?? "", localModel: model })
  } else {
    return NextResponse.json({ error: "请选择云端或校园本地模型。" }, { status: 400 })
  }
  return NextResponse.json(await modelStatus())
}
