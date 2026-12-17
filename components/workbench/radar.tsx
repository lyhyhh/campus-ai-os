export function Radar({ items }: { items: { label: string; score: number | null }[] }) {
  const size = 280
  const center = size / 2
  const radius = 96
  if (!items.length) return null
  const point = (index: number, score: number) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / items.length
    return [center + Math.cos(angle) * radius * (score / 100), center + Math.sin(angle) * radius * (score / 100)]
  }
  const polygon = items
    .map((item, index) => point(index, item.score ?? 0).join(","))
    .join(" ")
  const rings = [0.35, 0.65, 1]
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto h-64 w-64">
      {rings.map((ring) => (
        <polygon
          key={ring}
          fill="none"
          stroke="currentColor"
          className="text-zinc-200"
          points={items
            .map((_, index) => {
              const angle = -Math.PI / 2 + (index * 2 * Math.PI) / items.length
              return `${center + Math.cos(angle) * radius * ring},${center + Math.sin(angle) * radius * ring}`
            })
            .join(" ")}
        />
      ))}
      {items.map((item, index) => {
        const [x, y] = point(index, 112)
        return (
          <text key={item.label} x={x} y={y} textAnchor="middle" className="fill-zinc-600 text-[12px]">
            {item.label}
            {item.score === null ? " · 未填" : ` ${item.score}`}
          </text>
        )
      })}
      <polygon points={polygon} className="fill-zinc-900/10 stroke-zinc-900" strokeWidth="1.5" />
    </svg>
  )
}
