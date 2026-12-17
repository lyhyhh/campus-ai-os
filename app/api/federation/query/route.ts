import { NextResponse } from "next/server"
import { ensureFederation, tokenMatches } from "@/lib/federation/store"
import { searchPublicLibrary } from "@/lib/library/store"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const state = await ensureFederation()
  const header = request.headers.get("authorization") ?? ""
  const token = header.replace(/^Bearer\s+/i, "").trim()
  if (!tokenMatches(token, state.token)) return NextResponse.json({ error: "联邦访问令牌不正确。" }, { status: 401 })
  const body = (await request.json().catch(() => ({}))) as { query?: string }
  const query = body.query?.trim() ?? ""
  if (!query) return NextResponse.json({ error: "请提供检索问题。" }, { status: 400 })
  const hits = await searchPublicLibrary(query, state.nodeName)
  return NextResponse.json({
    node: state.nodeName,
    hits: hits.map((hit) => ({
      fileName: hit.fileName,
      locator: hit.locator,
      quote: hit.quote,
      redacted: hit.redacted,
    })),
  })
}
