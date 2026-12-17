"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { DnaGraphView } from "@/components/workbench/dna-graph"
import { Radar } from "@/components/workbench/radar"
import { api } from "@/components/workbench/api"
import { portraitMarkdown } from "@/lib/portrait/engine"
import type { DemoUser, Portrait, Profile, RiskSummary } from "@/lib/types"

const blank: Profile = {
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
  courses: [{ name: "", score: 0, credit: 1 }],
  extra: {},
}

export function PortraitView({ user }: { user: DemoUser }) {
  const [profile, setProfile] = useState<Profile>(blank)
  const [portrait, setPortrait] = useState<Portrait | null>(null)
  const [roster, setRoster] = useState<RiskSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  async function reload() {
    setLoading(true)
    try {
      const data = await api<{ profile: Profile | null; portrait: Portrait | null; roster: RiskSummary[] }>("/api/portrait")
      if (data.profile) setProfile({ ...blank, ...data.profile, courses: data.profile.courses.length ? data.profile.courses : blank.courses })
      setPortrait(data.portrait)
      setRoster(data.roster)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "学业信息没有载入")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    api<{ profile: Profile | null; portrait: Portrait | null; roster: RiskSummary[] }>("/api/portrait")
      .then((data) => {
        if (cancelled) return
        if (data.profile) setProfile({ ...blank, ...data.profile, courses: data.profile.courses.length ? data.profile.courses : blank.courses })
        setPortrait(data.portrait)
        setRoster(data.roster)
      })
      .catch((error) => {
        if (!cancelled) toast.error(error instanceof Error ? error.message : "学业信息没有载入")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user.userId])

  function validate() {
    const next: Record<string, string> = {}
    const range = (key: string, value: number | null, min: number, max: number, message: string) => {
      if (value === null) return
      if (!Number.isFinite(value)) next[key] = "请填写数字。"
      else if (value < min || value > max) next[key] = message
    }
    range("gpa", profile.gpa, 0, 5, "绩点要在 0 到 5 之间。")
    range("attendanceRate", profile.attendanceRate, 0, 100, "出勤率要在 0 到 100 之间；0-1 按小数、大于 1 按百分数理解。")
    range("weeklyHours", profile.weeklyHours, 0, 80, "每周可用小时要在 0 到 80 之间。")
    range("creditsEarned", profile.creditsEarned, 0, 400, "已获学分要在 0 到 400 之间。")
    profile.courses.forEach((course, index) => {
      if (!course.name.trim()) return
      if (!Number.isFinite(course.score) || course.score < 0 || course.score > 100) next[`course-${index}`] = `第 ${index + 1} 门课的成绩要在 0 到 100 之间。`
      else if (!Number.isFinite(course.credit) || course.credit < 0 || course.credit > 20) next[`course-${index}`] = `第 ${index + 1} 门课的学分要在 0 到 20 之间。`
    })
    return next
  }

  async function save() {
    const next = validate()
    setErrors(next)
    if (Object.keys(next).length) {
      toast.error("请先修正表单里标红的填写错误。")
      return
    }
    setSaving(true)
    try {
      const data = await api<{ portrait: Portrait }>("/api/portrait", {
        method: "POST",
        body: JSON.stringify({
          ...profile,
          courses: profile.courses.filter((course) => course.name.trim()),
        }),
      })
      setPortrait(data.portrait)
      toast.success("已根据你提交的信息生成画像")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败")
    } finally {
      setSaving(false)
    }
  }

  async function upload(file: File, target: "self" | "roster") {
    if (uploading) return
    setUploading(true)
    const form = new FormData()
    form.set("file", file)
    form.set("target", target)
    try {
      const data = await api<{ portrait?: Portrait; roster?: RiskSummary[] }>("/api/portrait", { method: "POST", body: form })
      if (data.portrait) setPortrait(data.portrait)
      if (data.roster) setRoster(data.roster)
      toast.success(target === "roster" ? "多份记录的估算摘要已更新" : "已导入学业信息")
      await reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导入失败")
    } finally {
      setUploading(false)
    }
  }

  function downloadPlan() {
    if (!portrait) return
    const blob = new Blob([portraitMarkdown(profile, portrait)], { type: "text/markdown;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "学业四周计划.md"
    anchor.click()
    URL.revokeObjectURL(url)
  }

  function clearError(key: string) {
    setErrors((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
      <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section>
          <p className="text-xs tracking-[0.16em] text-zinc-500">学业</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">学业 DNA 图谱</h1>
          <p className="mt-2 text-sm leading-6 text-zinc-600">图谱只根据你提交的课程、出勤和目标生成。四条链是知识基础、实践能力、学习投入和发展潜力，课程会连到知识基础。鼠标悬停在节点上可以看到每个数值的含义。</p>
          <p className="mt-2 text-sm leading-6 text-zinc-600">
            等级是估算，不是学业预警。60 分、绩点 2.0 和 2.5、出勤 80% 和 90%、每周 6 小时都是本助手临时写死的，不是广州华商学院文件里的规定，不能用于预警、处分或评优。
          </p>
          {loading ? <p className="mt-4 text-sm text-zinc-500">正在读取已提交的信息…</p> : null}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="姓名" value={profile.name} onChange={(name) => setProfile({ ...profile, name })} />
            <Field label="学号" value={profile.studentNo} onChange={(studentNo) => setProfile({ ...profile, studentNo })} />
            <Field label="专业" value={profile.major} onChange={(major) => setProfile({ ...profile, major })} />
            <Field label="年级" value={profile.gradeYear} onChange={(gradeYear) => setProfile({ ...profile, gradeYear })} />
            <Field
              label="绩点（0-5；大于 4 按 5 分制折算）"
              placeholder="如 3.2 或 4.3"
              value={profile.gpa ?? ""}
              error={errors.gpa}
              onChange={(gpa) => {
                clearError("gpa")
                setProfile({ ...profile, gpa: gpa === "" ? null : Number(gpa) })
              }}
            />
            <Field
              label="出勤率（0-1 按小数，大于 1 按百分数）"
              placeholder="如 0.92 或 92，都表示 92%"
              value={profile.attendanceRate ?? ""}
              error={errors.attendanceRate}
              onChange={(attendanceRate) => {
                clearError("attendanceRate")
                setProfile({ ...profile, attendanceRate: attendanceRate === "" ? null : Number(attendanceRate) })
              }}
            />
            <Field
              label="每周可用小时"
              placeholder="如 12，可以填 0"
              value={profile.weeklyHours ?? ""}
              error={errors.weeklyHours}
              onChange={(weeklyHours) => {
                clearError("weeklyHours")
                setProfile({ ...profile, weeklyHours: weeklyHours === "" ? null : Number(weeklyHours) })
              }}
            />
            <Field
              label="已获学分"
              value={profile.creditsEarned ?? ""}
              error={errors.creditsEarned}
              onChange={(creditsEarned) => {
                clearError("creditsEarned")
                setProfile({ ...profile, creditsEarned: creditsEarned === "" ? null : Number(creditsEarned) })
              }}
            />
          </div>
          <label className="mt-3 block text-xs text-zinc-500">
            学习目标
            <Textarea className="mt-1" value={profile.goal} onChange={(event) => setProfile({ ...profile, goal: event.target.value })} />
          </label>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-zinc-500">
              优势
              <Input className="mt-1" value={profile.strengths} onChange={(event) => setProfile({ ...profile, strengths: event.target.value })} />
            </label>
            <label className="text-xs text-zinc-500">
              薄弱点
              <Input className="mt-1" value={profile.weaknesses} onChange={(event) => setProfile({ ...profile, weaknesses: event.target.value })} />
            </label>
          </div>
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">课程成绩</h2>
              <Button variant="outline" size="sm" onClick={() => setProfile({ ...profile, courses: [...profile.courses, { name: "", score: 0, credit: 1 }] })}>
                加一门
              </Button>
            </div>
            {profile.courses.map((course, index) => (
              <div key={index}>
                <div className="grid grid-cols-[1.4fr_0.6fr_0.6fr] gap-2">
                  <Input placeholder="课程" value={course.name} onChange={(event) => updateCourse(index, { name: event.target.value })} />
                  <Input
                    placeholder="成绩"
                    value={course.score || ""}
                    onChange={(event) => {
                      clearError(`course-${index}`)
                      updateCourse(index, { score: Number(event.target.value) })
                    }}
                  />
                  <Input
                    placeholder="学分"
                    value={course.credit || ""}
                    onChange={(event) => {
                      clearError(`course-${index}`)
                      updateCourse(index, { credit: Number(event.target.value) })
                    }}
                  />
                </div>
                {errors[`course-${index}`] ? <p className="mt-1 text-xs text-red-600">{errors[`course-${index}`]}</p> : null}
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={saving || uploading} onClick={() => void save()}>
              {saving ? "正在生成…" : "生成图谱"}
            </Button>
            <a className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm" href="/api/portrait?template=1">
              下载表格模板
            </a>
            <label
              className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-sm ${uploading ? "pointer-events-none opacity-50" : "cursor-pointer"}`}
              aria-disabled={uploading}
            >
              {uploading ? "正在导入…" : "导入我的表格"}
              <input className="hidden" type="file" accept=".json,.csv,.xlsx" disabled={uploading} onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ""
                if (file) void upload(file, "self")
              }} />
            </label>
            <label
              className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-sm ${uploading ? "pointer-events-none opacity-50" : "cursor-pointer"}`}
              aria-disabled={uploading}
            >
              {uploading ? "正在导入…" : "导入多份记录"}
              <input className="hidden" type="file" accept=".json,.csv,.xlsx" disabled={uploading} onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ""
                if (file) void upload(file, "roster")
              }} />
            </label>
          </div>
          {saving ? <p className="mt-2 text-sm text-zinc-500">正在生成画像，请稍候…</p> : null}
        </section>
        <aside className="space-y-4">
          {portrait ? (
            <div className={`rounded-2xl border bg-white p-4 ${saving ? "opacity-60" : ""}`}>
              <div className="flex items-center justify-between">
                <h2 className="font-medium">当前图谱</h2>
                <Badge variant={portrait.risk === "高" ? "destructive" : "outline"}>估算：{portrait.risk}</Badge>
              </div>
              <DnaGraphView dna={portrait.dna} />
              <Radar items={portrait.radar} />
              <ul className="space-y-1 text-sm text-zinc-700">
                {portrait.riskReasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-5 text-zinc-500">{portrait.thresholdNote}</p>
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium">四周计划</h3>
                  {portrait.plan.length ? (
                    <Button variant="outline" size="sm" disabled={saving} onClick={downloadPlan}>
                      下载计划
                    </Button>
                  ) : null}
                </div>
                {portrait.plan.map((week) => (
                  <div key={week.week}>
                    <h3 className="text-sm font-medium">第 {week.week} 周 · {week.focus}</h3>
                    <ul className="mt-1 text-xs leading-5 text-zinc-600">
                      {week.actions.map((action) => (
                        <li key={action}>{action}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                {!portrait.plan.length ? <p className="text-sm text-zinc-500">{portrait.planNote}</p> : null}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed bg-white p-6 text-sm text-zinc-500">
              {saving ? "正在生成画像，请稍候…" : "提交课程和出勤后，这里会生成学业 DNA、估算等级和四周计划。"}
            </div>
          )}
          {roster.length ? (
            <div className="rounded-2xl border bg-white p-4">
              <h2 className="font-medium">多份记录的估算摘要</h2>
              <ul className="mt-3 space-y-2">
                {roster.map((item) => (
                  <li key={item.studentNo || item.name} className="text-sm">
                    <span className="font-medium">{item.name}</span>
                    <span className="text-zinc-500"> · {item.studentNo} · {item.risk}</span>
                    <p className="text-xs text-zinc-500">{item.riskReasons.join("；")}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  )

  function updateCourse(index: number, patch: Partial<Profile["courses"][number]>) {
    setProfile({
      ...profile,
      courses: profile.courses.map((course, courseIndex) => (courseIndex === index ? { ...course, ...patch } : course)),
    })
  }
}

function Field({ label, value, onChange, error, placeholder }: { label: string; value: string | number; onChange: (value: string) => void; error?: string; placeholder?: string }) {
  return (
    <label className="text-xs text-zinc-500">
      {label}
      <Input className="mt-1" value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
      {error ? <p className="mt-1 text-red-600">{error}</p> : null}
    </label>
  )
}
