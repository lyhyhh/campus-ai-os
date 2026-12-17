import { appendLine, exclusive, readJson } from "@/lib/io"
import { feedbackPath, tasksPath } from "@/lib/paths"
import type { DemoUser, Task } from "@/lib/types"

export type FeedbackEntry = {
  userId: string
  taskId: string
  messageIndex: number
  rating: 1 | -1
  /** 被评价回答的前 100 字，便于离线核对，服务端从任务消息里取，不信任客户端。 */
  excerpt: string
  ts: string
}

export async function appendFeedback(user: DemoUser, input: { taskId: string; messageIndex: number; rating: 1 | -1 }) {
  return exclusive(async () => {
    const tasks = await readJson<Task[]>(tasksPath, [])
    const task = tasks.find((item) => item.id === input.taskId && item.id.startsWith(`${user.userId}:`))
    if (!task) throw new Error("找不到这个任务。")
    const message = task.messages[input.messageIndex]
    if (!message || message.role !== "assistant") throw new Error("找不到这条回答。")
    const entry: FeedbackEntry = {
      userId: user.userId,
      taskId: task.id,
      messageIndex: input.messageIndex,
      rating: input.rating,
      excerpt: message.content.slice(0, 100),
      ts: new Date().toISOString(),
    }
    await appendLine(feedbackPath, JSON.stringify(entry))
    return entry
  })
}
