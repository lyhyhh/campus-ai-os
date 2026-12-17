import { exclusive, readJson, writeJson } from "@/lib/io"
import { modelSettingsPath } from "@/lib/paths"
import { matchProvider, providerById } from "@/lib/model/providers"
import type { ModelChoice } from "@/lib/types"

export type EndpointKind = "cloud" | "campus-local"

export type ModelEndpoint = {
  kind: EndpointKind
  baseUrl: string
  apiKey: string
  model: string
}

type StoredSettings = {
  cloudProvider?: string
  cloudBaseUrl?: string
  cloudApiKey?: string
  cloudModel?: string
  localBaseUrl?: string
  localApiKey?: string
  localModel?: string
}

export type ModelFields = {
  baseUrl: string
  apiKey: string
  model: string
}

export async function readModelSettings() {
  return readJson<StoredSettings>(modelSettingsPath, {})
}

export async function saveModelSettings(patch: StoredSettings) {
  return exclusive(async () => {
    const current = await readModelSettings()
    const next = { ...current }
    for (const [key, value] of Object.entries(patch) as [keyof StoredSettings, string | undefined][]) {
      if (value === undefined) continue
      if ((key === "cloudApiKey" || key === "localApiKey") && value === "") continue
      next[key] = value.trim()
    }
    const baseUrlChanged = patch.cloudBaseUrl !== undefined && patch.cloudBaseUrl.trim() !== (current.cloudBaseUrl ?? "").trim()
    if (baseUrlChanged && !patch.cloudApiKey?.trim()) next.cloudApiKey = ""
    await writeJson(modelSettingsPath, next)
    return next
  })
}

export function guardBaseUrl(value: string) {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error("地址格式不正确，需要以 http:// 或 https:// 开头。")
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("地址仅支持 http 或 https 协议。")
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "")
  const denied = "地址不能指向本机或链路本地地址。"
  if (host === "localhost" || host.endsWith(".localhost") || host === "::1" || host === "0.0.0.0") throw new Error(denied)
  if (/^fe80(:|$)/.test(host)) throw new Error(denied)
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (ipv4) {
    const a = Number(ipv4[1])
    const b = Number(ipv4[2])
    if (a === 0 || a === 127 || (a === 169 && b === 254)) throw new Error(denied)
  }
  return value.trim()
}

export async function effectiveModels() {
  const saved = await readModelSettings()
  const cloud: ModelFields = {
    baseUrl: saved.cloudBaseUrl || process.env.LLM_BASE_URL || "",
    apiKey: saved.cloudApiKey || process.env.LLM_API_KEY || "",
    model: saved.cloudModel || process.env.LLM_MODEL || "",
  }
  const local: ModelFields = {
    baseUrl: saved.localBaseUrl || process.env.LOCAL_LLM_BASE_URL || "",
    apiKey: saved.localApiKey || process.env.LOCAL_LLM_API_KEY || "local",
    model: saved.localModel || process.env.LOCAL_LLM_MODEL || "",
  }
  return { cloud, local }
}

export function cloudReady(fields: ModelFields) {
  return Boolean(fields.baseUrl && fields.apiKey && fields.model)
}

export function localReady(fields: ModelFields) {
  return Boolean(fields.baseUrl && fields.model)
}

export async function modelStatus() {
  const { cloud, local } = await effectiveModels()
  const llmConfigured = cloudReady(cloud)
  const localConfigured = localReady(local)
  const embeddingConfigured = Boolean(
    process.env.EMBEDDING_BASE_URL &&
      process.env.EMBEDDING_MODEL &&
      (process.env.EMBEDDING_API_KEY || process.env.LLM_API_KEY || cloud.apiKey),
  )
  const saved = await readModelSettings()
  const matched = providerById(saved.cloudProvider || "") || matchProvider(cloud.baseUrl)
  const cloudProvider = matched?.id || (cloud.baseUrl ? "custom" : "deepseek")
  const providerLabel = matched?.label || (cloudProvider === "custom" ? "自定义接口" : "DeepSeek")
  let warning = "还没有配置模型。先选择服务商并粘贴 API Key。知识库和技能可以先用，敏感内容不会送到云端。"
  if (llmConfigured && !localConfigured) {
    warning = `云端已使用${providerLabel}的 ${cloud.model}。个人学业和内部资料仍留在本校，校园本地模型未配置时不会改送到云端。`
  } else if (llmConfigured && localConfigured) {
    warning = `云端使用${providerLabel}的 ${cloud.model}。个人学业和内部资料走校园本地模型。`
  } else if (!llmConfigured && localConfigured) {
    warning = "当前只配置了校园本地模型，生成都在本校完成。"
  }
  return {
    llmConfigured,
    embeddingConfigured,
    localConfigured,
    llmModel: cloud.model,
    localModel: local.model,
    cloudBaseUrl: cloud.baseUrl,
    localBaseUrl: local.baseUrl,
    cloudProvider,
    warning,
  }
}

export function requestIsSensitive(query: string, citations: { sensitivity: string }[], includeProfile: boolean) {
  if (includeProfile) return true
  if (citations.some((item) => item.sensitivity === "internal" || item.sensitivity === "personal")) return true
  return /我(的|提交的)?(成绩|出勤|学号|画像|学业)|学业信息|学业DNA|身份证|手机|联系电话|绩点|出勤率/.test(query.replace(/\s+/g, ""))
}

export function pickEndpoint(
  sensitive: boolean,
  cloud: ModelFields,
  local: ModelFields,
  choice: ModelChoice = "auto",
): ModelEndpoint | null {
  if (sensitive || choice === "local") {
    if (!localReady(local)) return null
    return { kind: "campus-local", baseUrl: local.baseUrl, apiKey: local.apiKey || "local", model: local.model }
  }
  if (choice === "cloud" || cloudReady(cloud)) {
    if (!cloudReady(cloud)) return null
    return { kind: "cloud", baseUrl: cloud.baseUrl, apiKey: cloud.apiKey, model: cloud.model }
  }
  if (localReady(local)) return { kind: "campus-local", baseUrl: local.baseUrl, apiKey: local.apiKey || "local", model: local.model }
  return null
}

export function resolveEmbeddingEndpoint(): ModelEndpoint | null {
  const baseUrl = process.env.EMBEDDING_BASE_URL
  const model = process.env.EMBEDDING_MODEL
  const apiKey = process.env.EMBEDDING_API_KEY || process.env.LLM_API_KEY
  if (!baseUrl || !model || !apiKey) return null
  return { kind: "cloud", baseUrl, apiKey, model }
}

export function completionsUrl(baseUrl: string) {
  const trimmed = baseUrl.replace(/\/$/, "")
  if (trimmed.endsWith("/chat/completions")) return trimmed
  if (/\/v\d+$/.test(trimmed)) return `${trimmed}/chat/completions`
  if (trimmed === "https://api.deepseek.com") return `${trimmed}/chat/completions`
  return `${trimmed}/v1/chat/completions`
}

export function embeddingsUrl(baseUrl: string) {
  const trimmed = baseUrl.replace(/\/$/, "")
  if (trimmed.endsWith("/embeddings")) return trimmed
  if (trimmed.endsWith("/v1")) return `${trimmed}/embeddings`
  return `${trimmed}/v1/embeddings`
}
