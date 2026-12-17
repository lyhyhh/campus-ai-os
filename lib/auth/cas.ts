const DEFAULT_BASE = "https://cas.hsej.net"

export function casForgotUrl() {
  return process.env.CAS_FORGOT_URL?.trim() || `${DEFAULT_BASE}/account/forgot`
}

export function originFrom(request: Request) {
  const configured = process.env.APP_ORIGIN?.trim()
  if (configured) return configured.replace(/\/$/, "")
  const url = new URL(request.url)
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim()
  if (/^[A-Za-z0-9.-]+(?::\d+)?$/.test(host) && !host.startsWith("0.0.0.0")) {
    const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
    const proto = forwarded === "https" || forwarded === "http" ? forwarded : url.protocol.replace(":", "")
    return `${proto}://${host}`
  }
  if (url.hostname === "0.0.0.0" || url.hostname === "::") {
    return `${url.protocol}//127.0.0.1${url.port ? `:${url.port}` : ""}`
  }
  return url.origin
}

export function appOrigin(fallback: string) {
  return (process.env.APP_ORIGIN?.trim() || fallback).replace(/\/$/, "")
}

export function serviceCallback(origin: string) {
  return `${appOrigin(origin)}/api/session/cas`
}

export function casLoginUrl(service: string) {
  const base = (process.env.CAS_BASE_URL?.trim() || DEFAULT_BASE).replace(/\/$/, "")
  const loginPath = process.env.CAS_LOGIN_PATH?.trim() || "/login"
  return `${base}${loginPath.startsWith("/") ? loginPath : `/${loginPath}`}?service=${encodeURIComponent(service)}`
}

export function loginErrorMessage(code?: string) {
  if (code === "cas") {
    return "学校统一身份认证没有通过。请确认信息化中心已把本系统回调地址加入白名单，或改用管理员开通的账号登录。"
  }
  if (code === "unprovisioned") {
    return "这个统一身份账号还没有开通。本系统不开放注册，请联系管理员开通后再用华商E家登录。"
  }
  return ""
}

export async function validateCasTicket(ticket: string, service: string) {
  if (!ticket || ticket.length > 512 || /\s/.test(ticket)) return { ok: false as const, reason: "票据无效。" }
  const base = (process.env.CAS_BASE_URL?.trim() || DEFAULT_BASE).replace(/\/$/, "")
  const primary = process.env.CAS_VALIDATE_PATH?.trim() || "/p3/serviceValidate"
  const paths = primary === "/serviceValidate" ? [primary] : [primary, "/serviceValidate"]
  let reason = "学校认证没有返回用户名。"
  for (const validatePath of paths) {
    const endpoint = `${base}${validatePath.startsWith("/") ? validatePath : `/${validatePath}`}?service=${encodeURIComponent(service)}&ticket=${encodeURIComponent(ticket)}`
    const response = await fetch(endpoint, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/xml, text/xml, */*" },
    })
    const xml = await response.text()
    const user = xml.match(/<(?:cas:)?user>([^<]+)<\/(?:cas:)?user>/i)?.[1]
    if (user) {
      const username = decodeXml(user)
      if (!username || username.length > 128 || /[\s<>"'\\]/.test(username)) return { ok: false as const, reason: "认证用户名无法识别。" }
      return { ok: true as const, username }
    }
    const failure = xml.match(/<(?:cas:)?authenticationFailure[^>]*>([\s\S]*?)<\/(?:cas:)?authenticationFailure>/i)?.[1]
    reason = failure?.replace(/<[^>]+>/g, "").trim() || `认证服务返回 ${response.status}`
  }
  return { ok: false as const, reason }
}

function decodeXml(value: string) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim()
}
