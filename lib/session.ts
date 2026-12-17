import { cookies } from "next/headers"
import { findAccount, publicUser } from "@/lib/auth/accounts"
import { appearanceValue } from "@/lib/auth/preferences"
import { readSessionPayload, signSession } from "@/lib/auth/token"
import type { DemoUser } from "@/lib/types"

const COOKIE = "campus_session"

const APPEARANCE = "campus_appearance"

const secureCookies = (process.env.APP_ORIGIN ?? "").startsWith("https://")

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 7,
  secure: secureCookies,
}

const appearanceOptions = {
  httpOnly: false,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
  secure: secureCookies,
}

export async function readSession(): Promise<DemoUser | null> {
  const jar = await cookies()
  const payload = readSessionPayload(jar.get(COOKIE)?.value)
  if (!payload) return null
  const account = await findAccount(payload.userId)
  if (!account || (account.tokenVersion ?? 0) !== payload.tv) return null
  return publicUser(account)
}

async function sessionToken(user: DemoUser) {
  const account = await findAccount(user.userId)
  return signSession(user.userId, account?.tokenVersion ?? 0)
}

export async function writeSession(user: DemoUser) {
  const jar = await cookies()
  jar.set(COOKIE, await sessionToken(user), cookieOptions)
  jar.set(APPEARANCE, appearanceValue(user.preferences), appearanceOptions)
}

export async function attachSession<T extends { cookies: { set: (name: string, value: string, options: typeof cookieOptions | typeof appearanceOptions) => void } }>(
  response: T,
  user: DemoUser,
) {
  response.cookies.set(COOKIE, await sessionToken(user), cookieOptions)
  response.cookies.set(APPEARANCE, appearanceValue(user.preferences), appearanceOptions)
  return response
}

export async function clearSession() {
  const jar = await cookies()
  jar.set(COOKIE, "", { ...cookieOptions, maxAge: 0 })
}
