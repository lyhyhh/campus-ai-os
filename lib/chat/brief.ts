import { contentWords, readableLines } from "@/lib/rag/focus"

type Source = { fileName: string; text?: string; quote?: string; excerpt?: string }

export function readableSourceName(fileName: string) {
  return fileName.replace(/\.md$/i, "").replace(/（[A-Za-z0-9-]+）$/i, "")
}

export function briefAnswer(query: string, citations: Source[], note = "") {
  const points = pickPoints(query, citations)
  const body = points.length ? formatPoints(points) : "资料里没有抽出能直接回答的句子。右侧如果出现片段，只是相邻内容，不能当成已经写明的规定。"
  return note ? `${note}\n\n${body}` : body
}

export function relevantCitations<T extends Source>(query: string, citations: T[]) {
  const points = pickPoints(query, citations)
  const pool = points.length
    ? citations.filter((citation) => {
        const raw = (citation.text || citation.quote || "").replace(/\s+/g, "")
        return points.slice(0, 3).some((point) => {
          const anchor = point.replace(/\s+/g, "").slice(0, 14)
          return anchor.length >= 6 && raw.includes(anchor)
        })
      })
    : citations.slice(0, 3)
  return dedupeCitations(pool.length ? pool : citations.slice(0, 2))
}

export function dedupeCitations<T extends Source>(citations: T[]) {
  const kept: T[] = []
  for (const citation of citations) {
    const index = kept.findIndex((item) => samePassage(item, citation))
    if (index < 0) {
      kept.push(citation)
      continue
    }
    if (passageQuality(citation) > passageQuality(kept[index])) kept[index] = citation
  }
  return kept
}

function passageQuality(citation: Source) {
  const raw = citation.quote || citation.excerpt || citation.text || ""
  const lines = raw
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const average = lines.reduce((sum, line) => sum + line.length, 0) / (lines.length || 1)
  return average + (/手册/.test(citation.fileName) ? 0 : 40)
}

function samePassage(left: Source, right: Source) {
  const a = compactPassage(left.quote || left.text || left.excerpt || "")
  const b = compactPassage(right.quote || right.text || right.excerpt || "")
  if (a.length < 24 || b.length < 24) return false
  const sliceA = a.slice(0, 360)
  const sliceB = b.slice(0, 360)
  if (sliceA.includes(sliceB.slice(0, 48)) || sliceB.includes(sliceA.slice(0, 48))) return true
  const gramsA = charGrams(sliceA)
  const gramsB = charGrams(sliceB)
  let shared = 0
  for (const gram of gramsA) if (gramsB.has(gram)) shared += 1
  return shared / Math.min(gramsA.size, gramsB.size) >= 0.72
}

function compactPassage(text: string) {
  return text.replace(/[#>*`\s]/g, "").replace(/[，。！？、；：""''（）()【】《》\-—．.]/g, "")
}

function charGrams(text: string) {
  const grams = new Set<string>()
  for (let index = 0; index < text.length - 1; index += 1) grams.add(text.slice(index, index + 2))
  return grams
}

function formatPoints(points: string[]) {
  const [lead, ...rest] = points
  const lines = [`结论：${lead}`]
  if (rest.length) lines.push("", ...rest.map((point) => `- ${point}`))
  return lines.join("\n")
}

function pickPoints(query: string, citations: Source[]) {
  const terms = contentWords(query)
  const seen = new Set<string>()
  const scored: { text: string; score: number; lines: string[]; index: number; order: number }[] = []
  citations.forEach((citation, order) => {
    const lines = readableLines(citation.text || citation.quote || "")
    lines.forEach((text, index) => {
      if (text.length > 180 || isStep(text) || /^(doc_id|library|namespace|source|title)\b/.test(text)) return
      const hits = terms.reduce((sum, term) => sum + (text.includes(term) ? term.length * term.length : 0), 0)
      if (hits === 0) return
      const key = canon(text).slice(0, 24)
      if (seen.has(key)) return
      seen.add(key)
      scored.push({ text, score: hits + Math.min(text.length, 90) / 45, lines, index, order })
    })
  })
  scored.sort((left, right) => right.score - left.score || left.order - right.order)
  const best = scored[0]
  if (!best) return []
  const steps = followingSteps(best.lines, best.index).filter((step) => !seen.has(canon(step).slice(0, 24)))
  const extra = scored
    .slice(1)
    .filter((item) => item.score >= best.score / 2)
    .map((item) => item.text)
  return [best.text, ...steps, ...extra].slice(0, 6)
}

const STEP_PREFIX = /^[（(][一二三四五六七八九十0-9]+[）)]/

function canon(text: string) {
  return text.replace(STEP_PREFIX, "").replace(/\s+/g, "")
}

function isStep(text: string) {
  return STEP_PREFIX.test(text)
}

function followingSteps(lines: string[], index: number) {
  const steps: string[] = []
  let skipped = 0
  for (let cursor = index + 1; cursor < lines.length && steps.length < 5; cursor += 1) {
    const text = lines[cursor]
    if (/^第[一二三四五六七八九十百0-9]+[章条]/.test(text)) break
    if (!isStep(text) || text.length > 90) {
      skipped += 1
      if (skipped >= 2 && steps.length) break
      continue
    }
    skipped = 0
    steps.push(text.replace(STEP_PREFIX, ""))
  }
  return steps
}
