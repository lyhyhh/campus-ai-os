import { createHmac, randomBytes, timingSafeEqual } from "crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs"
import path from "path"

const SESSION_MS = 7 * 24 * 60 * 60 * 1000

function secret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET
  const file = path.join(process.cwd(), "data", "auth-secret")
  if (existsSync(file)) return readFileSync(file, "utf8").trim()
  mkdirSync(path.dirname(file), { recursive: true })
  const value = randomBytes(32).toString("hex")
  try {
    writeFileSync(file, value, { encoding: "utf8", flag: "wx" })
    return value
  } catch {
    return readFileSync(file, "utf8").trim()
  }
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url")
}

export function signSession(userId: string, tokenVersion = 0) {
  const payload = Buffer.from(JSON.stringify({ userId, tv: tokenVersion, exp: Date.now() + SESSION_MS })).toString("base64url")
  return `${payload}.${sign(payload)}`
}

export function readSessionPayload(token?: string | null): { userId: string; tv: number } | null {
  if (!token) return null
  const [payload, signature] = token.split(".")
  if (!payload || !signature) return null
  const expected = sign(payload)
  const actualBuf = Buffer.from(signature)
  const expectedBuf = Buffer.from(expected)
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { userId?: string; tv?: number; exp?: number }
    if (!data.userId || !data.exp || data.exp < Date.now()) return null
    return { userId: data.userId, tv: typeof data.tv === "number" ? data.tv : 0 }
  } catch {
    return null
  }
}

export function readSessionUserId(token?: string | null) {
  return readSessionPayload(token)?.userId ?? null
}
