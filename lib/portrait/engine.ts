import type { DnaGraph, Portrait, Profile, RiskSummary } from "@/lib/types"

const THRESHOLD =
  "这是本助手写死的临时估算，不是从广州华商学院学籍、学业预警或处分文件里读出来的，不能当作预警、处分或评优依据。估算线：任一课程低于 60 分，或绩点低于 2.0，或出勤率低于 80%，记为高；否则绩点低于 2.5，或出勤率低于 90%，或每周可用学习时间少于 6 小时，记为中；课程、绩点和出勤都空着，记为依据不足；其余记为低。没有实训课成绩时，实践能力按知识基础的 92% 估算；填写了学习目标会给发展潜力加分。已导入资料里的正式规定另行引用，不能替换这里的估算。"

export function emptyProfile(): Profile {
  return {
    name: "",
    studentNo: "",
    major: "",
    gradeYear: "",
    gpa: null,
    creditsEarned: null,
    creditsRequired: null,
    attendanceRate: null,
    weeklyHours: null,
    goal: "",
    strengths: "",
    weaknesses: "",
    courses: [],
    extra: {},
  }
}

export function buildPortrait(profile: Profile): Portrait {
  const missing: string[] = []
  if (!profile.courses.length) missing.push("课程成绩")
  if (profile.gpa === null) missing.push("绩点")
  if (profile.attendanceRate === null) missing.push("出勤率")
  if (!profile.goal) missing.push("学习目标")

  const knowledge = courseAverage(profile)
  const practice = practiceAverage(profile) ?? (knowledge === null ? null : Math.round(knowledge * 0.92))
  const effort = effortScore(profile)
  const potential = potentialScore(profile, knowledge)
  const failed = profile.courses.filter((course) => course.score < 60)
  const reasons: string[] = []
  let risk: Portrait["risk"] = "低"

  if (!profile.courses.length && profile.gpa === null && profile.attendanceRate === null) {
    risk = "依据不足"
    reasons.push("还没有课程成绩、绩点或出勤，无法判断风险。")
  } else {
    if (failed.length) reasons.push(`${failed.map((course) => course.name).join("、")}低于 60 分。`)
    if (profile.gpa !== null && profile.gpa < 2) reasons.push(`绩点 ${profile.gpa} 低于 2.0。`)
    if (profile.attendanceRate !== null && profile.attendanceRate < 0.8) {
      reasons.push(`出勤率 ${Math.round(profile.attendanceRate * 100)}% 低于 80%。`)
    }
    if (reasons.length) risk = "高"
    else {
      if (profile.gpa !== null && profile.gpa < 2.5) reasons.push(`绩点 ${profile.gpa} 低于 2.5。`)
      if (profile.attendanceRate !== null && profile.attendanceRate < 0.9) {
        reasons.push(`出勤率 ${Math.round(profile.attendanceRate * 100)}% 低于 90%。`)
      }
      if (profile.weeklyHours !== null && profile.weeklyHours < 6) reasons.push(`每周可用学习时间只有 ${profile.weeklyHours} 小时。`)
      risk = reasons.length ? "中" : "低"
      if (!reasons.length) reasons.push("已填的成绩和出勤没有触及估算线。")
    }
  }

  const weakest = [...profile.courses].sort((a, b) => a.score - b.score).slice(0, 3)
  const hours = profile.weeklyHours !== null ? Math.max(2, Math.round(profile.weeklyHours / 2)) : 4
  const plan = weakest.length
    ? [1, 2, 3, 4].map((week) => {
        const course = weakest[(week - 1) % weakest.length]
        return {
          week,
          focus: course.name,
          actions: [
            `本周把 ${hours} 小时放在《${course.name}》，当前成绩 ${course.score} 分。`,
            "先重做错题，再各自用自己的话复述三个关键概念。",
            profile.weaknesses ? `针对自述薄弱点「${profile.weaknesses}」留一次复盘。` : "周末用 30 分钟记下仍然不稳的知识点。",
          ],
        }
      })
    : []

  return {
    radar: [
      { label: "知识基础", score: knowledge },
      { label: "实践能力", score: practice },
      { label: "学习投入", score: effort },
      { label: "发展潜力", score: potential },
    ],
    risk,
    riskReasons: reasons,
    thresholdNote: THRESHOLD,
    plan,
    planNote: plan.length
      ? "学习计划只依据你提交的课程和可用时间。学校培养方案尚未导入时，不引用校规。"
      : "请先补充课程成绩。目前依据不足，不能生成按周计划。",
    missing,
    dna: buildDna(profile, knowledge, practice, effort, potential),
  }
}

function buildDna(profile: Profile, knowledge: number | null, practice: number | null, effort: number | null, potential: number | null): DnaGraph {
  const strands = [
    { id: "knowledge", label: "知识基础", score: knowledge },
    { id: "practice", label: "实践能力", score: practice },
    { id: "effort", label: "学习投入", score: effort },
    { id: "potential", label: "发展潜力", score: potential },
  ]
  const nodes: DnaGraph["nodes"] = [
    { id: "core", label: profile.name || "学业DNA", score: null, group: "core" },
    ...strands.map((item) => ({ ...item, group: "strand" as const })),
  ]
  const links: DnaGraph["links"] = strands.map((item) => ({ from: "core", to: item.id }))
  profile.courses.slice(0, 12).forEach((course, index) => {
    const id = `course-${index}`
    nodes.push({ id, label: course.name, score: course.score, group: "course" })
    links.push({ from: "knowledge", to: id })
  })
  if (profile.goal) {
    nodes.push({ id: "goal", label: profile.goal.slice(0, 18), score: null, group: "goal" })
    links.push({ from: "potential", to: "goal" })
  }
  return { nodes, links }
}

export function toRiskSummary(profile: Profile): RiskSummary {
  const portrait = buildPortrait(profile)
  return {
    name: profile.name || "未命名",
    studentNo: profile.studentNo,
    major: profile.major,
    risk: portrait.risk,
    riskReasons: portrait.riskReasons,
  }
}

function courseAverage(profile: Profile) {
  if (profile.courses.length) {
    const credit = profile.courses.reduce((sum, course) => sum + (course.credit || 1), 0)
    const total = profile.courses.reduce((sum, course) => sum + course.score * (course.credit || 1), 0)
    return Math.round(total / credit)
  }
  if (profile.gpa === null) return null
  const scale = profile.gpa > 4 ? 5 : 4
  return Math.max(0, Math.min(100, Math.round((profile.gpa / scale) * 100)))
}

function practiceAverage(profile: Profile) {
  const courses = profile.courses.filter((course) => /实训|实验|实践|课程设计/.test(course.name))
  if (!courses.length) return null
  return Math.round(courses.reduce((sum, course) => sum + course.score, 0) / courses.length)
}

function effortScore(profile: Profile) {
  if (profile.attendanceRate === null && profile.weeklyHours === null) return null
  const attendance = profile.attendanceRate === null ? 0.75 : profile.attendanceRate
  const hours = profile.weeklyHours === null ? 8 : profile.weeklyHours
  return Math.round(attendance * 100 * 0.65 + Math.min(hours / 16, 1) * 100 * 0.35)
}

function potentialScore(profile: Profile, knowledge: number | null) {
  if (knowledge === null && !profile.goal && !profile.strengths) return null
  let score = knowledge === null ? 60 : Math.round(knowledge * 0.7 + 20)
  if (profile.goal) score += 8
  if (profile.strengths) score += 6
  if (profile.courses.some((course) => course.score < 60)) score -= 12
  return Math.max(0, Math.min(100, score))
}

export function portraitMarkdown(profile: Profile, portrait: Portrait) {
  const radar = portrait.radar
    .map((item) => `- ${item.label}：${item.score === null ? "未填" : item.score}`)
    .join("\n")
  const plan = portrait.plan.length
    ? portrait.plan
        .map((week) => `第 ${week.week} 周《${week.focus}》\n${week.actions.map((action) => `- ${action}`).join("\n")}`)
        .join("\n\n")
    : portrait.planNote
  return [`学业风险估算：${portrait.risk}（不能当作学校预警或处分）`, ...portrait.riskReasons.map((reason) => `- ${reason}`), "", radar, "", plan, "", portrait.thresholdNote].join(
    "\n",
  )
}
