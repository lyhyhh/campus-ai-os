import { defaultPreferences } from "@/lib/auth/preferences"
import type { DemoUser, Role } from "@/lib/types"

const profile = { phone: "", bio: "", preferences: defaultPreferences() }

export const USERS: Record<Role, DemoUser> = {
  student: {
    role: "student",
    userId: "s-20230018",
    name: "陈予安",
    title: "学生",
    ...profile,
  },
  teacher: {
    role: "teacher",
    userId: "t-1008",
    name: "林知夏",
    title: "教师",
    ...profile,
  },
  visitor: {
    role: "visitor",
    userId: "guest",
    name: "访客",
    title: "访客",
    ...profile,
  },
  admin: {
    role: "admin",
    userId: "a-1001",
    name: "系统管理员",
    title: "管理员",
    ...profile,
  },
}

export function findUser(role: string): DemoUser | null {
  if (role === "student" || role === "teacher" || role === "visitor" || role === "admin") {
    return USERS[role]
  }
  return null
}
