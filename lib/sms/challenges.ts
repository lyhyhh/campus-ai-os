import { createHash, randomBytes, randomInt, timingSafeEqual } from "crypto"
import { exclusive, readJson, writeJson } from "@/lib/io"
import { phoneChallengesPath } from "@/lib/paths"

const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000
const DAY = 24 * 60 * 60 * 1000
const CODE_TTL = 5 * 60 * 1000

type Challenge = {
  phone: string
  salt: string
  hash: string
  expiresAt: number
  sentAt: number[]
  attempts: number
}

type Store = {
  byUser: Record<string, Challenge>
  byPhone: Record<string, number[]>
}

function normalizeStore(raw: Store | Record<string, Challenge>): Store {
  if ("byUser" in raw || "byPhone" in raw) {
    const store = raw as Store
    return { byUser: store.byUser ?? {}, byPhone: store.byPhone ?? {} }
  }
  return { byUser: raw as Record<string, Challenge>, byPhone: {} }
}

function hashCode(salt: string, code: string) {
  return createHash("sha256").update(`${salt}:${code}`).digest("hex")
}

function same(left: string, right: string) {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function issueChallenge(userId: string, phone: string) {
  return exclusive(async () => {
    const store = normalizeStore(await readJson<Store | Record<string, Challenge>>(phoneChallengesPath, {}))
    const now = Date.now()
    const current = store.byUser[userId]
    const sentAt = (current?.sentAt ?? []).filter((stamp) => stamp > now - HOUR)
    if (sentAt.length >= 5) throw new Error("这一小时内发送次数已达上限。")
    const latest = sentAt[sentAt.length - 1] ?? 0
    if (now - latest < MINUTE) throw new Error("验证码刚刚发过，请 60 秒后再试。")
    const phoneSentAt = (store.byPhone[phone] ?? []).filter((stamp) => stamp > now - DAY)
    if (phoneSentAt.length >= 5) throw new Error("这个手机号今天的发送次数已达上限。")
    const code = randomInt(0, 1000000).toString().padStart(6, "0")
    const salt = randomBytes(16).toString("hex")
    store.byUser[userId] = {
      phone,
      salt,
      hash: hashCode(salt, code),
      expiresAt: now + CODE_TTL,
      sentAt: [...sentAt, now],
      attempts: 0,
    }
    store.byPhone[phone] = [...phoneSentAt, now]
    for (const key of Object.keys(store.byPhone)) {
      if (!store.byPhone[key].length) delete store.byPhone[key]
    }
    await writeJson(phoneChallengesPath, store)
    return code
  })
}

export async function undoLastSend(userId: string) {
  return exclusive(async () => {
    const store = normalizeStore(await readJson<Store | Record<string, Challenge>>(phoneChallengesPath, {}))
    const current = store.byUser[userId]
    if (!current) return
    current.sentAt = current.sentAt.slice(0, -1)
    current.hash = ""
    current.expiresAt = 0
    current.attempts = 0
    store.byUser[userId] = current
    const phoneSentAt = store.byPhone[current.phone]
    if (phoneSentAt?.length) store.byPhone[current.phone] = phoneSentAt.slice(0, -1)
    await writeJson(phoneChallengesPath, store)
  })
}

export async function takeChallenge(userId: string, phone: string, code: string) {
  return exclusive(async () => {
    const store = normalizeStore(await readJson<Store | Record<string, Challenge>>(phoneChallengesPath, {}))
    const current = store.byUser[userId]
    const fresh = Boolean(current && current.phone === phone && current.expiresAt > Date.now() && current.hash)
    if (!fresh || !current) {
      if (current && current.expiresAt <= Date.now()) delete store.byUser[userId]
      await writeJson(phoneChallengesPath, store)
      return false
    }
    current.attempts += 1
    const matched = same(current.hash, hashCode(current.salt, code))
    if (matched || current.attempts >= 5) delete store.byUser[userId]
    else store.byUser[userId] = current
    await writeJson(phoneChallengesPath, store)
    return matched
  })
}
