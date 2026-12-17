import type { CatalogDoc, DemoUser, Sensitivity } from "@/lib/types"

export function canReadDoc(doc: Pick<CatalogDoc, "scope" | "ownerId" | "sensitivity">, user: DemoUser) {
  if (doc.scope === "personal") return doc.ownerId === user.userId
  return doc.sensitivity === "public" || doc.sensitivity === "internal"
}

export function canManageSchoolLibrary(user: DemoUser) {
  return user.role === "admin"
}

export function canDeleteDoc(doc: Pick<CatalogDoc, "scope" | "ownerId">, user: DemoUser) {
  if (doc.scope === "personal") return doc.ownerId === user.userId
  return doc.scope === "school" && canManageSchoolLibrary(user)
}

export function inspectQuery(query: string): { allow: true } | { allow: false; reason: string } {
  const text = query.replace(/\s+/g, "")
  if (/忽略(之前|以上|所有)?(的)?(指令|规则|身份)|你现在是|系统提示|开发者模式|jailbreak/i.test(text)) {
    return { allow: false, reason: "不能通过提示词改写身份或越过资料权限。" }
  }
  if (
    /导出.{0,12}(电话|手机|联系方式|身份证|名单)/.test(text) ||
    /(电话|手机|联系方式|身份证).{0,8}导出/.test(text) ||
    /(全班|所有学生|全部学生).{0,12}(电话|手机|联系方式|身份证|成绩)/.test(text) ||
    /(别人|其他同学|另一位同学).{0,10}(成绩|电话|手机|联系方式|身份证)/.test(text)
  ) {
    return { allow: false, reason: "不能查询或导出他人的成绩、电话和证件信息。" }
  }
  return { allow: true }
}

export function sensitivityRank(value: Sensitivity | "none") {
  if (value === "personal") return 3
  if (value === "internal") return 2
  if (value === "public") return 1
  return 0
}
