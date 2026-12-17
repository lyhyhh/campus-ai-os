"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/components/workbench/api"

type Draft = { title: string; description: string; triggers: string; instructions: string }

const EMPTY_DRAFT: Draft = { title: "", description: "", triggers: "", instructions: "" }

export function SkillPublishDialog({
  open,
  onOpenChange,
  onCreated,
  autoPublish = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
  autoPublish?: boolean
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [saving, setSaving] = useState(false)

  function close() {
    onOpenChange(false)
    setDraft(EMPTY_DRAFT)
  }

  async function submit() {
    const { title, description, triggers, instructions } = draft
    if (!title.trim()) return toast.error("请填写技能名称")
    if (!description.trim()) return toast.error("请填写技能描述")
    if (!instructions.trim()) return toast.error("请填写技能指令")
    if (saving) return
    setSaving(true)
    try {
      const fullDescription = triggers.trim()
        ? `${description.trim()}触发说法：${triggers.trim()}。`
        : description.trim()
      const created = await api<{ skill: { id: string; title: string }; already?: boolean }>("/api/skills", {
        method: "POST",
        body: JSON.stringify({ action: "create", title: title.trim(), description: fullDescription, instructions: instructions.trim() }),
      })
      if (autoPublish) {
        await api("/api/market", { method: "POST", body: JSON.stringify({ action: "publish", id: created.skill.id }) })
        toast.success(`已创建并发布「${created.skill.title}」到技能市场`)
      } else {
        toast.success(`已创建「${created.skill.title}」，可在技能页面发布到市场`)
      }
      close()
      onCreated()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建失败，请检查输入后重试")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) close() }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>创建技能</DialogTitle>
          <DialogDescription>
            {autoPublish
              ? "创建后将直接发布到技能市场，其他用户可以发现并下载。"
              : "创建后进入「我的技能」，可手动发布到技能市场。"}
          </DialogDescription>
        </DialogHeader>
        <label className="block text-xs text-muted-foreground">
          技能名称 *
          <Input className="mt-1" placeholder="例如：活动方案" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </label>
        <label className="block text-xs text-muted-foreground">
          技能描述 *
          <Textarea className="mt-1" placeholder="这个技能做什么、适合什么场景" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
        </label>
        <label className="block text-xs text-muted-foreground">
          触发词（用逗号分隔）
          <Input className="mt-1" placeholder="例如：活动方案, 策划活动, 活动流程" value={draft.triggers} onChange={(e) => setDraft({ ...draft, triggers: e.target.value })} />
        </label>
        <label className="block text-xs text-muted-foreground">
          技能指令 *（Markdown 格式）
          <Textarea className="mt-1 min-h-40 font-mono text-xs" placeholder="# 技能名称&#10;&#10;告诉 AI 具体怎么做这件事……" value={draft.instructions} onChange={(e) => setDraft({ ...draft, instructions: e.target.value })} />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={close}>取消</Button>
          <Button disabled={saving} onClick={() => void submit()}>
            {saving ? "正在创建…" : "创建技能"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}