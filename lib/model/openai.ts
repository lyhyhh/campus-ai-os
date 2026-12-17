import { completionsUrl, embeddingsUrl, resolveEmbeddingEndpoint, type ModelEndpoint } from "@/lib/model/config"

const CHAT_TIMEOUT_MS = 120_000

export async function chatComplete(
  messages: { role: "system" | "user" | "assistant"; content: string }[],
  endpoint: ModelEndpoint,
) {
  const content = await postChat(endpoint, messages)
  return { content, route: endpoint.kind }
}

export async function chatCompleteStream(
  endpoint: ModelEndpoint,
  messages: { role: "system" | "user" | "assistant"; content: string }[],
  onDelta: (text: string) => void,
): Promise<string> {
  const response = await fetch(completionsUrl(endpoint.baseUrl), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${endpoint.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: endpoint.model,
      temperature: 0.2,
      messages,
      stream: true,
    }),
    signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
  })
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`模型接口返回 ${response.status}：${detail.slice(0, 180)}`)
  }
  if (!response.body) throw new Error("模型没有返回内容。")
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let content = ""
  let finished = false
  const handleLine = (raw: string) => {
    const line = raw.trim()
    if (!line.startsWith("data:")) return
    const payload = line.slice(5).trim()
    if (payload === "[DONE]") {
      finished = true
      return
    }
    if (!payload) return
    try {
      const chunk = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] }
      const delta = chunk.choices?.[0]?.delta?.content
      if (delta) {
        content += delta
        onDelta(delta)
      }
    } catch {
      // 跳过不完整或无法解析的分片
    }
  }
  while (!finished) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newline = buffer.indexOf("\n")
    while (newline >= 0 && !finished) {
      handleLine(buffer.slice(0, newline))
      buffer = buffer.slice(newline + 1)
      newline = buffer.indexOf("\n")
    }
  }
  buffer += decoder.decode()
  if (!finished && buffer.trim()) handleLine(buffer)
  const trimmed = content.trim()
  if (!trimmed) throw new Error("模型没有返回内容。")
  return trimmed
}

async function postChat(endpoint: ModelEndpoint, messages: { role: string; content: string }[]) {
  const response = await fetch(completionsUrl(endpoint.baseUrl), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${endpoint.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: endpoint.model,
      temperature: 0.2,
      messages,
    }),
    signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
  })
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`模型接口返回 ${response.status}：${detail.slice(0, 180)}`)
  }
  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[]
  }
  const content = data.choices?.[0]?.message?.content?.trim()
  if (!content) throw new Error("模型没有返回内容。")
  return content
}

export async function embedTexts(texts: string[]): Promise<number[][] | null> {
  const endpoint = resolveEmbeddingEndpoint()
  if (!endpoint || texts.length === 0) return null
  const response = await fetch(embeddingsUrl(endpoint.baseUrl), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${endpoint.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: endpoint.model, input: texts }),
  })
  if (!response.ok) return null
  const data = (await response.json()) as { data?: { embedding: number[]; index: number }[] }
  const rows = data.data ?? []
  if (rows.length !== texts.length) return null
  return rows.sort((a, b) => a.index - b.index).map((row) => row.embedding)
}
