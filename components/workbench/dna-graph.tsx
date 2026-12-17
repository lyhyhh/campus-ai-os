import type { DnaGraph } from "@/lib/types"

const strandAnchor: Record<string, { x: number; y: number }> = {
  knowledge: { x: 150, y: 78 },
  practice: { x: 470, y: 78 },
  effort: { x: 470, y: 250 },
  potential: { x: 150, y: 250 },
}

const strandHint: Record<string, string> = {
  knowledge: "知识基础：课程成绩按学分加权平均；没有课程时按绩点折算（0-100，大于 4 的绩点按 5 分制折算）",
  practice: "实践能力：实训/实验/实践/课程设计类课程的平均分；没有这类课时按知识基础的 92% 估算（0-100）",
  effort: "学习投入：出勤率占 65%，每周可用学习时长占 35%（0-100）",
  potential: "发展潜力：由知识基础、学习目标和自述优势估算（0-100）",
}

const courseTop = 48
const courseGap = 46

export function DnaGraphView({ dna }: { dna: DnaGraph }) {
  const core = { x: 310, y: 164 }
  const courses = dna.nodes.filter((node) => node.group === "course")
  const height = Math.max(380, courseTop + Math.max(0, courses.length - 1) * courseGap + 58)
  const position = (id: string, index = 0) => {
    if (id === "core") return core
    if (strandAnchor[id]) return strandAnchor[id]
    if (id === "goal") return { x: 150, y: 332 }
    return { x: 548, y: courseTop + index * courseGap }
  }
  const points = new Map(
    dna.nodes.map((node) => {
      const courseIndex = courses.findIndex((item) => item.id === node.id)
      return [node.id, position(node.id, courseIndex === -1 ? 0 : courseIndex)] as const
    }),
  )
  const hint = (node: DnaGraph["nodes"][number]) => {
    if (node.group === "core") return `${node.label}：图谱中心，四条链都从这里展开。`
    if (node.group === "strand") return `${strandHint[node.id] ?? node.label}。当前：${node.score === null ? "未填" : `${node.score} 分`}。`
    if (node.group === "course") return `课程《${node.label}》：成绩 ${node.score ?? "未填"} 分，按学分计入知识基础。`
    return `学习目标：${node.label}。填写目标会给发展潜力加分。`
  }

  return (
    <svg viewBox={`0 0 620 ${height}`} className="h-auto w-full">
      {dna.links.map((link) => {
        const from = points.get(link.from)
        const to = points.get(link.to)
        if (!from || !to) return null
        return <line key={`${link.from}-${link.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="stroke-zinc-300" strokeWidth="1.5" />
      })}
      {dna.nodes.map((node) => {
        const point = points.get(node.id)
        if (!point) return null
        const wide = node.group === "course" || node.group === "goal"
        return (
          <g key={node.id}>
            <title>{hint(node)}</title>
            <rect x={point.x - (wide ? 54 : 46)} y={point.y - 18} width={wide ? 108 : 92} height="36" rx="18" className={node.group === "core" ? "fill-zinc-950" : "fill-white stroke-zinc-300"} strokeWidth="1" />
            <text x={point.x} y={point.y - 1} textAnchor="middle" className={node.group === "core" ? "fill-white text-[11px]" : "fill-zinc-800 text-[11px]"}>
              {node.label.slice(0, 8)}
            </text>
            <text x={point.x} y={point.y + 12} textAnchor="middle" className={node.group === "core" ? "fill-zinc-300 text-[10px]" : "fill-zinc-500 text-[10px]"}>
              {node.score === null ? (node.group === "core" ? "图谱" : "未填") : node.score}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
