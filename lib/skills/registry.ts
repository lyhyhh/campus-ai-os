import { promises as fs } from "fs"
import path from "path"
import matter from "gray-matter"
import { findAccount, listAccounts } from "@/lib/auth/accounts"
import { exclusive, readJson, writeJson } from "@/lib/io"
import { builtinSeedPath, builtinSkillsDir, customSkillsDir, installedSkillsPath } from "@/lib/paths"
import { skillMatchScore } from "@/lib/skills/match"
import { getListing, listListings, removeListing, setListingPublished, upsertListing } from "@/lib/skills/market-db"
import type { DemoUser, SkillRecord, SkillSource, SkillSummary } from "@/lib/types"

export type SkillFile = SkillSummary & {
  body: string
  directory: string
}

const SLUG = /^[a-z0-9-]{2,64}$/
const GLOBAL_USER = "*"
const PREINSTALLED = new Set([
  "answering-policy",
  "building-checklist",
  "planning-study",
  "recommending-materials",
  "skill-creator",
  "warning-academic-risk",
])

export const DEFAULT_SKILL_MESSAGE = "默认技能始终启用，不能停用或移除。"

const SKILL_FILE_MAX_BYTES = 256 * 1024

export function isDefaultSkill(id: string) {
  return PREINSTALLED.has(id)
}

async function readSkillDir(directory: string, source: SkillSource): Promise<SkillFile | null> {
  const skillPath = path.join(directory, "SKILL.md")
  try {
    const raw = await fs.readFile(skillPath, "utf8")
    const parsed = matter(raw)
    const id = String(parsed.data.name ?? path.basename(directory))
    if (!SLUG.test(id)) return null
    return {
      id,
      title: String(parsed.data.title ?? parsed.data.name ?? id),
      description: String(parsed.data.description ?? ""),
      source,
      enabled: false,
      installed: false,
      body: parsed.content.trim(),
      directory,
    }
  } catch {
    return null
  }
}

async function listDirs(parent: string) {
  try {
    const entries = await fs.readdir(parent, { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory()).map((entry) => path.join(parent, entry.name))
  } catch {
    return []
  }
}

async function builtinSkillIds() {
  const ids = new Set<string>()
  for (const dir of await listDirs(builtinSkillsDir)) {
    ids.add(path.basename(dir))
    const skill = await readSkillDir(dir, "builtin")
    if (skill) ids.add(skill.id)
  }
  return ids
}

// 旧版 installed.json 没有 userId：自定义技能按 ownerId 归到本人，其余视为全局默认。
function normalizeRecords(records: SkillRecord[]) {
  let changed = false
  const seen = new Set<string>()
  const next: SkillRecord[] = []
  for (const record of records) {
    const userId = record.userId ?? record.ownerId ?? GLOBAL_USER
    if (record.userId !== userId) changed = true
    const key = `${userId} ${record.id}`
    if (seen.has(key)) {
      changed = true
      continue
    }
    seen.add(key)
    next.push({ ...record, userId })
  }
  return { records: next, changed }
}

async function readInstallations() {
  return normalizeRecords(await readJson<SkillRecord[]>(installedSkillsPath, [])).records
}

function isOwner(ownerId: string | undefined, viewer?: DemoUser) {
  return Boolean(viewer && ownerId && ownerId === viewer.userId)
}

function hasOwnInstall(records: SkillRecord[], viewer?: DemoUser) {
  return Boolean(viewer && records.some((item) => item.userId === viewer.userId))
}

function canRunSkill(source: SkillSource, ownerId: string | undefined, records: SkillRecord[], viewer?: DemoUser) {
  if (source === "builtin") return true
  if (!viewer) return false
  if (viewer.role === "admin") return true
  if (isOwner(ownerId, viewer)) return true
  return hasOwnInstall(records, viewer)
}

function canReadSkill(source: SkillSource, ownerId: string | undefined, records: SkillRecord[], published: boolean, viewer?: DemoUser) {
  if (!viewer) return false
  if (source === "builtin") return true
  if (viewer.role === "admin") return true
  if (isOwner(ownerId, viewer)) return true
  if (hasOwnInstall(records, viewer)) return true
  return published
}

type SkillState = { installed: boolean; enabled: boolean; locked?: boolean }

function viewerState(id: string, source: SkillSource, records: SkillRecord[], viewer?: DemoUser): SkillState {
  if (source === "builtin" && PREINSTALLED.has(id)) return { installed: true, enabled: true, locked: true }
  if (source === "builtin") {
    const record = records.find((item) => item.userId === viewer?.userId)
    return { installed: Boolean(record), enabled: record?.enabled ?? false }
  }
  const own = records.find((item) => item.userId === viewer?.userId)
  if (own) return { installed: true, enabled: own.enabled }
  return { installed: false, enabled: false }
}

function ownerOf(records: SkillRecord[]) {
  return records.find((item) => item.ownerId)?.ownerId
}

export async function loadAllSkills() {
  const installed = await readInstallations()
  const builtin = (await Promise.all((await listDirs(builtinSkillsDir)).map((dir) => readSkillDir(dir, "builtin")))).filter(
    (skill): skill is SkillFile => Boolean(skill),
  )
  const custom = (
    await Promise.all(
      (await listDirs(customSkillsDir)).map(async (dir) => {
        const record = installed.find((item) => item.id === path.basename(dir))
        return readSkillDir(dir, record?.source === "upload" ? "upload" : "created")
      }),
    )
  ).filter((skill): skill is SkillFile => Boolean(skill))
  const byId = new Map<string, SkillFile>()
  for (const skill of [...builtin, ...custom]) byId.set(skill.id, skill)
  return { installed, byId }
}

export async function ensureBuiltinSkills() {
  return exclusive(async () => {
    const { records, changed } = normalizeRecords(await readJson<SkillRecord[]>(installedSkillsPath, []))
    let dirty = changed
    try {
      await fs.access(builtinSeedPath)
    } catch {
      // First launch seeds the default campus skills. They stay force-enabled for everyone.
      const { byId } = await loadAllSkills()
      for (const skill of byId.values()) {
        if (skill.source !== "builtin" || !PREINSTALLED.has(skill.id)) continue
        if (records.some((item) => item.id === skill.id && item.userId === GLOBAL_USER)) continue
        records.push({ id: skill.id, source: "builtin", enabled: true, installedAt: new Date().toISOString(), userId: GLOBAL_USER })
        dirty = true
      }
      await fs.mkdir(path.dirname(builtinSeedPath), { recursive: true })
      await fs.writeFile(builtinSeedPath, "ok", "utf8")
    }
    if (dirty) await writeJson(installedSkillsPath, records)
  })
}

function summarizeSkill(skill: SkillFile, records: SkillRecord[], viewer?: DemoUser): SkillSummary {
  const source = records[0]?.source ?? skill.source
  const ownerId = ownerOf(records)
  const listing = getListing(skill.id)
  const state = viewerState(skill.id, source, records, viewer)
  const mine = isOwner(ownerId, viewer)
  const locked = Boolean(state.locked)
  const fromMarket = hasOwnInstall(records, viewer) && !mine && !locked
  return {
    id: skill.id,
    title: skill.title,
    description: skill.description,
    source,
    ...state,
    mine,
    fromMarket,
    published: Boolean(listing?.published),
    withdrawn: Boolean(fromMarket && source !== "builtin" && !listing?.published),
    publishedAt: listing?.publishedAt,
  }
}

export async function listSkills(viewer?: DemoUser) {
  await ensureBuiltinSkills()
  const { installed, byId } = await loadAllSkills()
  const summaries = [...byId.values()]
    .map((skill) => {
      const records = installed.filter((item) => item.id === skill.id)
      return { skill, records, summary: summarizeSkill(skill, records, viewer) }
    })
    .filter(({ skill, records, summary }) => {
      const source = records[0]?.source ?? skill.source
      const ownerId = ownerOf(records)
      return summary.locked || summary.mine || hasOwnInstall(records, viewer)
    })
    .map(({ summary }) => summary)
  return {
    installed: summaries.filter((skill) => skill.installed || skill.locked),
  }
}

export async function listMarket(viewer?: DemoUser) {
  await ensureBuiltinSkills()
  const { installed, byId } = await loadAllSkills()
  const accounts = await listAccounts()
  const names = new Map(accounts.map((account) => [account.userId, account.name]))
  const roles = new Map(accounts.map((account) => [account.userId, account.role]))
  const shared = listListings()
    .filter((listing) => listing.published)
    .map((listing) => {
      const skill = byId.get(listing.id)
      if (!skill) return null
      const records = installed.filter((item) => item.id === listing.id)
      const summary = summarizeSkill(skill, records, viewer)
      if (summary.source === "builtin") return null
      const isAdmin = roles.get(listing.ownerId) === "admin"
      return {
        ...summary,
        authorName: isAdmin ? "官方" : names.get(listing.ownerId) || "用户",
        publishedAt: listing.publishedAt,
        mine: listing.ownerId === viewer?.userId,
      }
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""))
  const official = [...byId.values()]
    .filter((skill) => skill.source === "builtin" && !PREINSTALLED.has(skill.id))
    .map((skill) => {
      const records = installed.filter((item) => item.id === skill.id)
      return { ...summarizeSkill(skill, records, viewer), authorName: "官方", publishedAt: "" }
    })
    .sort((a, b) => a.title.localeCompare(b.title, "zh-CN"))
  return { shared, official }
}

export async function readSkillDetail(id: string, viewer?: DemoUser) {
  const { byId, installed } = await loadAllSkills()
  const skill = byId.get(id)
  if (!skill) return null
  const records = installed.filter((item) => item.id === id)
  const source = records[0]?.source ?? skill.source
  const ownerId = ownerOf(records)
  const listing = getListing(id)
  if (!canReadSkill(source, ownerId, records, Boolean(listing?.published) || (source === "builtin" && !PREINSTALLED.has(id)), viewer)) return null
  const references = await readReferences(skill.directory)
  const account = ownerId ? await findAccount(ownerId) : null
  return {
    ...summarizeSkill(skill, records, viewer),
    body: skill.body,
    ownerId,
    authorName: source === "builtin" ? "官方" : account?.role === "admin" ? "官方" : account?.name || "用户",
    references,
  }
}

export async function skillReferenceBlock(directory: string) {
  const files = await readReferences(directory)
  if (!files.length) return ""
  return files.map((file) => `【参考 · ${file.name}】\n${file.content}`).join("\n\n")
}

async function readReferences(directory: string) {
  const dir = path.join(directory, "references")
  try {
    const names = await fs.readdir(dir)
    const files = await Promise.all(
      names
        .filter((name) => name.endsWith(".md"))
        .map(async (name) => ({
          name,
          content: await fs.readFile(path.join(dir, name), "utf8"),
        })),
    )
    return files
  } catch {
    return []
  }
}

export async function installSkill(id: string, viewer?: DemoUser) {
  return exclusive(async () => {
    if (!viewer) throw new Error("请先登录。")
    if (viewer.role === "visitor") throw new Error("访客仅可浏览和提问。")
    const { byId, installed } = await loadAllSkills()
    const skill = byId.get(id)
    if (!skill) throw new Error("技能不存在。")
    const records = installed.filter((item) => item.id === id)
    const source = records[0]?.source ?? skill.source
    if (source === "builtin" && PREINSTALLED.has(id)) return skill
    const ownerId = ownerOf(records)
    const listing = getListing(id)
    if (source !== "builtin" && ownerId !== viewer.userId && !listing?.published) throw new Error("这个技能没有上架。")
    if (records.some((item) => item.userId === viewer.userId)) return skill
    installed.push({
      id,
      source,
      enabled: true,
      installedAt: new Date().toISOString(),
      userId: viewer.userId,
      ...(source !== "builtin" ? { ownerId: ownerId ?? viewer.userId } : {}),
    })
    await writeJson(installedSkillsPath, installed)
    return skill
  })
}

export async function uninstallSkill(id: string, viewer?: DemoUser) {
  return exclusive(async () => {
    if (!viewer) throw new Error("请先登录。")
    const { byId, installed } = await loadAllSkills()
    const skill = byId.get(id)
    const records = installed.filter((item) => item.id === id)
    const source = records[0]?.source ?? skill?.source ?? "created"
    if (source === "builtin") {
      if (PREINSTALLED.has(id)) throw new Error(DEFAULT_SKILL_MESSAGE)
      const targets = new Set<string>()
      if (records.some((item) => item.userId === viewer.userId)) targets.add(viewer.userId)
      else if (viewer.role === "admin" && records.some((item) => item.userId === GLOBAL_USER)) targets.add(GLOBAL_USER)
      else throw new Error("请先安装这个技能。")
      await writeJson(
        installedSkillsPath,
        installed.filter((item) => item.id !== id || !targets.has(item.userId ?? GLOBAL_USER)),
      )
      return
    }
    const ownerId = ownerOf(records)
    if (isOwner(ownerId, viewer) || viewer.role === "admin") {
      await writeJson(
        installedSkillsPath,
        installed.filter((item) => item.id !== id),
      )
      removeListing(id)
      if (skill) await fs.rm(skill.directory, { recursive: true, force: true })
      return
    }
    if (!hasOwnInstall(records, viewer)) throw new Error("请先安装这个技能。")
    await writeJson(
      installedSkillsPath,
      installed.filter((item) => item.id !== id || item.userId !== viewer.userId),
    )
  })
}

export async function publishSkill(id: string, viewer: DemoUser) {
  if (viewer.role === "visitor") throw new Error("访客仅可浏览和提问。")
  return exclusive(async () => {
    const { byId, installed } = await loadAllSkills()
    const skill = byId.get(id)
    if (!skill) throw new Error("技能不存在。")
    const records = installed.filter((item) => item.id === id)
    const source = records[0]?.source ?? skill.source
    if (source === "builtin") throw new Error("内置技能不用发布。")
    const ownerId = ownerOf(records)
    if (!isOwner(ownerId, viewer)) throw new Error("只能发布自己的技能。")
    const listingSource = source === "upload" ? "upload" : "created"
    upsertListing({ id, ownerId: viewer.userId, source: listingSource, published: true, publishedAt: new Date().toISOString() })
    return { id, title: skill.title }
  })
}

export async function unpublishSkill(id: string, viewer: DemoUser) {
  if (viewer.role === "visitor") throw new Error("访客仅可浏览和提问。")
  return exclusive(async () => {
    const listing = getListing(id)
    if (!listing?.published) throw new Error("这个技能没有上架。")
    if (listing.ownerId !== viewer.userId && viewer.role !== "admin") throw new Error("只能下架自己发布的技能。")
    setListingPublished(id, false)
    return { id }
  })
}

export async function setSkillEnabled(id: string, enabled: boolean, viewer?: DemoUser) {
  return exclusive(async () => {
    if (!viewer) throw new Error("请先登录。")
    if (PREINSTALLED.has(id)) throw new Error(DEFAULT_SKILL_MESSAGE)
    const installed = await readInstallations()
    const records = installed.filter((item) => item.id === id)
    const own = records.find((item) => item.userId === viewer.userId)
    if (!own) {
      if (records.length && viewer.role === "admin") throw new Error("只能操作自己的技能。")
      throw new Error("请先安装这个技能。")
    }
    own.enabled = enabled
    await writeJson(installedSkillsPath, installed)
  })
}

export function draftSkill(input: { title?: string; oneLiner?: string; description?: string; instructions?: string }) {
  const title = (input.title || input.oneLiner || "自定义技能").trim().slice(0, 40)
  const oneLiner = (input.oneLiner || input.description || title).trim()
  const description =
    input.description?.trim() ||
    `${oneLiner}。触发说法：${oneLiner.slice(0, 24)}。不要用于：与该任务无关的闲聊、查询他人隐私、别人的成绩。`
  const instructions =
    input.instructions?.trim() ||
    [
      "## 输入",
      "用户给出的任务，以及已经检索到的资料片段或学生本人提交的学业信息。",
      "",
      "## 步骤",
      `1. 确认请求属于「${oneLiner}」。不属于时停止，并指出该用哪一类技能。`,
      "2. 先列出这次必须出现的字段。用户或资料没给的字段写「用户未提供」或「资料未写明」，不要用常识补上。",
      "3. 来自资料的事实保留原句，并在句末写【文件名】。来自用户本人陈述的事实注明「用户提供」。",
      "4. 成稿后逐项核对：有没有新增电话、日期、部门、处罚或批准状态。有则删掉。",
      "",
      "## 输出",
      "先给可直接使用的成稿，再单列「尚未确定」。没有依据的部分写「资料未覆盖」。",
      "",
      "## 失败",
      "找不到依据、用户要求查询他人隐私，或任务与技能无关时，拒绝执行并说明原因。",
    ].join("\n")
  return { title, description, instructions, markdown: renderSkill({ title, description, instructions }) }
}

export async function createSkill(input: { title: string; description: string; instructions: string }, ownerId?: string) {
  const drafted = draftSkill(input)
  return exclusive(async () => {
    const { byId, installed } = await loadAllSkills()
    const title = drafted.title.trim()
    const existing = [...byId.values()].find((skill) => {
      if (skill.title.trim() !== title) return false
      const record = installed.find((item) => item.id === skill.id)
      if (!record) return false
      if (skill.source === "builtin") return true
      return Boolean(ownerId) && record.ownerId === ownerId
    })
    if (existing) return { id: existing.id, title: existing.title, description: existing.description, instructions: drafted.instructions, markdown: drafted.markdown, already: true as const }
    const id = await unusedSlug(drafted.title, await builtinSkillIds())
    const directory = path.join(customSkillsDir, id)
    await fs.mkdir(path.join(directory, "references"), { recursive: true })
    await fs.writeFile(path.join(directory, "SKILL.md"), renderSkill({ ...drafted, id }), "utf8")
    await fs.writeFile(
      path.join(directory, "references", "output.md"),
      "# 输出\n\n先写结论，再列步骤或条目，并标明哪些内容来自资料、哪些是学生自己提交的信息。\n",
      "utf8",
    )
    installed.push({ id, source: "created", enabled: true, installedAt: new Date().toISOString(), ...(ownerId ? { ownerId, userId: ownerId } : {}) })
    await writeJson(installedSkillsPath, installed)
    return { id, ...drafted, already: false as const }
  })
}

export async function importSkillMarkdown(filename: string, buffer: Buffer, ownerId?: string) {
  const base = path.basename(filename || "")
  if (!base.toLowerCase().endsWith(".md")) throw new Error("只能上传 .md 文件。")
  if (buffer.byteLength > SKILL_FILE_MAX_BYTES) throw new Error("技能文件不能超过 256KB，请精简后重新上传。")
  if (buffer.includes(0)) throw new Error("请上传文本格式的 .md 文件。")
  const raw = buffer.toString("utf8").replace(/^\uFEFF/, "")
  const parsed = matter(raw)
  const title = String(parsed.data.title ?? parsed.data.name ?? (base.replace(/\.md$/i, "") || "导入的技能"))
  const description = String(parsed.data.description ?? "")
  if (!description.trim()) throw new Error("SKILL.md 的 YAML 头需要包含 description。")
  const wanted = String(parsed.data.name ?? title)
  return exclusive(async () => {
    const id = await unusedSlug(wanted, await builtinSkillIds())
    const directory = path.join(customSkillsDir, id)
    await fs.mkdir(path.join(directory, "references"), { recursive: true })
    const front = matter(raw)
    front.data.name = id
    if (!front.data.title) front.data.title = title
    await fs.writeFile(path.join(directory, "SKILL.md"), matter.stringify(front.content, front.data), "utf8")
    const installed = await readInstallations()
    if (!installed.some((item) => item.id === id)) {
      installed.push({ id, source: "upload", enabled: true, installedAt: new Date().toISOString(), ...(ownerId ? { ownerId, userId: ownerId } : {}) })
    }
    await writeJson(installedSkillsPath, installed)
    return { id, title: String(front.data.title), description: String(front.data.description ?? description) }
  })
}

export async function selectSkills(query: string, explicitIds: string[], viewer?: DemoUser) {
  const { installed, byId } = await loadAllSkills()
  const enabled = [...byId.values()]
    .map((skill) => {
      const records = installed.filter((item) => item.id === skill.id)
      const source = records[0]?.source ?? skill.source
      return { skill, source, ownerId: ownerOf(records), state: viewerState(skill.id, source, records, viewer) }
    })
    .filter((item) => item.state.installed && item.state.enabled && canRunSkill(item.source, item.ownerId, installed.filter((record) => record.id === item.skill.id), viewer))
    .map((item) => item.skill)
  if (explicitIds.length) {
    return explicitIds.map((id) => enabled.find((skill) => skill.id === id)).filter((item): item is SkillFile => Boolean(item))
  }
  return enabled
    .map((skill) => ({ skill, score: skillMatchScore(query, skill.description) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((item) => item.skill)
}

async function unusedSlug(title: string, reserved: Set<string>) {
  const stem = uniqueSlug(title)
  let id = stem
  let n = 2
  while (n < 40) {
    if (!reserved.has(id)) {
      try {
        await fs.access(path.join(customSkillsDir, id))
      } catch {
        return id
      }
    }
    const suffix = `-${n}`
    id = `${stem.slice(0, 64 - suffix.length)}${suffix}`
    n += 1
  }
  return `skill-${Date.now().toString(36)}`
}

function uniqueSlug(input: string) {
  const ascii = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48)
  const base = ascii.length >= 2 ? ascii : `skill-${Date.now().toString(36)}`
  return SLUG.test(base) ? base : `skill-${Date.now().toString(36)}`
}

function renderSkill(input: { id?: string; title: string; description: string; instructions: string }) {
  const id = input.id ?? "draft-skill"
  return `---
name: ${id}
title: ${JSON.stringify(input.title)}
description: ${JSON.stringify(input.description)}
---

# ${input.title}

${input.instructions.trim()}
`
}
