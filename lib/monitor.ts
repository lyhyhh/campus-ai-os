import { readAuditReport } from "@/lib/audit"
import { listAccounts } from "@/lib/auth/accounts"
import { readJson } from "@/lib/io"
import { catalogPath, federationPath, installedSkillsPath, tasksPath } from "@/lib/paths"
import { modelStatus } from "@/lib/model/config"
import type { CatalogDoc, Role, SkillRecord, Task } from "@/lib/types"

const roles: Role[] = ["student", "teacher", "visitor", "admin"]

type FederationFile = {
  nodeName?: string
  peers?: { id?: string; name?: string; enabled?: boolean }[]
}

export async function monitorSnapshot() {
  const [status, accounts, audit, docs, skills, tasks, federation] = await Promise.all([
    modelStatus(),
    listAccounts(),
    readAuditReport(500),
    readJson<CatalogDoc[]>(catalogPath, []),
    readJson<SkillRecord[]>(installedSkillsPath, []),
    readJson<Task[]>(tasksPath, []),
    readJson<FederationFile | null>(federationPath, null),
  ])
  const byRole = Object.fromEntries(roles.map((role) => [role, accounts.filter((account) => account.role === role).length])) as Record<Role, number>
  const peers = federation?.peers ?? []
  return {
    generatedAt: new Date().toISOString(),
    health: {
      cloud: { configured: status.llmConfigured, model: status.llmModel },
      local: { configured: status.localConfigured, model: status.localModel },
      embedding: { configured: status.embeddingConfigured },
      warning: status.warning,
    },
    accounts: { total: accounts.length, byRole },
    federation: {
      nodeName: federation?.nodeName || "本校",
      peerCount: peers.length,
      enabledPeers: peers.filter((peer) => peer.enabled !== false).length,
      ready: Boolean(federation?.nodeName || peers.length),
    },
    library: { documents: docs.length },
    skills: {
      installed: skills.length,
      enabled: skills.filter((skill) => skill.enabled).length,
    },
    tasks: { total: tasks.length },
    audit: {
      total: audit.total,
      allow: audit.allow,
      deny: audit.deny,
      shown: audit.entries.length,
      entries: audit.entries,
    },
  }
}
