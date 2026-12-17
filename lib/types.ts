export type Role = "student" | "teacher" | "visitor" | "admin"
export type ThemePreference = "light" | "dark"
export type FontSizePreference = "sm" | "md" | "lg"
export type ModelChoice = "auto" | "cloud" | "local"

export type UserPreferences = {
  theme: ThemePreference
  fontSize: FontSizePreference
}

export type DemoUser = {
  role: Role
  userId: string
  name: string
  title: string
  phone: string
  bio: string
  preferences: UserPreferences
}

export type Sensitivity = "public" | "internal" | "personal"
export type LibraryScope = "school" | "personal"

export type CatalogDoc = {
  id: string
  fileName: string
  storedName: string
  scope: LibraryScope
  ownerId: string
  ownerName: string
  sensitivity: Sensitivity
  docType: string
  chars: number
  chunkCount: number
  createdAt: string
  redacted?: boolean
}

export type Chunk = {
  id: string
  docId: string
  fileName: string
  scope: LibraryScope
  ownerId: string
  sensitivity: Sensitivity
  docType: string
  text: string
  locator: string
  embedding?: number[]
}

export type Citation = {
  chunkId: string
  docId: string
  fileName: string
  locator: string
  excerpt: string
  quote: string
  text: string
  sensitivity: Sensitivity
  sourceName: string
  redacted: boolean
}

export type SkillSource = "builtin" | "created" | "upload"

export type SkillRecord = {
  id: string
  source: SkillSource
  enabled: boolean
  installedAt: string
  ownerId?: string
  /** 安装记录所属用户；"*" 表示全局默认。 */
  userId?: string
}

export type SkillSummary = {
  id: string
  title: string
  description: string
  source: SkillSource
  enabled: boolean
  installed: boolean
  mine?: boolean
  /** 内置默认技能：全员强制启用，不能停用或移除。 */
  locked?: boolean
  /** 从技能市场下载到当前账号，不是自己创建的。 */
  fromMarket?: boolean
  published?: boolean
  /** 已下载，但作者已下架。 */
  withdrawn?: boolean
  authorName?: string
  publishedAt?: string
}

export type Course = {
  name: string
  score: number
  credit: number
}

export type Profile = {
  name: string
  studentNo: string
  major: string
  gradeYear: string
  gpa: number | null
  creditsEarned: number | null
  creditsRequired: number | null
  attendanceRate: number | null
  weeklyHours: number | null
  goal: string
  strengths: string
  weaknesses: string
  courses: Course[]
  extra: Record<string, string>
}

export type StudyWeek = {
  week: number
  focus: string
  actions: string[]
}

export type DnaNode = {
  id: string
  label: string
  score: number | null
  group: "core" | "strand" | "course" | "goal"
}

export type DnaGraph = {
  nodes: DnaNode[]
  links: { from: string; to: string }[]
}

export type Portrait = {
  radar: { label: string; score: number | null }[]
  risk: "高" | "中" | "低" | "依据不足"
  riskReasons: string[]
  thresholdNote: string
  plan: StudyWeek[]
  planNote: string
  missing: string[]
  dna: DnaGraph
}

export type RiskSummary = {
  name: string
  studentNo: string
  major: string
  risk: Portrait["risk"]
  riskReasons: string[]
}

export type Artifact = {
  kind: "checklist" | "plan" | "risk" | "note"
  title: string
  markdown: string
}

export type RouteKind =
  | "cloud"
  | "campus-local"
  | "blocked"
  | "unconfigured"
  | "refused"
  | "local-only"
  | "skill"

export type ChatMessage = {
  id: string
  role: "user" | "assistant"
  content: string
  createdAt: string
  citations?: Citation[]
  skills?: { id: string; title: string }[]
  route?: RouteKind
  sensitivity?: Sensitivity | "none"
  latencyMs?: number
  denied?: boolean
  artifacts?: Artifact[]
}

export type Task = {
  id: string
  title: string
  pinned: boolean
  scene: "affairs" | "study"
  updatedAt: string
  messages: ChatMessage[]
}

export type AuditEntry = {
  id: string
  at: string
  actorId: string
  actorName: string
  role: Role
  action: string
  resource: string
  scope: string
  sensitivity: string
  route: string
  decision: "allow" | "deny"
  latencyMs: number
  skillIds: string[]
  citationIds: string[]
  detail: string
}
