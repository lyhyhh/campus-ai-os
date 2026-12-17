import { NextResponse } from "next/server"
import { runChat } from "@/lib/chat/run"
import { readSession } from "@/lib/session"
import type { ModelChoice, Task } from "@/lib/types"

export const dynamic = "force-dynamic"

const encoder = new TextEncoder()

export async function POST(request: Request) {
  const user = await readSession()
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  const body = (await request.json().catch(() => null)) as {
    content?: string
    skillIds?: string[]
    taskId?: string
    scene?: Task["scene"]
    modelChoice?: ModelChoice
  } | null
  if (!body) return NextResponse.json({ error: "请求格式不正确。" }, { status: 400 })
  const modelChoice: ModelChoice = body.modelChoice === "cloud" || body.modelChoice === "local" ? body.modelChoice : "auto"
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`))
      }
      let metaSent = false
      try {
        const result = await runChat({
          user,
          content: body.content ?? "",
          skillIds: body.skillIds ?? [],
          taskId: body.taskId,
          scene: body.scene,
          modelChoice,
          persist: true,
          onMeta: (meta) => {
            metaSent = true
            send({ type: "meta", ...meta })
          },
          onDelta: (text) => send({ type: "delta", text }),
        })
        if (!metaSent) {
          send({
            type: "meta",
            basis: result.message.basis ?? "general",
            citations: result.message.citations ?? [],
            meta: result.message.meta ?? null,
            taskId: result.task?.id ?? body.taskId ?? null,
          })
        }
        send({ type: "done", message: result.message, task: result.task, createdSkill: result.createdSkill ?? null })
      } catch {
        try {
          send({ type: "error", error: "回答生成失败，请稍后重试。" })
        } catch {
          // 客户端已断开，忽略
        }
      } finally {
        try {
          controller.close()
        } catch {
          // 流已关闭
        }
      }
    },
  })
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  })
}
