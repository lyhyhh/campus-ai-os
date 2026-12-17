export function MarkdownView({ text }: { text: string }) {
  const blocks = parseBlocks(text)
  return (
    <div className="space-y-2 text-sm leading-6">
      {blocks.map((block, index) => {
        if (block.kind === "h") {
          const Tag = block.level === 1 ? "h2" : "h3"
          return (
            <Tag key={index} className={block.level === 1 ? "text-base font-semibold" : "text-sm font-semibold"}>
              {inline(block.text)}
            </Tag>
          )
        }
        if (block.kind === "ul" || block.kind === "ol") {
          const Tag = block.kind
          return (
            <Tag key={index} className={block.kind === "ul" ? "list-disc space-y-1 pl-5" : "list-decimal space-y-1 pl-5"}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{inline(item)}</li>
              ))}
            </Tag>
          )
        }
        if (block.kind === "p") return <p key={index}>{inline(block.text)}</p>
        return null
      })}
    </div>
  )
}

function parseBlocks(text: string) {
  const blocks: ({ kind: "p"; text: string } | { kind: "h"; level: 1 | 2; text: string } | { kind: "ul" | "ol"; items: string[] })[] = []
  let list: { kind: "ul" | "ol"; items: string[] } | null = null
  const flush = () => {
    if (!list) return
    blocks.push(list)
    list = null
  }
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const trimmed = line.trim()
    if (!trimmed || /^(---|\*\*\*|___)$/.test(trimmed)) {
      flush()
      continue
    }
    const quoted = trimmed.startsWith(">") ? trimmed.replace(/^>\s?/, "") : trimmed
    if (quoted !== trimmed) {
      flush()
      blocks.push({ kind: "p", text: quoted })
      continue
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed)
    if (heading) {
      flush()
      blocks.push({ kind: "h", level: heading[1].length === 1 ? 1 : 2, text: heading[2] })
      continue
    }
    const bullet = /^[-*]\s+(.+)$/.exec(trimmed)
    if (bullet) {
      if (!list || list.kind !== "ul") {
        flush()
        list = { kind: "ul", items: [] }
      }
      list.items.push(bullet[1])
      continue
    }
    const ordered = /^\d+[.)]\s+(.+)$/.exec(trimmed)
    if (ordered) {
      if (!list || list.kind !== "ol") {
        flush()
        list = { kind: "ol", items: [] }
      }
      list.items.push(ordered[1])
      continue
    }
    flush()
    blocks.push({ kind: "p", text: trimmed })
  }
  flush()
  return blocks
}

function inline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean)
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.startsWith("`") && part.endsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>
    return <span key={index}>{part}</span>
  })
}
