import { timingSafeEqual } from "crypto"
import { exclusive, readJson, writeJson } from "@/lib/io"
import { federationPath } from "@/lib/paths"
import { searchPublicLibrary } from "@/lib/library/store"
import { guardBaseUrl } from "@/lib/model/config"
import { redactCampusText } from "@/lib/privacy/redact"
import type { Citation } from "@/lib/types"

export type FederationPeer = {
  id: string
  name: string
  baseUrl: string
  token: string
  enabled: boolean
}

type FederationState = {
  nodeName: string
  token: string
  peers: FederationPeer[]
}

export type FederationHit = {
  node: string
  fileName: string
  locator: string
  quote: string
  redacted: boolean
}

export type FederationNodeResult = {
  name: string
  ok: boolean
  error?: string
  hits: FederationHit[]
}

const empty = (): FederationState => ({
  nodeName: process.env.FEDERATION_NODE_NAME || "本校",
  token: process.env.FEDERATION_TOKEN || "",
  peers: [],
})

export async function ensureFederation() {
  return exclusive(async () => {
    const state = await readJson<FederationState | null>(federationPath, null)
    if (state?.token) return state
    const created = { ...(state ?? empty()), token: state?.token || crypto.randomUUID().replace(/-/g, "") }
    if (!created.nodeName) created.nodeName = "本校"
    if (!created.peers) created.peers = []
    await writeJson(federationPath, created)
    return created
  })
}

export async function updateFederation(patch: { nodeName?: string; peers?: FederationPeer[] }) {
  return exclusive(async () => {
    const state = await ensureInside()
    if (patch.nodeName?.trim()) state.nodeName = patch.nodeName.trim().slice(0, 40)
    if (patch.peers) state.peers = patch.peers
    await writeJson(federationPath, state)
    return state
  })
}

export async function addPeer(input: { name: string; baseUrl: string; token: string }) {
  const name = input.name.trim()
  const token = input.token.trim()
  const baseUrl = normalizeBaseUrl(input.baseUrl)
  if (!name) throw new Error("请填写节点名称。")
  if (!token) throw new Error("请填写对方节点的访问令牌。")
  return exclusive(async () => {
    const state = await ensureInside()
    state.peers.push({ id: crypto.randomUUID(), name: name.slice(0, 40), baseUrl, token, enabled: true })
    await writeJson(federationPath, state)
    return state
  })
}

export async function removePeer(id: string) {
  return exclusive(async () => {
    const state = await ensureInside()
    state.peers = state.peers.filter((peer) => peer.id !== id)
    await writeJson(federationPath, state)
    return state
  })
}

export function publicFederation(state: FederationState, revealToken = false) {
  return {
    nodeName: state.nodeName,
    token: revealToken ? state.token : maskNodeToken(state.token),
    peers: state.peers.map((peer) => ({ ...peer, token: maskToken(peer.token) })),
  }
}

export async function searchFederation(query: string) {
  const state = await ensureFederation()
  const localHits = (await searchPublicLibrary(query, state.nodeName)).map(toHit)
  const nodes: FederationNodeResult[] = [{ name: state.nodeName, ok: true, hits: localHits }]
  const remote = await Promise.all(
    state.peers.filter((peer) => peer.enabled).map(async (peer) => queryPeer(peer, query)),
  )
  nodes.push(...remote)
  return { nodes, hits: nodes.flatMap((node) => node.hits) }
}

export function hitsToCitations(hits: FederationHit[]): Citation[] {
  return hits.map((hit, index) => ({
    chunkId: `fed:${index}:${hit.node}:${hit.locator}`,
    docId: `fed:${hit.node}`,
    fileName: hit.fileName,
    locator: hit.locator,
    excerpt: hit.quote.slice(0, 180),
    quote: hit.quote,
    text: hit.quote,
    sensitivity: "public",
    sourceName: hit.node,
    redacted: hit.redacted,
  }))
}

export function tokenMatches(provided: string, expected: string) {
  const left = Buffer.from(provided)
  const right = Buffer.from(expected)
  if (!provided || !expected || left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

async function ensureInside() {
  const state = await readJson<FederationState | null>(federationPath, null)
  if (state?.token) return state
  const created = { ...(state ?? empty()), token: state?.token || crypto.randomUUID().replace(/-/g, "") }
  if (!created.nodeName) created.nodeName = "本校"
  if (!created.peers) created.peers = []
  await writeJson(federationPath, created)
  return created
}

async function queryPeer(peer: FederationPeer, query: string): Promise<FederationNodeResult> {
  try {
    const response = await fetch(`${peer.baseUrl}/api/federation/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${peer.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: redactCampusText(query) }),
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    })
    if (!response.ok) return { name: peer.name, ok: false, error: `节点返回 ${response.status}`, hits: [] }
    const data = (await response.json()) as { node?: string; hits?: { fileName?: string; locator?: string; quote?: string; excerpt?: string; redacted?: boolean }[] }
    const node = data.node || peer.name
    const hits = (data.hits ?? []).slice(0, 5).map((hit) => ({
      node,
      fileName: String(hit.fileName || "未命名资料"),
      locator: String(hit.locator || ""),
      quote: String(hit.quote || hit.excerpt || "").slice(0, 480),
      redacted: Boolean(hit.redacted),
    }))
    return { name: node, ok: true, hits }
  } catch {
    return { name: peer.name, ok: false, error: "没有连上这个节点", hits: [] }
  }
}

function toHit(citation: Citation): FederationHit {
  return {
    node: citation.sourceName,
    fileName: citation.fileName,
    locator: citation.locator,
    quote: citation.quote || citation.excerpt,
    redacted: citation.redacted,
  }
}

function normalizeBaseUrl(value: string) {
  try {
    return new URL(guardBaseUrl(value)).origin
  } catch {
    throw new Error("节点地址需要以 http 或 https 开头，且不能指向本机或链路本地地址。")
  }
}

function maskToken(token: string) {
  if (token.length <= 4) return "已保存"
  return `已保存 ···${token.slice(-4)}`
}

function maskNodeToken(token: string) {
  if (!token) return ""
  return `${token.slice(0, 4)}****`
}
