export type WebSearchResult = {
  title: string
  url: string
  content: string
}

const SEARCH_TIMEOUT_MS = 8000
const TAVILY_SEARCH_URL = "https://api.tavily.com/search"

export function searchConfigured() {
  return Boolean(process.env.SEARCH_API_KEY?.trim())
}

export async function searchWeb(query: string): Promise<WebSearchResult[]> {
  const apiKey = process.env.SEARCH_API_KEY?.trim()
  if (!apiKey) return []
  const provider = (process.env.SEARCH_PROVIDER ?? "tavily").trim().toLowerCase() || "tavily"
  if (provider !== "tavily") return []
  const url = process.env.SEARCH_BASE_URL?.trim() || TAVILY_SEARCH_URL
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: apiKey, query, max_results: 5 }),
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    })
    if (!response.ok) return []
    const data = (await response.json()) as { results?: { title?: string; url?: string; content?: string }[] }
    return (data.results ?? [])
      .filter((item) => item.title && item.url)
      .map((item) => ({
        title: String(item.title),
        url: String(item.url),
        content: String(item.content ?? ""),
      }))
  } catch {
    return []
  }
}
