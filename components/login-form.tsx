"use client"

import { useState, type FormEvent } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/components/workbench/api"
import { CampusCat } from "@/components/workbench/campus-cat"

export function LoginForm({ notice }: { notice?: string }) {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState(notice ?? "")
  const [pending, setPending] = useState(false)
  const router = useRouter()

  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      await api("/api/session", { method: "POST", body: JSON.stringify({ username, password }) })
      router.push("/")
      router.refresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "登录失败，请稍后再试")
      setPending(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4">
      <div className="relative">
        {/* 猫咪趴在卡片顶部 — absolute 定位，不占用卡片内部空间 */}
        <div className="absolute -top-14 left-1/2 z-10 -translate-x-1/2">
          <CampusCat size={76} variant="glasses" />
        </div>
        <form onSubmit={(event) => void submit(event)} className="w-full max-w-sm rounded-3xl bg-card p-8 shadow-lg shadow-black/5">
          <Image
            src="/campus-assistant-icon.png"
            alt="校园智能助手"
            width={56}
            height={56}
            priority
            className="size-14 rounded-2xl"
          />
          <p className="mt-5 text-xs font-medium tracking-[0.16em] text-primary">Campus AI</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">登录</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">登录后使用知识库、技能、学业画像等 AI 能力。</p>
          <Button variant="outline" className="mt-5 w-full" nativeButton={false} render={<a href="/api/session/cas" />}>
            使用华商E家登录
          </Button>
          <label className="mt-5 block text-xs text-zinc-500">
            账号
            <Input className="mt-1" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
          </label>
          <label className="mt-3 block text-xs text-zinc-500">
            密码
            <Input className="mt-1" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
          <Button className="mt-5 w-full" type="submit" disabled={pending || !username.trim() || !password}>
            {pending ? "正在登录…" : "登录"}
          </Button>
          <a className="mt-3 block text-center text-sm text-muted-foreground hover:text-foreground" href="/forgot">
            找回密码
          </a>
        </form>
      </div>
    </main>
  )
}