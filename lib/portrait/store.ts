import path from "path"
import { exclusive, readJson, writeJson } from "@/lib/io"
import { portraitsDir } from "@/lib/paths"
import { buildPortrait, emptyProfile, toRiskSummary } from "@/lib/portrait/engine"
import type { DemoUser, Profile, RiskSummary } from "@/lib/types"
import * as XLSX from "xlsx"

export async function readOwnProfile(user: DemoUser) {
  const profile = await readJson<Profile | null>(profilePath(user.userId), null)
  if (!profile) return null
  return { profile, portrait: buildPortrait(profile) }
}

export async function saveOwnProfile(user: DemoUser, profile: Profile) {
  const cleaned = sanitizeProfile(profile)
  if (!cleaned.name && !cleaned.studentNo && !cleaned.courses.length) {
    throw new Error("请至少填写姓名、学号或一门课程。")
  }
  await exclusive(() => writeJson(profilePath(user.userId), cleaned))
  return { profile: cleaned, portrait: buildPortrait(cleaned) }
}

export async function readRoster(user: DemoUser): Promise<RiskSummary[]> {
  const profiles = await readJson<Profile[]>(rosterPath(user.userId), [])
  return profiles.map(toRiskSummary)
}

export async function saveRoster(user: DemoUser, profiles: Profile[]) {
  if (user.role !== "teacher" && user.role !== "admin") throw new Error("只有教师可以导入学生名册。")
  const cleaned = profiles.map(sanitizeProfile).filter((profile) => profile.studentNo || profile.name)
  if (!cleaned.length) throw new Error("名册里没有可用的学生记录。")
  await exclusive(() => writeJson(rosterPath(user.userId), cleaned))
  return cleaned.map(toRiskSummary)
}

export function parseProfileTable(buffer: Buffer, fileName: string): Profile[] {
  const ext = fileName.split(".").pop()?.toLowerCase()
  if (ext === "json") {
    const parsed = JSON.parse(buffer.toString("utf8")) as unknown
    const rows = Array.isArray(parsed) ? parsed : [parsed]
    return rows.map((row) => profileFromRecord(row as Record<string, unknown>))
  }
  const book = XLSX.read(buffer, { type: "buffer" })
  const sheet = book.Sheets[book.SheetNames[0]]
  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" })
  const grouped = new Map<string, Profile>()
  for (const record of records) {
    const profile = profileFromRecord(record)
    const key = profile.studentNo || profile.name || crypto.randomUUID()
    const existing = grouped.get(key)
    if (!existing) grouped.set(key, profile)
    else existing.courses.push(...profile.courses)
  }
  return [...grouped.values()]
}

export function profileTemplateCsv() {
  return [
    "姓名,学号,专业,年级,绩点,已获学分,应获学分,出勤率,每周可用小时,目标,优势,薄弱点,课程,成绩,学分",
    "请填写,请填写,请填写,2023,2.6,80,160,0.92,12,通过本学期薄弱课程,按时完成作业,高数计算,高等数学,61,4",
    "请填写,请填写,请填写,2023,2.6,80,160,0.92,12,通过本学期薄弱课程,按时完成作业,高数计算,大学英语,74,3",
  ].join("\n")
}

function profilePath(userId: string) {
  return path.join(portraitsDir, `${userId}.json`)
}

function rosterPath(userId: string) {
  return path.join(portraitsDir, `roster-${userId}.json`)
}

function sanitizeProfile(input: Profile): Profile {
  const base = emptyProfile()
  return {
    ...base,
    name: text(input.name, 40),
    studentNo: text(input.studentNo, 32),
    major: text(input.major, 40),
    gradeYear: text(input.gradeYear, 20),
    gpa: numberOrNull(input.gpa, 0, 5),
    creditsEarned: numberOrNull(input.creditsEarned, 0, 400),
    creditsRequired: numberOrNull(input.creditsRequired, 0, 400),
    attendanceRate: attendanceOrNull(input.attendanceRate),
    weeklyHours: numberOrNull(input.weeklyHours, 0, 80),
    goal: text(input.goal, 200),
    strengths: text(input.strengths, 200),
    weaknesses: text(input.weaknesses, 200),
    courses: (input.courses ?? [])
      .map((course) => ({
        name: text(course.name, 40),
        score: numberOrNull(course.score, 0, 100) ?? 0,
        credit: numberOrNull(course.credit, 0, 20) ?? 1,
      }))
      .filter((course) => course.name),
    extra: sanitizeExtra(input.extra),
  }
}

function profileFromRecord(record: Record<string, unknown>): Profile {
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      if (record[key] !== undefined && record[key] !== "") return record[key]
    }
    return undefined
  }
  const courseName = text(pick("课程", "course", "课程名称"), 40)
  const courseScore = numberOrNull(pick("成绩", "score"), 0, 100)
  const courseCredit = numberOrNull(pick("学分", "credit"), 0, 20)
  const extra: Record<string, string> = {}
  for (const [key, value] of Object.entries(record)) {
    if (/电话|手机|身份证|phone|idcard/i.test(key)) continue
    if (["姓名", "学号", "专业", "年级", "绩点", "已获学分", "应获学分", "出勤率", "每周可用小时", "目标", "优势", "薄弱点", "课程", "成绩", "学分", "name", "studentNo", "major", "course", "score", "credit"].includes(key)) {
      continue
    }
    if (value !== undefined && value !== "") extra[key] = text(value, 80)
  }
  return sanitizeProfile({
    ...emptyProfile(),
    name: text(pick("姓名", "name"), 40),
    studentNo: text(pick("学号", "studentNo"), 32),
    major: text(pick("专业", "major"), 40),
    gradeYear: text(pick("年级", "gradeYear"), 20),
    gpa: numberOrNull(pick("绩点", "gpa"), 0, 5),
    creditsEarned: numberOrNull(pick("已获学分", "creditsEarned"), 0, 400),
    creditsRequired: numberOrNull(pick("应获学分", "creditsRequired"), 0, 400),
    attendanceRate: attendanceOrNull(pick("出勤率", "attendanceRate")),
    weeklyHours: numberOrNull(pick("每周可用小时", "weeklyHours"), 0, 80),
    goal: text(pick("目标", "goal"), 200),
    strengths: text(pick("优势", "strengths"), 200),
    weaknesses: text(pick("薄弱点", "weaknesses"), 200),
    courses: courseName && courseScore !== null ? [{ name: courseName, score: courseScore, credit: courseCredit ?? 1 }] : [],
    extra,
  })
}

function sanitizeExtra(extra: Record<string, string> | undefined) {
  const next: Record<string, string> = {}
  for (const [key, value] of Object.entries(extra ?? {})) {
    if (/电话|手机|身份证|phone|idcard/i.test(key)) continue
    next[text(key, 20)] = text(value, 80)
  }
  return next
}

function text(value: unknown, max: number) {
  return String(value ?? "").trim().slice(0, max)
}

function numberOrNull(value: unknown, min: number, max: number) {
  if (value === null || value === undefined || value === "") return null
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.min(max, Math.max(min, number))
}

function attendanceOrNull(value: unknown) {
  const number = numberOrNull(value, 0, 100)
  if (number === null) return null
  // 口径：大于 1 一律按百分数（92 → 0.92），小于等于 1 一律按小数（0.92 → 0.92，1 视为 100%）。
  return number > 1 ? number / 100 : number
}
