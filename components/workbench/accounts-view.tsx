"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/components/workbench/api"
import type { DemoUser, Role } from "@/lib/types"

type AccountRow = DemoUser & { username: string }

const roleOptions: { value: Role; label: string }[] = [
  { value: "student", label: "学生" },
  { value: "teacher", label: "教师" },
  { value: "visitor", label: "访客" },
  { value: "admin", label: "管理员" },
]

export function AccountsView() {
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [username, setUsername] = useState("")
  const [name, setName] = useState("")
  const [role, setRole] = useState<Role>("student")
  const [password, setPassword] = useState("")
  const [creating, setCreating] = useState(false)
  const [resets, setResets] = useState<Record<string, string>>({})
  const [resetting, setResetting] = useState("")

  async function reload() {
    setLoading(true)
    setError("")
    try {
      const data = await api<{ accounts: AccountRow[] }>("/api/accounts")
      setAccounts(data.accounts)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "账号没有载入"
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    api<{ accounts: AccountRow[] }>("/api/accounts")
      .then((data) => {
        if (!cancelled) setAccounts(data.accounts)
      })
      .catch((caught) => {
        if (cancelled) return
        const message = caught instanceof Error ? caught.message : "账号没有载入"
        setError(message)
        toast.error(message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function create() {
    setCreating(true)
    try {
      await api("/api/accounts", {
        method: "POST",
        body: JSON.stringify({ action: "create", username, name, role, password }),
      })
      setUsername("")
      setName("")
      setPassword("")
      toast.success("账号已开通")
      await reload()
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "没有开通")
    } finally {
      setCreating(false)
    }
  }

  async function reset(userId: string) {
    const next = resets[userId] ?? ""
    setResetting(userId)
    try {
      await api("/api/accounts", { method: "POST", body: JSON.stringify({ action: "reset", userId, password: next }) })
      setResets((current) => ({ ...current, [userId]: "" }))
      toast.success("密码已重置")
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "没有重置")
    } finally {
      setResetting("")
    }
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs tracking-[0.16em] text-zinc-500">开通</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">账号</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">
          不开放注册。学生、教师和访客由管理员在这里开通。使用华商E家登录时，账号要和学校认证返回的用户名一致，否则会提示尚未开通。本地密码也只能在这里重置。
        </p>
        <form
          className="mt-6 grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            void create()
          }}
        >
          <label className="text-xs text-zinc-500">
            账号
            <Input className="mt-1" value={username} autoComplete="off" onChange={(event) => setUsername(event.target.value)} />
          </label>
          <label className="text-xs text-zinc-500">
            姓名
            <Input className="mt-1" value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="text-xs text-zinc-500">
            身份
            <select className="mt-1 h-9 w-full rounded-lg border bg-white px-2 text-sm" value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {roleOptions.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-zinc-500">
            初始密码
            <Input className="mt-1" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={creating || username.trim().length < 2 || !name.trim() || password.length < 8}>
              {creating ? "正在开通…" : "开通账号"}
            </Button>
            <p className="mt-2 text-xs text-zinc-500">密码至少 8 位。开通后把账号和初始密码交给本人，页面不会再显示密码。</p>
          </div>
        </form>
        <div className="mt-6 space-y-2">
          {loading ? <p className="text-sm text-zinc-500">正在读取账号…</p> : null}
          {!loading && error ? <p className="text-sm text-red-600">{error}</p> : null}
          {!loading && !error && accounts.length === 0 ? <p className="text-sm text-zinc-500">还没有账号。</p> : null}
          {accounts.map((account) => (
            <article key={account.userId} className="rounded-2xl border bg-white px-4 py-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="text-sm font-medium">{account.name}</h2>
                <span className="text-xs text-zinc-500">{account.title}</span>
                <span className="text-xs text-zinc-500">{account.username}</span>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="新密码，至少 8 位"
                  value={resets[account.userId] ?? ""}
                  onChange={(event) => setResets((current) => ({ ...current, [account.userId]: event.target.value }))}
                />
                <Button
                  variant="outline"
                  disabled={resetting === account.userId || (resets[account.userId] ?? "").length < 8}
                  onClick={() => void reset(account.userId)}
                >
                  {resetting === account.userId ? "正在重置…" : "重置密码"}
                </Button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  )
}
