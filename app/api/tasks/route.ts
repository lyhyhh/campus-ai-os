import { NextResponse } from "next/server"
import { appendFeedback } from "@/lib/feedback"
import { readSession } from "@/lib/session"
import { createTask, deleteTask, listTasks, updateTask } from "@/lib/tasks"
import type { Task } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function GET() {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  return NextResponse.json({ tasks: await listTasks(user) })
}

export async function POST(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  const body = (await request.json().catch(() => ({}))) as {
    action?: string
    title?: string
    scene?: Task["scene"]
    taskId?: string
    messageIndex?: number
    rating?: 1 | -1
  }
  if (body.action === "feedback") {
    if (!body.taskId) return NextResponse.json({ error: "缺少任务编号。" }, { status: 400 })
    if (typeof body.messageIndex !== "number" || !Number.isInteger(body.messageIndex) || body.messageIndex < 0) {
      return NextResponse.json({ error: "消息序号无效。" }, { status: 400 })
    }
    if (body.rating !== 1 && body.rating !== -1) return NextResponse.json({ error: "评分无效。" }, { status: 400 })
    try {
      await appendFeedback(user, { taskId: body.taskId, messageIndex: body.messageIndex, rating: body.rating })
      return NextResponse.json({ ok: true })
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "反馈没有保存" }, { status: 400 })
    }
  }
  const task = await createTask(user, body.title || "新的校园任务", body.scene ?? "affairs")
  return NextResponse.json({ task })
}

export async function PATCH(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  try {
    const body = (await request.json()) as { id?: string; title?: string; pinned?: boolean }
    if (!body.id) return NextResponse.json({ error: "缺少任务编号。" }, { status: 400 })
    const task = await updateTask(user, body.id, body)
    return NextResponse.json({ task })
  } catch (error) {
    const message = error instanceof Error ? error.message : "更新失败"
    return NextResponse.json({ error: message }, { status: message.includes("找不到") ? 404 : 400 })
  }
}

export async function DELETE(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  try {
    const body = (await request.json()) as { id?: string }
    if (!body.id) return NextResponse.json({ error: "缺少任务编号。" }, { status: 400 })
    await deleteTask(user, body.id)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "删除失败" }, { status: 400 })
  }
}
