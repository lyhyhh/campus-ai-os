import { contentWords, focusQuote } from "@/lib/rag/focus"
import { cosineDense, cosineSparse, normalize, termFrequency } from "@/lib/rag/text"
import { embedTexts } from "@/lib/model/openai"
import type { Chunk, Citation } from "@/lib/types"

export type RankedChunk = Chunk & { score: number }

// 归一化相关性下限：relevance 为 0 表示两条证据都没过线（见上方注释），直接淘汰；
// 过线的片段按 RRF 分数排序返回。没有任何片段过线时返回空，由上层走通用回答，
// 不再把无关文件硬塞进结果。
const RELEVANCE_FLOOR = 0.01

function queryBigrams(query: string): string[] {
  const set = new Set<string>()
  for (const term of contentWords(query)) {
    for (let index = 0; index + 2 <= term.length; index++) set.add(term.slice(index, index + 2))
  }
  return [...set]
}

const QUERY_EMBEDDING_LIMIT = 200
const queryEmbeddings = new Map<string, number[]>()

export async function rankChunks(query: string, chunks: Chunk[], limit = 5): Promise<RankedChunk[]> {
  if (!query.trim() || chunks.length === 0) return []
  const queryVector = termFrequency(query)
  const docs = chunks.map((chunk) => termFrequency(`${chunk.fileName}\n${chunk.text}`))
  const docFreq = new Map<string, number>()
  for (const doc of docs) {
    for (const term of doc.keys()) docFreq.set(term, (docFreq.get(term) ?? 0) + 1)
  }
  const avgLen = docs.reduce((sum, doc) => sum + [...doc.values()].reduce((a, b) => a + b, 0), 0) / docs.length
  const bm25 = docs.map((doc) => {
    const len = [...doc.values()].reduce((a, b) => a + b, 0)
    let score = 0
    for (const [term, qtf] of queryVector) {
      const tf = doc.get(term) ?? 0
      if (!tf) continue
      const df = docFreq.get(term) ?? 0
      const idf = Math.log(1 + (chunks.length - df + 0.5) / (df + 0.5))
      const denom = tf + 1.2 * (1 - 0.75 + 0.75 * (len / (avgLen || 1)))
      score += idf * ((tf * 2.2) / denom) * (1 + Math.log(qtf))
    }
    return score
  })
  const dense = await queryEmbedding(query, chunks)
  const vector = chunks.map((chunk, index) => {
    if (dense && chunk.embedding?.length) return cosineDense(dense, chunk.embedding)
    return cosineSparse(queryVector, docs[index])
  })
  // 相关性判定不用"当场最高分归一"（那样第一名永远是 1，阈值形同虚设），改用两条独立证据：
  // ①查询二元组的 IDF 加权覆盖率——稀有词（如"旷课"）权重大，常见词（如"提高"）权重小；
  // ②BM25 绝对分——长查询词多时覆盖率天然偏低，用绝对分兜底。配置 embedding 时稠密余弦也算一票。
  const bigrams = queryBigrams(query)
  const bigramIdf = new Map(bigrams.map((term) => {
    const df = docFreq.get(term) ?? 0
    return [term, Math.log(1 + (chunks.length - df + 0.5) / (df + 0.5))] as const
  }))
  const totalWeight = [...bigramIdf.values()].reduce((sum, weight) => sum + weight, 0) || 1
  const maxBm25 = Math.max(...bm25)
  const fused = chunks.map((chunk, index) => {
    const bmRank = rankOf(bm25, index)
    const vecRank = rankOf(vector, index)
    let score = 1 / (60 + bmRank) + 1 / (60 + vecRank)
    const compactQuery = normalize(query)
    const compactText = normalize(`${chunk.fileName}${chunk.text}`)
    if (compactQuery.length >= 4 && compactText.includes(compactQuery.slice(0, Math.min(12, compactQuery.length)))) {
      score *= 1.15
    }
    if (normalize(chunk.fileName).split("").some((char) => compactQuery.includes(char) && /[\u4e00-\u9fff]/.test(char))) {
      score *= 1.05
    }
    let covered = 0
    for (const [term, weight] of bigramIdf) {
      if (chunk.text.includes(term) || chunk.fileName.includes(term)) covered += weight
    }
    const relevant = covered / totalWeight >= 0.3 || bm25[index] >= 10 || (dense ? vector[index] >= 0.35 : false)
    return { ...chunk, score, relevance: relevant ? Math.max(maxBm25 > 0 ? bm25[index] / maxBm25 : 0, vector[index], covered / totalWeight) : 0 }
  })
  return fused
    .filter((item) => item.score > 0 && item.relevance >= RELEVANCE_FLOOR)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

async function queryEmbedding(query: string, chunks: Chunk[]) {
  if (!chunks.some((chunk) => chunk.embedding?.length)) return null
  const cached = queryEmbeddings.get(query)
  if (cached) {
    queryEmbeddings.delete(query)
    queryEmbeddings.set(query, cached)
    return cached
  }
  try {
    const vector = (await embedTexts([query]))?.[0]
    if (!vector?.length) return null
    queryEmbeddings.set(query, vector)
    if (queryEmbeddings.size > QUERY_EMBEDDING_LIMIT) {
      const oldest = queryEmbeddings.keys().next().value
      if (oldest !== undefined) queryEmbeddings.delete(oldest)
    }
    return vector
  } catch {
    return null
  }
}

function rankOf(scores: number[], index: number) {
  const value = scores[index] ?? 0
  return scores.filter((score) => score > value).length + 1
}

export function toCitations(chunks: RankedChunk[], sourceName = "本校", query = ""): Citation[] {
  return chunks.map((chunk) => {
    const quote = focusQuote(chunk.text, query)
    const flat = quote.replace(/\s+/g, " ").trim()
    return {
      chunkId: chunk.id,
      docId: chunk.docId,
      fileName: chunk.fileName,
      locator: chunk.locator,
      excerpt: flat.slice(0, 180),
      quote,
      text: chunk.text,
      sensitivity: chunk.sensitivity,
      sourceName,
      redacted: chunk.text.includes("已脱敏"),
    }
  })
}
