import { briefAnswer, relevantCitations } from "@/lib/chat/brief"
import { inspectQuery, sensitivityRank } from "@/lib/access"
import { writeAudit } from "@/lib/audit"
import { hitsToCitations, searchFederation } from "@/lib/federation/store"
import { searchLibrary } from "@/lib/library/store"
import { effectiveModels, pickEndpoint, requestIsSensitive, type EndpointKind } from "@/lib/model/config"
import { chatComplete, chatCompleteStream } from "@/lib/model/openai"
import { readOwnProfile } from "@/lib/portrait/store"
import { redactCampusText } from "@/lib/privacy/redact"
import { portraitMarkdown } from "@/lib/portrait/engine"
import { skillTopic } from "@/lib/skills/intent"
import { createSkill, draftSkill, selectSkills, skillReferenceBlock, type SkillFile } from "@/lib/skills/registry"
import { searchWeb, type WebSearchResult } from "@/lib/search/search"
import { appendMessages } from "@/lib/tasks"
import type { Artifact, ChatMessage as StoredChatMessage, Citation, DemoUser, ModelChoice, RouteKind, Sensitivity, Task } from "@/lib/types"

type WebCitation = Citation & { source: "web"; url: string }

export type ProcessMeta = {
  skills: { id: string; title: string }[]
  retrieval: { hits: number; files: string[] }
  route: string
  durationMs: number
  searched: boolean
}

type ChatMessage = Omit<StoredChatMessage, "citations"> & {
  basis?: "knowledge" | "general"
  citations?: (Citation | WebCitation)[]
  meta?: ProcessMeta
}

export type ChatStreamMeta = {
  basis: "knowledge" | "general"
  citations: NonNullable<ChatMessage["citations"]>
  meta: ProcessMeta
  taskId: string | null
}

const GROUNDED_SKILLS = new Set(["answering-policy", "building-checklist", "recommending-materials"])

export async function runChat(input: {
  user: DemoUser
  content: string
  skillIds?: string[]
  taskId?: string
  scene?: Task["scene"]
  modelChoice?: ModelChoice
  persist?: boolean
  onDelta?: (text: string) => void
  onMeta?: (meta: ChatStreamMeta) => void
}) {
  const started = Date.now()
  const content = input.content.trim()
  if (!content) throw new Error("请先写下要处理的校园事务。")
  const scene = input.scene ?? "affairs"
  const inspection = inspectQuery(content)
  if (!inspection.allow) {
    const message = assistantMessage(content, inspection.reason, {
      route: "blocked",
      denied: true,
      latencyMs: Date.now() - started,
    })
    const task = input.persist === false ? null : await persistPair(input.user, input.taskId, content, message, scene)
    await writeAudit(input.user, auditFrom(message, "chat", content, "deny"))
    return { task, message, createdSkill: null }
  }

  const topic = skillTopic(content)
  if (topic !== null) {
    if (input.user.role === "visitor") {
      const message = assistantMessage(content, "访客仅可浏览和提问，不能创建技能。", {
        route: "blocked",
        denied: true,
        latencyMs: Date.now() - started,
      })
      const task = input.persist === false ? null : await persistPair(input.user, input.taskId, content, message, scene)
      await writeAudit(input.user, auditFrom(message, "chat", content, "deny"))
      return { task, message, createdSkill: null }
    }
    if (topic.length < 2) {
      const message = assistantMessage(content, "要写成技能的话，请写清它要完成的事。例如：把整理请假材料做成技能。", {
        route: "skill",
        latencyMs: Date.now() - started,
      })
      const result = await finish(input, content, message, scene)
      return { ...result, createdSkill: null }
    }
    try {
      const skill = await createSkill(draftSkill({ oneLiner: topic }), input.user.userId)
      const message = assistantMessage(
        content,
        skill.already
          ? `技能「${skill.title}」已经在列表里，没有重复添加。输入 / 就能调用。`
          : `已创建技能「${skill.title}」，并放进「技能」。在输入框输入 / 就能调用。\n\n${skill.description}`,
        { route: "skill", latencyMs: Date.now() - started },
      )
      const result = await finish(input, content, message, scene)
      return { ...result, createdSkill: { id: skill.id, title: skill.title } }
    } catch (error) {
      console.error("创建技能失败：", error)
      const message = assistantMessage(content, "技能创建失败，请稍后再试。", {
        route: "skill",
        latencyMs: Date.now() - started,
      })
      const result = await finish(input, content, message, scene)
      return { ...result, createdSkill: null }
    }
  }

  const skills = await attachReferences(await selectSkills(content, input.skillIds ?? [], input.user))
  const profileBundle = await readOwnProfile(input.user)
  const needsEvidence = skills.some((skill) => GROUNDED_SKILLS.has(skill.id))
  const needsPortrait = skills.some((skill) => skill.id === "planning-study" || skill.id === "warning-academic-risk")
  let citations = await searchLibrary(input.user, content)
  const asksProfile = requestIsSensitive(content, [], false)
  const includeProfile = Boolean(profileBundle && (needsPortrait || asksProfile))
  const sensitive = requestIsSensitive(content, citations, includeProfile)
  if (!sensitive && /跨校|联邦|其他学校|外校|兄弟院校/.test(content)) {
    const remote = await searchFederation(content).catch(() => null)
    if (remote) citations = [...citations, ...hitsToCitations(remote.nodes.slice(1).flatMap((node) => node.hits))]
  }
  const sensitivity = resolveSensitivity(content, citations)
  citations = relevantCitations(content, citations)
  const portraitText = profileBundle && includeProfile ? portraitMarkdown(profileBundle.profile, profileBundle.portrait) : ""

  if (needsPortrait && !profileBundle) {
    const message = assistantMessage(
      content,
      "还没有你的学业信息。请先在「学业DNA」里填写或导入课程、出勤和目标，再生成学习计划或风险估算。",
      { route: "refused", skills, citations, sensitivity, latencyMs: Date.now() - started },
    )
    return finish(input, content, message, scene)
  }

  if (needsEvidence && citations.length === 0) {
    const message = assistantMessage(content, "未在已导入资料中找到依据，所以不能回答具体规定或开出办事清单。请先导入对应的学生手册、规章制度或办事指南。", {
      route: "refused",
      skills,
      citations,
      sensitivity,
      latencyMs: Date.now() - started,
    })
    return finish(input, content, message, scene)
  }

  const choice = input.modelChoice ?? "auto"
  const { cloud, local } = await effectiveModels()
  const endpoint = pickEndpoint(sensitive, cloud, local, choice)
  const general = citations.length === 0 && !sensitive && choice !== "local"
  if (!endpoint) {
    const answer = answerWithoutModel(content, choice, sensitive, citations, portraitText)
    const message = assistantMessage(content, answer, {
      route: sensitive || choice === "local" ? "local-only" : "unconfigured",
      skills,
      citations,
      sensitivity,
      latencyMs: Date.now() - started,
      artifacts: artifactsFrom(skills, answer),
    })
    return finish(input, content, message, scene)
  }

  const webResults = general ? await searchWeb(redactCampusText(content)) : []
  const webCitations = webResults.map(webCitationFrom)
  const allCitations = [...citations, ...webCitations]

  const knowledgeHits = allCitations.filter((citation) => !("source" in citation))
  input.onMeta?.({
    basis: knowledgeHits.length ? "knowledge" : "general",
    citations: allCitations,
    meta: {
      skills: skills.map((skill) => ({ id: skill.id, title: skill.title })),
      retrieval: { hits: knowledgeHits.length, files: [...new Set(knowledgeHits.map((citation) => citation.fileName))] },
      route: endpoint.kind,
      durationMs: Date.now() - started,
      searched: webCitations.length > 0,
    },
    taskId: input.taskId ?? null,
  })

  try {
    const messages: { role: "system" | "user"; content: string }[] = [
      {
        role: "system",
        content: general
          ? generalSystemPrompt(skills, webResults)
          : systemPrompt(skills, citations, endpoint.kind === "campus-local" ? portraitText : ""),
      },
      { role: "user", content: endpoint.kind === "cloud" ? redactCampusText(content) : content },
    ]
    let completionContent: string
    let route: EndpointKind
    if (input.onDelta) {
      completionContent = await chatCompleteStream(endpoint, messages, input.onDelta)
      route = endpoint.kind
    } else {
      const completion = await chatComplete(messages, endpoint)
      completionContent = completion.content
      route = completion.route
    }
    const held = choice === "cloud" && sensitive ? "你选择了云端模型，但这条请求包含个人学业或内部资料，已改由校园本地模型处理，没有外发。\n\n" : ""
    const message = assistantMessage(content, held + completionContent, {
      route,
      skills,
      citations: allCitations,
      sensitivity,
      searched: webCitations.length > 0,
      latencyMs: Date.now() - started,
      artifacts: artifactsFrom(skills, completionContent),
    })
    return finish(input, content, message, scene)
  } catch (error) {
    console.error("模型调用失败：", error)
    const message = assistantMessage(content, "AI 暂时无法回答，请稍后再试。", {
      route: "unconfigured",
      skills,
      citations,
      sensitivity,
      basis: "general",
      latencyMs: Date.now() - started,
    })
    return finish(input, content, message, scene)
  }
}

async function finish(
  input: { user: DemoUser; taskId?: string; persist?: boolean },
  content: string,
  message: ChatMessage,
  scene: Task["scene"],
) {
  const task = input.persist === false ? null : await persistPair(input.user, input.taskId, content, message, scene)
  await writeAudit(input.user, auditFrom(message, "chat", content, "allow"))
  return { task, message, createdSkill: null }
}

function resolveSensitivity(content: string, citations: { sensitivity: Sensitivity }[]): Sensitivity | "none" {
  const text = content.replace(/\s+/g, "")
  if (/我的成绩|我的画像|出勤|学习计划|学业风险/.test(text)) return "personal"
  let current: Sensitivity | "none" = citations.length ? "public" : "none"
  for (const citation of citations) {
    if (sensitivityRank(citation.sensitivity) > sensitivityRank(current)) current = citation.sensitivity
  }
  return current
}

async function attachReferences(skills: SkillFile[]) {
  return Promise.all(
    skills.map(async (skill) => {
      const references = await skillReferenceBlock(skill.directory)
      return references ? { ...skill, body: `${skill.body}\n\n${references}` } : skill
    }),
  )
}

function systemPrompt(skills: SkillFile[], citations: Citation[], portrait: string) {
  const skillText = skills
    .map((skill) => `技能 ${skill.title}（${skill.id}）\n${skill.body}`)
    .join("\n\n")
  const sources = citations
    .map((citation, index) => `[${index + 1}] ${citation.sourceName} 【${citation.fileName}】${citation.locator}\n${citation.quote || citation.text}`)
    .join("\n\n")
  return [
    "你是校园智能助手。只根据下面已导入资料的检索原文和用户提交的学业信息回答。",
    "用自己的话把规定说清楚。先用两三句直接回答能不能办、关键条件是什么，再按条件、材料、时限、办理人、例外和后果分条写。每条一句话，把这个问题真正要办的事写全。",
    "不要整段抄检索原文，不要在回答里重复文件名、条款位置或右侧已经展示的原文。回答下方和右侧会列出依据。",
    "资料没有写到的规定、电话、日期和处罚，直接说明资料未写明，不要编造，也不要还原已脱敏的号码。",
    "已加载技能若是在起草通知、纪要、周报、邮件、活动方案，或在润色、校对、翻译，内容只来自用户这次给出的文字。缺的时间、电话、负责人和批准状态写「用户未提供」。这类成稿不是学校规定。",
    "不要提供他人的成绩、电话或证件信息。学业风险等级是助手的临时估算，不是学校预警、处分或评优结论。",
    "回答务必精简：先用一两句说清结论，再分条列要点，每条一句话、最多 6 条；「资料未写明或未覆盖」的内容最多 3 条，合并成一句话说明。不要整段复述原文，右侧已经展示原文。",
    skillText ? `已加载技能：\n${skillText}` : "本次没有加载技能，按资料问答处理。",
    portrait ? `用户本人提交的学业信息：\n${portrait}` : "用户尚未提交学业信息。",
    sources ? `检索原文：\n${sources}` : "本次没有检索到可见资料。",
  ].join("\n\n")
}

function generalSystemPrompt(skills: SkillFile[], webResults: WebSearchResult[]) {
  const skillText = skills
    .map((skill) => `技能 ${skill.title}（${skill.id}）\n${skill.body}`)
    .join("\n\n")
  const webText = webResults
    .map((item, index) => `[网${index + 1}] ${item.title}\n${item.url}\n${item.content}`)
    .join("\n\n")
  return [
    "你是校园智能助手。这次没有检索到任何校方资料，你给出的是基于常识的通用建议，不是校方规定。",
    "先直接回应问题，再分条列出通常的做法或注意事项，每条一句话，保持简洁实用。",
    "不得冒充校规：不要编造文件名、条款编号、部门电话、办理时限或处罚标准。涉及学校具体规定时，写明「学校资料未收录此项，请以学校官方通知或辅导员答复为准」。",
    "不要提供他人的成绩、电话或证件信息。",
    "回答务必精简：先用一两句说清结论，要点每条一句话、最多 6 条；「未写明或未覆盖」的说明最多 3 条，合并成一句话。不要整段复述网络资料或用户给出的原文。",
    webText
      ? `下面是联网搜索到的网络资料，可作为参考。用到其中内容时在句末标注来源，格式为（来源：标题 链接）。\n网络资料：\n${webText}`
      : "",
    skillText ? `已加载技能：\n${skillText}` : "本次没有加载技能。",
  ]
    .filter(Boolean)
    .join("\n\n")
}

function webCitationFrom(result: WebSearchResult, index: number): WebCitation {
  let locator = result.url
  try {
    locator = new URL(result.url).host
  } catch {
    // 保留原始链接
  }
  return {
    chunkId: `web-${index + 1}`,
    docId: "web",
    fileName: result.title,
    locator,
    excerpt: result.content.slice(0, 160),
    quote: result.content,
    text: result.content,
    sensitivity: "public",
    sourceName: "网络资料",
    redacted: false,
    source: "web",
    url: result.url,
  }
}

function answerWithoutModel(query: string, choice: ModelChoice, sensitive: boolean, citations: Citation[], portrait: string) {
  const sources = citations.map((citation) => ({ fileName: citation.fileName, text: citation.text, quote: citation.quote }))
  if (sensitive && choice === "cloud") {
    return joinAnswer("你选择了云端模型，但这条内容包含个人或内部资料，没有外发。", briefAnswer(query, sources), portrait)
  }
  if (sensitive) return joinAnswer("这条包含个人或内部资料，没有送到云端。", briefAnswer(query, sources), portrait)
  if (choice === "local") {
    return joinAnswer("校园本地模型还没配好，这条内容没有改送到云端。", briefAnswer(query, sources), portrait)
  }
  if (choice === "cloud") {
    return "云端模型的密钥或模型名还不完整。请到「模型」页粘贴 API Key 后再试。"
  }
  if (portrait && !citations.length) return `模型还没接上。下面只保留你提交的学业信息，没有改写成校规。\n\n${portrait}`
  if (!citations.length) return "模型还没接上，已导入的资料里也没有对上的内容。我不会编造学校规定。"
  return briefAnswer(query, sources, "模型还没接上，下面按资料整理要点，没有再改写。")
}

function joinAnswer(note: string, brief: string, portrait: string) {
  return [note, brief, portrait ? `学业信息只在本地保留：\n${portrait}` : ""].filter(Boolean).join("\n\n")
}

function artifactsFrom(skills: SkillFile[], answer: string): Artifact[] {
  return skills
    .filter((skill) => skill.id === "building-checklist" || skill.id === "planning-study" || skill.id === "warning-academic-risk")
    .map((skill) => ({
      kind: skill.id === "building-checklist" ? "checklist" : skill.id === "planning-study" ? "plan" : "risk",
      title: skill.title,
      markdown: answer,
    }))
}

function assistantMessage(
  _content: string,
  answer: string,
  extra: {
    route: RouteKind
    denied?: boolean
    skills?: SkillFile[]
    citations?: ChatMessage["citations"]
    sensitivity?: Sensitivity | "none"
    basis?: "knowledge" | "general"
    searched?: boolean
    latencyMs: number
    artifacts?: Artifact[]
  },
): ChatMessage {
  const skills = (extra.skills ?? []).map((skill) => ({ id: skill.id, title: skill.title }))
  const knowledge = (extra.citations ?? []).filter((citation) => !("source" in citation))
  return {
    id: crypto.randomUUID(),
    role: "assistant",
    content: answer,
    createdAt: new Date().toISOString(),
    citations: extra.citations ?? [],
    skills,
    route: extra.route,
    sensitivity: extra.sensitivity ?? "none",
    basis: extra.basis ?? (knowledge.length ? "knowledge" : "general"),
    latencyMs: extra.latencyMs,
    denied: extra.denied ?? false,
    artifacts: extra.artifacts ?? [],
    meta: {
      skills,
      retrieval: { hits: knowledge.length, files: [...new Set(knowledge.map((citation) => citation.fileName))] },
      route: extra.route,
      durationMs: extra.latencyMs,
      searched: extra.searched ?? false,
    },
  }
}

async function persistPair(user: DemoUser, taskId: string | undefined, content: string, message: ChatMessage, scene: Task["scene"]) {
  const userMessage: ChatMessage = {
    id: crypto.randomUUID(),
    role: "user",
    content,
    createdAt: new Date().toISOString(),
  }
  return appendMessages(user, taskId, content, [userMessage, message], scene)
}

function auditFrom(message: ChatMessage, action: string, resource: string, decision: "allow" | "deny") {
  return {
    action,
    resource: resource.slice(0, 80),
    scope: "chat",
    sensitivity: message.sensitivity ?? "none",
    route: message.route ?? "",
    decision,
    latencyMs: message.latencyMs ?? 0,
    skillIds: (message.skills ?? []).map((skill) => skill.id),
    citationIds: (message.citations ?? []).map((citation) => citation.chunkId),
    detail: message.denied ? message.content : (message.skills ?? []).map((skill) => skill.title).join("、"),
  }
}
