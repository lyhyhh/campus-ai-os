/**
 * Campus AI 小猫咪 — 手绘风吉祥物
 * 大头 + 小身体，乖乖坐着的可爱小猫
 * variant: none=无配件, glasses=黑色细框眼镜
 */
export function CampusCat({
  size = 64,
  variant = "none",
  className = "",
}: {
  size?: number
  variant?: "none" | "glasses"
  className?: string
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Campus AI 小助手"
    >
      {/* 尾巴 — 软软地绕到身侧 */}
      <path
        d="M68 95 C78 92, 88 85, 90 75 C91 70, 88 66, 84 68"
        stroke="#8b8ec7"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />

      {/* 身体 — 小小的，坐着的姿态 */}
      <path
        d="M42 80 C40 82, 38 92, 42 96 C46 100, 74 100, 78 96 C82 92, 80 82, 78 80"
        fill="#f0eef9"
        stroke="#8b8ec7"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* 左前爪 — 放在身体前面 */}
      <path
        d="M44 92 C42 94, 40 98, 44 100 C48 102, 52 100, 52 98"
        fill="#f8f7fd"
        stroke="#8b8ec7"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* 右前爪 */}
      <path
        d="M76 92 C78 94, 80 98, 76 100 C72 102, 68 100, 68 98"
        fill="#f8f7fd"
        stroke="#8b8ec7"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* 头 — 大大的、圆润的 */}
      <path
        d="M22 55 C20 38, 28 18, 42 14 C50 12, 56 12, 60 12 C64 12, 70 12, 78 14 C92 18, 100 38, 98 55 C100 70, 90 82, 78 84 C70 86, 50 86, 42 84 C30 82, 20 70, 22 55Z"
        fill="#f8f7fd"
        stroke="#8b8ec7"
        strokeWidth="2.5"
        strokeLinecap="round"
      />

      {/* 左耳 — 宽短三角猫耳 */}
      <path
        d="M22 38 C21 32, 19 24, 24 16 C27 11, 33 14, 39 22 C42 28, 43 34, 43 38"
        fill="#f0eef9"
        stroke="#8b8ec7"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 右耳 */}
      <path
        d="M98 38 C99 32, 101 24, 96 16 C93 11, 87 14, 81 22 C78 28, 77 34, 77 38"
        fill="#f0eef9"
        stroke="#8b8ec7"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 耳朵内侧 — 淡粉紫 */}
      <path d="M25 36 C24 30, 22 24, 25 18 C27 14, 33 16, 37 22 C39 26, 40 32, 39 36" fill="#e8dff5" />
      <path d="M95 36 C96 30, 98 24, 95 18 C93 14, 87 16, 83 22 C81 26, 80 32, 81 36" fill="#e8dff5" />

      {/* 左眼 — 圆圆的，稍微下弯的弧线感 */}
      <ellipse cx="44" cy="50" rx="4.5" ry="5" fill="#4a4a6a" />
      {/* 右眼 */}
      <ellipse cx="76" cy="50" rx="4.5" ry="5" fill="#4a4a6a" />
      {/* 眼睛高光 — 大一点，让眼睛有神 */}
      <circle cx="46" cy="48" r="2" fill="white" />
      <circle cx="78" cy="48" r="2" fill="white" />
      {/* 小高光 */}
      <circle cx="43" cy="52" r="0.8" fill="white" opacity="0.6" />
      <circle cx="75" cy="52" r="0.8" fill="white" opacity="0.6" />

      {/* 鼻子 — 小小的粉色三角 */}
      <path d="M58 58 L60 61 L62 58 Z" fill="#d4a8c8" />

      {/* 嘴巴 — 微微上扬，呆萌的弧线 */}
      <path
        d="M54 62 C56 65, 58 66, 60 64 C62 66, 64 65, 66 62"
        stroke="#8b8ec7"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />

      {/* 腮红 — 淡淡的粉色圆 */}
      <circle cx="36" cy="58" r="5" fill="#f2dde8" opacity="0.6" />
      <circle cx="84" cy="58" r="5" fill="#f2dde8" opacity="0.6" />

      {/* 胡须 — 轻轻的弧线 */}
      <path d="M24 54 C28 55, 32 56, 36 56" stroke="#8b8ec7" strokeWidth="1.2" opacity="0.25" strokeLinecap="round" fill="none" />
      <path d="M24 60 C28 60, 32 60, 36 59" stroke="#8b8ec7" strokeWidth="1.2" opacity="0.25" strokeLinecap="round" fill="none" />
      <path d="M84 56 C88 55, 92 54, 96 54" stroke="#8b8ec7" strokeWidth="1.2" opacity="0.25" strokeLinecap="round" fill="none" />
      <path d="M84 59 C88 60, 92 60, 96 60" stroke="#8b8ec7" strokeWidth="1.2" opacity="0.25" strokeLinecap="round" fill="none" />

      {/* 头顶小呆毛 */}
      <path
        d="M56 14 C55 10, 58 6, 62 8"
        stroke="#8b8ec7"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />

      {/* === 配件：眼镜 === */}
      {variant === "glasses" ? (
        <g>
          {/* 左镜框 */}
          <ellipse cx="44" cy="50" rx="8" ry="7" fill="none" stroke="#2a2a3a" strokeWidth="1.5" />
          {/* 右镜框 */}
          <ellipse cx="76" cy="50" rx="8" ry="7" fill="none" stroke="#2a2a3a" strokeWidth="1.5" />
          {/* 鼻梁桥 */}
          <path d="M52 50 C54 48, 56 48, 58 50" stroke="#2a2a3a" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          {/* 左镜腿 */}
          <path d="M36 49 C32 48, 28 48, 26 50" stroke="#2a2a3a" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          {/* 右镜腿 */}
          <path d="M84 49 C88 48, 92 48, 94 50" stroke="#2a2a3a" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        </g>
      ) : null}
    </svg>
  )
}