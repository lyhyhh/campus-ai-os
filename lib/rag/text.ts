export function normalize(text: string) {
  return text.replace(/\s+/g, "")
}

export function bigrams(text: string) {
  const compact = normalize(text)
  const grams: string[] = []
  for (let i = 0; i < compact.length - 1; i += 1) {
    const pair = compact.slice(i, i + 2)
    if (/[\u4e00-\u9fff]{2}/.test(pair) || /[a-z0-9]{2}/i.test(pair)) grams.push(pair.toLowerCase())
  }
  return grams
}

export function termFrequency(text: string) {
  const map = new Map<string, number>()
  for (const gram of bigrams(text)) map.set(gram, (map.get(gram) ?? 0) + 1)
  return map
}

export function cosineSparse(left: Map<string, number>, right: Map<string, number>) {
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (const value of left.values()) leftNorm += value * value
  for (const value of right.values()) rightNorm += value * value
  const [small, large] = left.size < right.size ? [left, right] : [right, left]
  for (const [key, value] of small) {
    const other = large.get(key)
    if (other) dot += value * other
  }
  if (!leftNorm || !rightNorm) return 0
  return dot / Math.sqrt(leftNorm * rightNorm)
}

export function cosineDense(left: number[], right: number[]) {
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  const size = Math.min(left.length, right.length)
  for (let index = 0; index < size; index += 1) {
    dot += left[index] * right[index]
    leftNorm += left[index] * left[index]
    rightNorm += right[index] * right[index]
  }
  if (!leftNorm || !rightNorm) return 0
  return dot / Math.sqrt(leftNorm * rightNorm)
}

export function chunkPlainText(text: string) {
  const blocks: { locator: string; text: string }[] = []
  if (text.includes("[[PAGE:")) {
    const matches = [...text.matchAll(/\[\[PAGE:(\d+)\]\]/g)]
    matches.forEach((match, index) => {
      const start = (match.index ?? 0) + match[0].length
      const end = matches[index + 1]?.index ?? text.length
      const body = text.slice(start, end).trim()
      if (body) blocks.push({ locator: `第${match[1]}页`, text: body })
    })
  } else {
    blocks.push({ locator: "全文", text })
  }
  const packed: { locator: string; text: string }[] = []
  for (const block of blocks.length ? blocks : [{ locator: "全文", text }]) {
    const parts = block.text
      .split(/\n{2,}/)
      .map((part) => part.trim())
      .filter(Boolean)
    let buffer = ""
    let piece = 1
    const flush = () => {
      if (buffer.trim().length >= 20) {
        packed.push({
          locator: block.locator === "全文" ? `段落 ${piece}` : `${block.locator} · 片段 ${piece}`,
          text: buffer.trim(),
        })
        piece += 1
      }
      buffer = ""
    }
    for (const part of parts.length ? parts : [block.text]) {
      if ((buffer + "\n" + part).length > 720) flush()
      buffer = buffer ? `${buffer}\n${part}` : part
    }
    flush()
  }
  return packed
}
