import { exclusive, readJson, writeJson } from "@/lib/io"
import { hashPassword, verifyPassword } from "@/lib/auth/password"
import { defaultPreferences, normalizePreferences } from "@/lib/auth/preferences"
import { USERS } from "@/lib/users"
import type { DemoUser, FontSizePreference, Role, ThemePreference } from "@/lib/types"
import { randomInt } from "crypto"
import path from "path"

export type Account = DemoUser & {
  username: string
  passwordHash: string
  tokenVersion: number
}

export type AccountPublic = DemoUser & { username: string }

const accountsPath = path.join(process.cwd(), "data", "accounts.json")
const dummyHash = hashPassword("not-a-real-account")
const roles = new Set<Role>(["student", "teacher", "visitor", "admin"])
const titles: Record<Role, string> = { student: "学生", teacher: "教师", visitor: "访客", admin: "管理员" }
const prefixes: Record<Role, string> = { student: "s", teacher: "t", visitor: "v", admin: "a" }
const passwordAlphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

const seeds: Array<Omit<Account, "passwordHash" | "tokenVersion"> & { password?: string }> = [
  { ...USERS.student, username: "20230018", password: process.env.SEED_STUDENT_PASSWORD },
  { ...USERS.teacher, username: "T1008", password: process.env.SEED_TEACHER_PASSWORD },
  { ...USERS.visitor, username: "guest", password: process.env.SEED_VISITOR_PASSWORD },
  { ...USERS.admin, username: "admin", password: process.env.SEED_ADMIN_PASSWORD },
]

function randomPassword() {
  let value = ""
  for (let index = 0; index < 16; index += 1) value += passwordAlphabet[randomInt(0, passwordAlphabet.length)]
  return value
}

export function publicUser(account: Account): DemoUser {
  return {
    role: account.role,
    userId: account.userId,
    name: account.name,
    title: account.title,
    phone: account.phone ?? "",
    bio: account.bio ?? "",
    preferences: normalizePreferences(account.preferences),
  }
}

export function toPublic(account: Account): AccountPublic {
  return { ...publicUser(account), username: account.username }
}

export async function ensureAccounts() {
  return exclusive(async () => persistIfNeeded(await readAccountsFile()))
}

export async function authenticate(username: string, password: string) {
  const accounts = await ensureAccounts()
  const account = accounts.find((item) => item.username === username)
  const matches = verifyPassword(password, account?.passwordHash ?? dummyHash)
  if (!account || !matches) return null
  return account
}

export async function findAccount(userId: string) {
  const accounts = await ensureAccounts()
  return accounts.find((item) => item.userId === userId) ?? null
}

export async function findAccountByLogin(login: string) {
  const name = login.trim()
  if (!name || name.length > 128 || /[\s<>"'\\]/.test(name)) return null
  const accounts = await ensureAccounts()
  const exact = accounts.find((item) => item.username === name)
  if (exact) return exact
  const local = name.includes("@") ? name.slice(0, name.indexOf("@")) : ""
  if (!local) return null
  return accounts.find((item) => item.username === local) ?? null
}

export async function listAccounts() {
  const accounts = await ensureAccounts()
  return accounts.map(toPublic)
}

export async function createAccount(input: { username: string; name: string; role: string; password: string }) {
  const username = input.username.trim()
  const name = input.name.trim()
  if (!/^[A-Za-z0-9._@-]{2,64}$/.test(username)) throw new Error("账号需为 2 到 64 位字母、数字或 . _ @ -。")
  if (!name || name.length > 40) throw new Error("请填写姓名，不超过 40 字。")
  if (!roles.has(input.role as Role)) throw new Error("身份不正确。")
  if (input.password.length < 8 || input.password.length > 72) throw new Error("密码至少 8 位。")
  const role = input.role as Role
  return exclusive(async () => {
    const accounts = await persistIfNeeded(await readAccountsFile())
    if (accounts.some((item) => item.username === username)) throw new Error("这个账号已经开通。")
    const account: Account = {
      role,
      userId: allocateUserId(role, username, new Set(accounts.map((item) => item.userId))),
      name,
      title: titles[role],
      username,
      passwordHash: hashPassword(input.password),
      tokenVersion: 0,
      phone: "",
      bio: "",
      preferences: defaultPreferences(),
    }
    accounts.push(account)
    await writeJson(accountsPath, accounts)
    return toPublic(account)
  })
}

const phonePattern = /^1[3-9]\d{9}$/

export async function updateOwnProfile(
  userId: string,
  patch: { name?: string; bio?: string; phone?: string; theme?: string; fontSize?: string; onboarded?: boolean },
) {
  const hasName = patch.name !== undefined
  const hasBio = patch.bio !== undefined
  const hasPhone = patch.phone !== undefined
  const hasTheme = patch.theme !== undefined
  const hasFont = patch.fontSize !== undefined
  const hasOnboarded = patch.onboarded !== undefined
  if (!hasName && !hasBio && !hasPhone && !hasTheme && !hasFont && !hasOnboarded) throw new Error("没有要保存的内容。")
  const name = patch.name?.trim()
  if (hasName && (!name || name.length > 40)) throw new Error("姓名需要 1 到 40 个字。")
  const bio = patch.bio?.trim() ?? ""
  if (hasBio && bio.length > 80) throw new Error("简介不超过 80 字。")
  const phone = patch.phone?.replace(/\s+/g, "") ?? ""
  if (hasPhone && phone && !phonePattern.test(phone)) throw new Error("请填写 11 位中国大陆手机号，或留空解除绑定。")
  if (hasTheme && patch.theme !== "light" && patch.theme !== "dark") throw new Error("主题不正确。")
  if (hasFont && patch.fontSize !== "sm" && patch.fontSize !== "md" && patch.fontSize !== "lg") throw new Error("字号不正确。")
  if (hasOnboarded && typeof patch.onboarded !== "boolean") throw new Error("新手指引状态不正确。")
  return exclusive(async () => {
    const accounts = await persistIfNeeded(await readAccountsFile())
    const account = accounts.find((item) => item.userId === userId)
    if (!account) throw new Error("找不到这个账号。")
    if (hasName && name) account.name = name
    if (hasBio) account.bio = bio
    if (hasPhone) account.phone = phone
    account.preferences = normalizePreferences({
      ...defaultPreferences(),
      ...account.preferences,
      ...(hasTheme ? { theme: patch.theme as ThemePreference } : {}),
      ...(hasFont ? { fontSize: patch.fontSize as FontSizePreference } : {}),
      ...(hasOnboarded ? { onboarded: patch.onboarded } : {}),
    })
    await writeJson(accountsPath, accounts)
    return publicUser(account)
  })
}

export async function resetPassword(userId: string, password: string) {
  if (password.length < 8 || password.length > 72) throw new Error("密码至少 8 位。")
  return exclusive(async () => {
    const accounts = await persistIfNeeded(await readAccountsFile())
    const account = accounts.find((item) => item.userId === userId)
    if (!account) throw new Error("找不到这个账号。")
    account.passwordHash = hashPassword(password)
    account.tokenVersion = (account.tokenVersion ?? 0) + 1
    await writeJson(accountsPath, accounts)
    return toPublic(account)
  })
}

async function readAccountsFile() {
  const accounts = await readJson<Account[] | null>(accountsPath, null)
  return accounts?.map((account) => ({ ...account, tokenVersion: account.tokenVersion ?? 0 })) ?? null
}

async function persistIfNeeded(existing: Account[] | null) {
  if (existing) return existing
  const accounts: Account[] = []
  const generated: Array<{ username: string; password: string }> = []
  for (const seed of seeds) {
    const { password, ...account } = seed
    const initial = password || randomPassword()
    if (!password) generated.push({ username: seed.username, password: initial })
    accounts.push({ ...account, tokenVersion: 0, passwordHash: hashPassword(initial) })
  }
  await writeJson(accountsPath, accounts)
  for (const item of generated) {
    console.log("============================================================")
    console.log(`[auth] 首次启动，已为账号 ${item.username} 生成随机初始密码：${item.password}`)
    console.log("[auth] 此密码仅显示这一次，请立即登录并在设置中修改。")
    console.log("============================================================")
  }
  return accounts
}

function allocateUserId(role: Role, username: string, taken: Set<string>) {
  const safe = username.replace(/[^A-Za-z0-9]/g, "").slice(0, 24) || "user"
  let id = `${prefixes[role]}-${safe}`
  let n = 2
  while (taken.has(id)) {
    id = `${prefixes[role]}-${safe}-${n}`
    n += 1
  }
  return id
}
