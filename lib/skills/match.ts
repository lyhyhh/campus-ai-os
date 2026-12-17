export function cuesFromDescription(description: string) {
  const text = description.replace(/\s+/g, "")
  const notMatch = text.match(/不要用于[:：](.*)$/)
  const head = notMatch ? text.slice(0, notMatch.index) : text
  const useMatch = head.match(/触发说法[:：](.*)$/)
  const split = (value: string) =>
    value
      .split(/[、，,。；;]/)
      .map((item) => item.trim())
      .filter((item) => item.length >= 2 && item.length <= 24)
  return {
    use: split(useMatch?.[1] ?? ""),
    not: split(notMatch?.[1] ?? ""),
  }
}

export function skillMatchScore(query: string, description: string) {
  const compact = query.replace(/\s+/g, "")
  const { use, not } = cuesFromDescription(description)
  if (not.some((phrase) => compact.includes(phrase))) return 0
  const hits = use.filter((phrase) => compact.includes(phrase))
  if (!hits.length) return 0
  return Math.max(...hits.map((phrase) => phrase.length))
}

export function skillMatches(query: string, description: string) {
  return skillMatchScore(query, description) > 0
}
