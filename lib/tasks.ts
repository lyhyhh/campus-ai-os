import { exclusive, readJson, writeJson } from "@/lib/io"
import { tasksPath } from "@/lib/paths"
import type { ChatMessage, DemoUser, Task } from "@/lib/types"

export async function listTasks(user: DemoUser) {
  const tasks = await readJson<Task[]>(tasksPath, [])
  return tasks
    .filter((task) => task.id.startsWith(`${user.userId}:`))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt))
    .map(forClient)
}

function forClient(task: Task): Task {
  return {
    ...task,
    messages: task.messages.map((message) => ({
      ...message,
      citations: message.citations?.map((citation) => ({ ...citation, text: "" })),
    })),
  }
}

export async function createTask(user: DemoUser, title: string, scene: Task["scene"] = "affairs") {
  return exclusive(async () => {
    const tasks = await readJson<Task[]>(tasksPath, [])
    const task: Task = {
      id: `${user.userId}:${crypto.randomUUID()}`,
      title: title.slice(0, 32) || "新的校园任务",
      pinned: false,
      scene,
      updatedAt: new Date().toISOString(),
      messages: [],
    }
    tasks.unshift(task)
    await writeJson(tasksPath, tasks)
    return task
  })
}

export async function updateTask(user: DemoUser, id: string, patch: { title?: string; pinned?: boolean }) {
  return exclusive(async () => {
    const tasks = await readJson<Task[]>(tasksPath, [])
    const task = tasks.find((item) => item.id === id && item.id.startsWith(`${user.userId}:`))
    if (!task) throw new Error("找不到这个任务。")
    if (patch.title !== undefined) {
      const title = patch.title.trim()
      if (title.length < 1 || title.length > 60) throw new Error("任务标题需要 1–60 个字。")
      task.title = title
    }
    if (typeof patch.pinned === "boolean") task.pinned = patch.pinned
    task.updatedAt = new Date().toISOString()
    await writeJson(tasksPath, tasks)
    return task
  })
}

export async function deleteTask(user: DemoUser, id: string) {
  return exclusive(async () => {
    const tasks = await readJson<Task[]>(tasksPath, [])
    const next = tasks.filter((item) => !(item.id === id && item.id.startsWith(`${user.userId}:`)))
    if (next.length === tasks.length) throw new Error("找不到这个任务。")
    await writeJson(tasksPath, next)
  })
}

export async function appendMessages(user: DemoUser, taskId: string | undefined, titleHint: string, messages: ChatMessage[], scene: Task["scene"]) {
  return exclusive(async () => {
    const tasks = await readJson<Task[]>(tasksPath, [])
    let task = taskId ? tasks.find((item) => item.id === taskId && item.id.startsWith(`${user.userId}:`)) : undefined
    if (!task) {
      task = {
        id: `${user.userId}:${crypto.randomUUID()}`,
        title: titleHint.slice(0, 32) || "新的校园任务",
        pinned: false,
        scene,
        updatedAt: new Date().toISOString(),
        messages: [],
      }
      tasks.unshift(task)
    }
    if (task.messages.length === 0) task.title = titleHint.slice(0, 32) || task.title
    task.messages.push(...messages)
    task.updatedAt = new Date().toISOString()
    await writeJson(tasksPath, tasks)
    return task
  })
}
