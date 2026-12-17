import { appendLine, exclusive } from "@/lib/io"
import { auditPath } from "@/lib/paths"
import type { AuditEntry, DemoUser } from "@/lib/types"
import { promises as fs } from "fs"

// 审计日志只追加不清理，体积会无限增长；超过 5MB 时轮转，只保留尾部约 2.5MB。
const AUDIT_MAX_BYTES = 5 * 1024 * 1024
const AUDIT_KEEP_BYTES = Math.floor(AUDIT_MAX_BYTES / 2)

async function rotateAuditIfNeeded() {
  let size = 0
  try {
    size = (await fs.stat(auditPath)).size
  } catch {
    return // 日志文件还不存在，追加时会自动创建。
  }
  if (size <= AUDIT_MAX_BYTES) return
  const raw = await fs.readFile(auditPath)
  // 按字节从尾部截取约 2.5MB，再对齐到第一个 \n 之后，保证保留下来的第一行是完整的 JSON 行。
  const tail = raw.subarray(Math.max(0, raw.length - AUDIT_KEEP_BYTES))
  const newline = tail.indexOf(0x0a)
  await fs.writeFile(auditPath, newline >= 0 ? tail.subarray(newline + 1) : tail)
}

export async function writeAudit(
  user: DemoUser,
  entry: Omit<AuditEntry, "id" | "at" | "actorId" | "actorName" | "role">,
) {
  const row: AuditEntry = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    actorId: user.userId,
    actorName: user.name,
    role: user.role,
    ...entry,
  }
  // 轮转与追加走同一条互斥链，避免并发写入在截断与追加之间交叉导致丢行。
  await exclusive(async () => {
    await rotateAuditIfNeeded()
    await appendLine(auditPath, JSON.stringify(row))
  })
  return row
}

function parseAudit(raw: string) {
  const rows: AuditEntry[] = []
  for (const line of raw.split("\n")) {
    if (!line) continue
    try {
      rows.push(JSON.parse(line) as AuditEntry)
    } catch {
      // 跳过损坏的一行，其余记录仍然可追溯。
    }
  }
  return rows
}

export async function readAudit(limit = 200): Promise<AuditEntry[]> {
  try {
    const raw = await fs.readFile(auditPath, "utf8")
    return parseAudit(raw).slice(-limit).reverse()
  } catch {
    return []
  }
}

export async function readAuditReport(limit = 500) {
  try {
    const rows = parseAudit(await fs.readFile(auditPath, "utf8"))
    let allow = 0
    let deny = 0
    for (const row of rows) {
      if (row.decision === "deny") deny += 1
      else allow += 1
    }
    const entries = rows.slice(-limit).reverse()
    return { total: rows.length, allow, deny, entries }
  } catch {
    return { total: 0, allow: 0, deny: 0, entries: [] as AuditEntry[] }
  }
}
