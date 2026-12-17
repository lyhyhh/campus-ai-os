"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/components/workbench/api"

type Peer = { id: string; name: string; baseUrl: string; token: string; enabled: boolean }
type Settings = { nodeName: string; token: string; peers: Peer[] }
type Hit = { node: string; fileName: string; locator: string; quote: string; redacted: boolean }
type SearchResult = { nodes: { name: string; ok: boolean; error?: string; hits: Hit[] }[]; hits: Hit[] }

export function FederationView({ isAdmin }: { isAdmin: boolean }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [nodeName, setNodeName] = useState("")
  const [name, setName] = useState("")
  const [baseUrl, setBaseUrl] = useState("")
  const [token, setToken] = useState("")
  const [query, setQuery] = useState("")
  const [result, setResult] = useState<SearchResult | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [siteOrigin, setSiteOrigin] = useState("")

  function apply(data: Settings) {
    setSettings(data)
    setNodeName(data.nodeName)
  }

  useEffect(() => {
    let cancelled = false
    api<Settings>("/api/federation")
      .then((data) => {
        if (!cancelled) {
          apply(data)
          setSiteOrigin(window.location.origin)
        }
      })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "联邦节点没有载入")
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function rename() {
    const data = await api<Settings>("/api/federation", { method: "POST", body: JSON.stringify({ action: "rename", nodeName }) })
    apply(data)
    toast.success("节点名称已保存")
  }

  async function add() {
    setBusy(true)
    try {
      const data = await api<Settings>("/api/federation", { method: "POST", body: JSON.stringify({ action: "add", name, baseUrl, token }) })
      apply(data)
      setName("")
      setBaseUrl("")
      setToken("")
      toast.success("已接入节点")
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "没有接入")
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    const data = await api<Settings>("/api/federation", { method: "POST", body: JSON.stringify({ action: "remove", id }) })
    apply(data)
  }

  async function search() {
    setBusy(true)
    setResult(null)
    try {
      const data = await api<SearchResult>("/api/federation", { method: "POST", body: JSON.stringify({ action: "search", query }) })
      setResult(data)
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "没有检索到")
    } finally {
      setBusy(false)
    }
  }

  const tokenMasked = settings ? !isAdmin || /[*…•]/.test(settings.token) : false

  return (
    <div className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs tracking-[0.16em] text-zinc-500">资源</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">跨校联邦检索</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-600">
          这里没有学校目录，也不能搜索节点。对方学校必须也在运行这份助手，然后你们互相交换名称、站点地址和访问令牌。
        </p>
        <ol className="mt-4 list-decimal space-y-2 rounded-2xl border bg-white p-4 pl-9 text-sm leading-6 text-zinc-700">
          <li>双方都打开各自的校园智能助手。节点不在公网上登记，搜不到。</li>
          <li>把下面的本校名称、本站地址和访问令牌发给对方。</li>
          <li>向对方要同样的三样，填进下方表格，再点「接入节点」。</li>
          <li>接入后检索，例如「请假要带什么材料」。只查双方已经标成公开、并且脱敏过的资料。</li>
        </ol>
        <p className="mt-3 text-sm leading-6 text-zinc-600">
          没有接入其他学校时，只会看到本校公开库。个人成绩、手机号和内部规章不会被发走。对方没连上时，页面写明失败，不会编造外校内容。任务里提到跨校或联邦时，用的也是这里接入的节点。
        </p>
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        {settings ? (
          <div className="mt-4 rounded-2xl border bg-white p-4 text-sm">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={nodeName} disabled={!isAdmin} onChange={(event) => setNodeName(event.target.value)} />
              <Button variant="outline" disabled={!isAdmin} title={isAdmin ? undefined : "仅管理员可修改"} onClick={() => void rename()}>
                保存本校名称
              </Button>
            </div>
            <p className="mt-4 text-sm font-medium">发给对方学校的三样</p>
            <p className="mt-1 text-xs leading-5 text-zinc-500">对方只能用这个令牌取回本校已公开的资料。不要把它发到公开网页上。</p>
            <pre className="mt-2 whitespace-pre-wrap break-all rounded-lg bg-zinc-50 px-3 py-2 font-mono text-xs leading-5">{`本校名称：${settings.nodeName}\n本站地址：${siteOrigin || "正在读取本站地址"}\n访问令牌：${settings.token}`}</pre>
            {tokenMasked ? <p className="mt-2 text-xs leading-5 text-zinc-500">令牌已掩码显示，完整令牌仅管理员可见。</p> : null}
            <Button
              className="mt-3"
              variant="outline"
              type="button"
              disabled={tokenMasked}
              title={tokenMasked ? "完整令牌仅管理员可见" : undefined}
              onClick={() => {
                const card = `本校名称：${settings.nodeName}\n本站地址：${siteOrigin}\n访问令牌：${settings.token}`
                void navigator.clipboard.writeText(card).then(
                  () => toast.success("已复制，可以发给对方学校"),
                  () => toast.error("没有复制成功，请手动选择上面的文字"),
                )
              }}
            >
              复制给对方
            </Button>
          </div>
        ) : (
          <p className="mt-4 text-sm text-zinc-500">正在读取联邦设置…</p>
        )}
        <form
          className="mt-4 grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            void add()
          }}
        >
          <p className="text-sm font-medium sm:col-span-2">填入对方发给你的三样</p>
          {!isAdmin ? <p className="text-xs leading-5 text-zinc-500 sm:col-span-2">接入和移除其他学校仅管理员可操作。</p> : null}
          <label className="text-xs text-zinc-500">
            对方学校的名称
            <Input className="mt-1" value={name} disabled={!isAdmin} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="text-xs text-zinc-500">
            对方站点地址
            <Input className="mt-1" placeholder="https://assistant.example.edu" value={baseUrl} disabled={!isAdmin} onChange={(event) => setBaseUrl(event.target.value)} />
          </label>
          <label className="text-xs text-zinc-500 sm:col-span-2">
            对方发给你的访问令牌
            <Input className="mt-1" value={token} disabled={!isAdmin} onChange={(event) => setToken(event.target.value)} />
          </label>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={!isAdmin || busy || !name.trim() || !baseUrl.trim() || !token.trim()} title={isAdmin ? undefined : "仅管理员可接入节点"}>
              接入节点
            </Button>
          </div>
        </form>
        <div className="mt-4 space-y-2">
          {settings && settings.peers.length === 0 ? (
            <p className="text-sm text-zinc-500">还没有其他学校。节点不是搜出来的，对方把名称、地址和令牌发给你之后，才会出现在这里。</p>
          ) : null}
          {settings?.peers.map((peer) => (
            <article key={peer.id} className="flex items-center justify-between gap-3 rounded-2xl border bg-white px-4 py-3 text-sm">
              <div>
                <p className="font-medium">{peer.name}</p>
                <p className="text-xs text-zinc-500">{peer.baseUrl}</p>
              </div>
              <Button variant="outline" size="sm" disabled={!isAdmin} title={isAdmin ? undefined : "仅管理员可移除节点"} onClick={() => void remove(peer.id)}>
                移除
              </Button>
            </article>
          ))}
        </div>
        <form
          className="mt-6 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault()
            void search()
          }}
        >
          <Input value={query} placeholder="检索已公开的规章或办事说明" onChange={(event) => setQuery(event.target.value)} />
          <Button type="submit" disabled={busy || !query.trim()}>
            {busy ? "正在检索…" : "联邦检索"}
          </Button>
        </form>
        {result ? (
          <div className="mt-4 space-y-3">
            {result.nodes.map((node) => (
              <p key={node.name} className="text-xs text-zinc-500">
                {node.name}：{node.ok ? `${node.hits.length} 条` : node.error}
              </p>
            ))}
            {result.hits.length === 0 ? <p className="rounded-2xl border border-dashed bg-white px-4 py-6 text-sm text-zinc-500">这些节点的公开库里没有对应原文。</p> : null}
            {result.hits.map((hit) => (
              <article key={`${hit.node}-${hit.fileName}-${hit.locator}`} className="rounded-2xl border bg-white p-4">
                <p className="text-sm font-medium">
                  {hit.node} · 【{hit.fileName}】{hit.locator}
                  {hit.redacted ? " · 已脱敏" : ""}
                </p>
                <p className="mt-2 text-sm leading-6 text-zinc-700">{hit.quote}</p>
                <p className="mt-2 text-xs text-zinc-500">检索原文，未改写。</p>
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}
