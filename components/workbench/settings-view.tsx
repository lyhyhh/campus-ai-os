"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/components/workbench/api"
import { applyAppearance } from "@/components/workbench/appearance"
import type { DemoUser, FontSizePreference, ThemePreference } from "@/lib/types"

export function SettingsView({
  user,
  onUser,
  onLogout,
}: {
  user: DemoUser
  onUser: (user: DemoUser) => void
  onLogout: () => void
}) {
  const [name, setName] = useState(user.name)
  const [bio, setBio] = useState(user.bio)
  const [phone, setPhone] = useState(user.phone)
  const [theme, setTheme] = useState<ThemePreference>(user.preferences.theme)
  const [fontSize, setFontSize] = useState<FontSizePreference>(user.preferences.fontSize)
  const [saving, setSaving] = useState("")
  const [smsConfigured, setSmsConfigured] = useState<boolean | null>(null)
  const [nextPhone, setNextPhone] = useState("")
  const [code, setCode] = useState("")
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    let cancelled = false
    api<{ smsConfigured?: boolean }>("/api/session")
      .then((data) => {
        if (!cancelled) setSmsConfigured(Boolean(data.smsConfigured))
      })
      .catch(() => {
        if (!cancelled) setSmsConfigured(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  async function save(section: string, body: Record<string, string>) {
    setSaving(section)
    try {
      const data = await api<{ user: DemoUser }>("/api/session", { method: "PATCH", body: JSON.stringify(body) })
      onUser(data.user)
      applyAppearance(data.user.preferences)
      setName(data.user.name)
      setBio(data.user.bio)
      setPhone(data.user.phone)
      setTheme(data.user.preferences.theme)
      setFontSize(data.user.preferences.fontSize)
      toast.success(section === "preference" ? "偏好已保存" : "个人资料已保存")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "没有保存")
    } finally {
      setSaving("")
    }
  }

  async function sendCode() {
    setSaving("code")
    try {
      const data = await api<{ cooldown: number }>("/api/session/phone", {
        method: "POST",
        body: JSON.stringify({ action: "send", phone: nextPhone }),
      })
      setCooldown(data.cooldown)
      toast.success("验证码已发送")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "验证码没有发出")
    } finally {
      setSaving("")
    }
  }

  async function confirmPhone() {
    setSaving("phone")
    try {
      const data = await api<{ user: DemoUser }>("/api/session/phone", {
        method: "POST",
        body: JSON.stringify({ action: "confirm", phone: nextPhone, code }),
      })
      onUser(data.user)
      setPhone(data.user.phone)
      setNextPhone("")
      setCode("")
      toast.success("手机号已绑定")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "没有绑定")
    } finally {
      setSaving("")
    }
  }

  async function clearPhone() {
    setSaving("clear")
    try {
      const data = await api<{ user: DemoUser }>("/api/session/phone", {
        method: "POST",
        body: JSON.stringify({ action: "clear" }),
      })
      onUser(data.user)
      setPhone(data.user.phone)
      toast.success("已解除手机号")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "没有解除")
    } finally {
      setSaving("")
    }
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <div>
          <p className="text-xs tracking-[0.16em] text-zinc-500">账号</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">设置</h1>
          <p className="mt-2 text-sm leading-6 text-zinc-600">个人资料、手机号和显示偏好保存在这个账号上。退出登录也在这一页。</p>
        </div>
        <form
          className="rounded-2xl border bg-white p-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save("profile", { name, bio })
          }}
        >
          <h2 className="font-medium">个人资料</h2>
          <p className="mt-1 text-xs leading-5 text-zinc-500">姓名会显示在任务页顶栏。简介只给自己看，用来记住院系或常用事务。</p>
          <label className="mt-3 block text-xs text-zinc-500">
            姓名
            <Input className="mt-1" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="mt-3 block text-xs text-zinc-500">
            简介
            <Textarea className="mt-1 min-h-20" value={bio} maxLength={80} placeholder="例如：计算机学院，常办请假和证明" onChange={(event) => setBio(event.target.value)} />
          </label>
          <Button className="mt-4" type="submit" disabled={saving === "profile"}>
            {saving === "profile" ? "正在保存…" : "保存资料"}
          </Button>
        </form>
        <form
          className="rounded-2xl border bg-white p-4"
          onSubmit={(event) => {
            event.preventDefault()
            void confirmPhone()
          }}
        >
          <h2 className="font-medium">手机号</h2>
          <p className="mt-1 text-xs leading-5 text-zinc-500">
            {smsConfigured === null
              ? "正在读取短信配置…"
              : smsConfigured
                ? "绑定前会向这个号码发送 6 位验证码，60 秒内只能发一次。验证码由已配置的短信服务发出，页面上看不到验证码。"
                : "绑定手机号要先发短信验证码。当前没有配置短信服务（密钥、签名和模板），所以不能绑定，也不会生成验证码。"}
          </p>
          <p className="mt-3 text-sm">当前绑定：{phone ? maskPhone(phone) : "未绑定"}</p>
          <label className="mt-3 block text-xs text-zinc-500">
            新手机号
            <Input
              className="mt-1"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="11 位手机号"
              value={nextPhone}
              disabled={!smsConfigured}
              onChange={(event) => setNextPhone(event.target.value)}
            />
          </label>
          <label className="mt-3 block text-xs text-zinc-500">
            验证码
            <Input
              className="mt-1"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="6 位验证码"
              value={code}
              disabled={!smsConfigured}
              onChange={(event) => setCode(event.target.value)}
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={!smsConfigured || saving === "code" || cooldown > 0 || nextPhone.trim().length < 11} onClick={() => void sendCode()}>
              {cooldown > 0 ? `${cooldown} 秒后可重发` : saving === "code" ? "正在发送…" : "获取验证码"}
            </Button>
            <Button type="submit" disabled={!smsConfigured || saving === "phone" || code.trim().length < 6}>
              {saving === "phone" ? "正在验证…" : "验证并绑定"}
            </Button>
            {phone ? (
              <Button type="button" variant="outline" disabled={saving === "clear"} onClick={() => void clearPhone()}>
                {saving === "clear" ? "正在解除…" : "解除绑定"}
              </Button>
            ) : null}
          </div>
        </form>
        <form
          className="rounded-2xl border bg-white p-4"
          onSubmit={(event) => {
            event.preventDefault()
            applyAppearance({ theme, fontSize })
            void save("preference", { theme, fontSize })
          }}
        >
          <h2 className="font-medium">偏好</h2>
          <p className="mt-1 text-xs leading-5 text-zinc-500">主题和字号只影响显示，不改变回答内容。</p>
          <fieldset className="mt-3">
            <legend className="text-xs text-zinc-500">主题</legend>
            <div className="mt-2 flex gap-2">
              <Choice selected={theme === "light"} onClick={() => setTheme("light")}>浅色</Choice>
              <Choice selected={theme === "dark"} onClick={() => setTheme("dark")}>深色</Choice>
            </div>
          </fieldset>
          <fieldset className="mt-4">
            <legend className="text-xs text-zinc-500">字号</legend>
            <div className="mt-2 flex gap-2">
              <Choice selected={fontSize === "sm"} onClick={() => setFontSize("sm")}>较小</Choice>
              <Choice selected={fontSize === "md"} onClick={() => setFontSize("md")}>标准</Choice>
              <Choice selected={fontSize === "lg"} onClick={() => setFontSize("lg")}>较大</Choice>
            </div>
          </fieldset>
          <Button className="mt-4" type="submit" disabled={saving === "preference"}>
            {saving === "preference" ? "正在保存…" : "保存偏好"}
          </Button>
        </form>
        <div className="rounded-2xl border bg-white p-4">
          <h2 className="font-medium">退出</h2>
          <p className="mt-1 text-xs leading-5 text-zinc-500">退出后需要重新登录。账号和已导入的资料会保留。</p>
          <Button className="mt-4" variant="outline" onClick={onLogout}>
            退出登录
          </Button>
        </div>
      </div>
    </div>
  )
}

function maskPhone(phone: string) {
  if (phone.length < 7) return phone
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`
}

function Choice({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      className={`rounded-full border px-3 py-1 text-sm ${selected ? "bg-primary text-primary-foreground" : "bg-transparent"}`}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
