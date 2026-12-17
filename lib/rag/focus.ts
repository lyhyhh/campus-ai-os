const SPLIT =
  /(?:请问|怎么|如何|是否|能否|不可以|可以|需要|一下|根据|已导入|什么|哪些|资料里|的|了|吗|呢|啊|吧|是|要|有|在|和|与|或|及|并|按|从|到|对|把|被|就|都|也|还|很|这|那|我|你)/g

const GENERIC = new Set([
  "规定",
  "学生",
  "学校",
  "学院",
  "办法",
  "通知",
  "申请",
  "办理",
  "材料",
  "时间",
  "老师",
  "工作",
  "管理",
  "要求",
  "应当",
  "可以",
  "不得",
  "需要",
  "内容",
  "资料",
  "文件",
  "部门",
  "同学",
  "情况",
  "进行",
  "相关",
  "有关",
  "问题",
  "回答",
])

export function contentWords(query: string) {
  const compact = query.replace(/\s+/g, "").replace(/[？?，,。！!、]/g, "")
  const parts = compact
    .split(SPLIT)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2)
  const specific = parts.filter((part) => !GENERIC.has(part))
  return specific.length ? specific : parts
}

export function chunkMatches(text: string, query: string) {
  const terms = contentWords(query)
  if (!terms.length) return true
  if (terms.some((term) => text.includes(term))) return true
  // 长词可能是停用词切分后残留的片段（如“旷课多少节会”），拆回二字滑窗再试一次；
  // 真正的零命中由 rankChunks 的相关性阈值拦截，这里只做软过滤，不能误杀相关切片。
  const bigrams = new Set<string>()
  for (const term of terms) {
    for (let index = 0; index + 2 <= term.length; index++) bigrams.add(term.slice(index, index + 2))
  }
  for (const bigram of bigrams) {
    if (text.includes(bigram)) return true
  }
  return false
}

export function focusQuote(raw: string, query: string, limit = 900) {
  const text = raw.replace(/\r\n/g, "\n").trim()
  const terms = contentWords(query)
  let best = ""
  let bestScore = 0
  for (const line of readableLines(text)) {
    if (/^[（(][一二三四五六七八九十0-9]+[）)]/.test(line)) continue
    const hits = terms.reduce((sum, term) => sum + (line.includes(term) ? term.length * term.length : 0), 0)
    const score = hits === 0 ? 0 : hits + Math.min(line.length, 90) / 45
    if (score > bestScore) {
      bestScore = score
      best = line
    }
  }
  const at = best ? locateLoose(text, best.slice(0, 18)) : keywordAt(text, terms)
  if (at < 0) return text.slice(0, limit)
  const heading = Math.max(text.lastIndexOf("\n#", at), text.lastIndexOf("\n第", at))
  const start = heading >= 0 && at - heading < 500 ? heading + 1 : Math.max(0, at - 80)
  const slice = text.slice(start, start + limit).trim()
  return slice.length >= 40 ? slice : text.slice(0, limit)
}

function keywordAt(text: string, terms: string[]) {
  const ordered = [...terms].sort((left, right) => right.length - left.length)
  for (const term of ordered) {
    const found = text.indexOf(term)
    if (found >= 0) return found
  }
  return -1
}

function locateLoose(text: string, needle: string) {
  const compactNeedle = needle.replace(/\s+/g, "")
  if (compactNeedle.length < 6) return -1
  let built = ""
  const map: number[] = []
  for (let index = 0; index < text.length; index += 1) {
    if (/\s/.test(text[index] ?? "")) continue
    map.push(index)
    built += text[index]
  }
  const found = built.indexOf(compactNeedle)
  return found < 0 ? -1 : (map[found] ?? -1)
}

export function readableLines(raw: string) {
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
  const merged: string[] = []
  for (const line of lines) {
    const cleaned = line.replace(/^#{1,6}\s*/, "").trim()
    if (!cleaned || /^第[一二三四五六七八九十百0-9]+条$/.test(cleaned)) continue
    if (/^第[一二三四五六七八九十百0-9]+章/.test(cleaned) && cleaned.length < 24) continue
    const prev = merged.at(-1)
    const step = /^[（(][一二三四五六七八九十0-9]+[）)]/.test(cleaned)
    if (prev && !step && !/[。！？；：]$/.test(prev) && prev.length < 140) merged[merged.length - 1] = prev + cleaned
    else merged.push(cleaned)
  }
  return merged.flatMap((line) =>
    line
      .split(/(?<=[。！？；])/)
      .map((part) => part.replace(/\s+/g, "").replace(/[。！？；]$/, "").trim())
      .filter((part) => part.length >= 8),
  )
}
