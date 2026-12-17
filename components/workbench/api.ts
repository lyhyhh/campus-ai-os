let onUnauthorized: (() => void) | null = null

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler
}

export function notifyUnauthorized() {
  onUnauthorized?.()
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }
  const response = await fetch(url, { ...init, headers })
  const data = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (response.status === 401) onUnauthorized?.()
  if (!response.ok) throw new Error(data.error || "请求没有完成")
  return data
}

export function routeLabel(route?: string) {
  if (route === "cloud") return "云端协同"
  if (route === "campus-local") return "校园本地模型"
  if (route === "local-only") return "仅本地原文"
  if (route === "blocked") return "已拦截"
  if (route === "refused") return "缺少依据"
  if (route === "unconfigured") return "未配置模型"
  if (route === "skill") return "已写入技能"
  return "本地处理"
}
