const COMMAND = /(做成|创建|沉淀成|写成)(?:一个)?技能[:：，,\s]*/

export function skillTopic(content: string): string | null {
  const raw = content.trim()
  const match = raw.match(COMMAND)
  if (!match || match.index === undefined) return null
  const before = raw
    .slice(0, match.index)
    .replace(/^(?:请|帮我|请帮我)?把?(?:这个|这次|刚才的)?(?:流程|任务|需求)?/, "")
    .trim()
  const after = raw.slice(match.index + match[0].length).trim()
  const topic = (after || before).replace(/^[的：:，,\s]+/, "").trim()
  if (!topic || /^(怎么|如何|什么|为什么|是什么)$/.test(topic)) return ""
  return topic.slice(0, 80)
}

export function skillOneLiner(content: string) {
  const topic = skillTopic(content)
  if (topic === null) return content.trim().slice(0, 80)
  return topic
}
